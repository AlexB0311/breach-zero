import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { disposeHierarchy } from '../engine/GraphicsUtils';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { VFXSystem } from '../effects/VFXSystem';
import { AudioEngine } from '../audio/AudioEngine';
import { NavGraph } from '../map/NavGraph';
import { DestructionNetEvent } from '../types';

export interface SoftWallCell {
  wallId: string;
  cellIndex: number;
  col: number;
  row: number;
  mesh: THREE.Mesh;
  colliderId: number;
  center: THREE.Vector3;
  hp: number;
  broken: boolean;
}

export interface SoftWall {
  id: string;
  portalId?: string;
  center: THREE.Vector3;
  cells: SoftWallCell[];
  studs: THREE.Mesh[];
  cols: number;
  rows: number;
  brokenCount: number;
  reinforced: boolean;
}

export interface BarricadePlank {
  barricadeId: string;
  plankIndex: number;
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  hp: number;
  broken: boolean;
}

export interface Barricade {
  id: string;
  portalId?: string;
  planks: BarricadePlank[];
  colliderId: number;
  isGarage: boolean;
  center: THREE.Vector3;
  broken: boolean;
}

export interface GlassPane {
  id: string;
  mesh: THREE.Mesh;
  colliderId: number;
  center: THREE.Vector3;
  broken: boolean;
}

export interface FloorHatch {
  id: string;
  portalId?: string;
  mesh: THREE.Mesh;
  colliderId: number;
  center: THREE.Vector3;
  hp: number;
  broken: boolean;
}

export interface DestructibleLight {
  id: string;
  fixtureMesh: THREE.Mesh;
  light: THREE.PointLight | null;
  center: THREE.Vector3;
  broken: boolean;
}

export class DestructionSystem {
  private scene: THREE.Scene;
  private root: THREE.Group;
  private mats: MaterialLibrary;
  private physics: PhysicsWorld;
  private vfx: VFXSystem;
  private audio: AudioEngine;
  private nav: NavGraph;
  private maxPointLights: number;
  private activePointLights = 0;

  public softWalls: SoftWall[] = [];
  public barricades: Barricade[] = [];
  public glassPanes: GlassPane[] = [];
  public hatches: FloorHatch[] = [];
  public lights: DestructibleLight[] = [];

  public onNetEvent?: (evt: DestructionNetEvent) => void;
  public onCellsBroken?: (count: number) => void;

  private meshMap = new Map<
    string,
    | { kind: 'soft_cell'; cell: SoftWallCell; wall: SoftWall }
    | { kind: 'barricade_plank'; plank: BarricadePlank; bar: Barricade }
    | { kind: 'glass'; glass: GlassPane }
    | { kind: 'hatch'; hatch: FloorHatch }
    | { kind: 'light'; dlight: DestructibleLight }
  >();

  public raycastTargets: THREE.Object3D[] = [];
  private sharedCellGeos = new Map<string, THREE.BoxGeometry>();

  constructor(
    scene: THREE.Scene,
    mats: MaterialLibrary,
    physics: PhysicsWorld,
    vfx: VFXSystem,
    audio: AudioEngine,
    nav: NavGraph,
    isMobile = false
  ) {
    this.scene = scene;
    this.mats = mats;
    this.physics = physics;
    this.vfx = vfx;
    this.audio = audio;
    this.nav = nav;
    this.maxPointLights = isMobile ? 4 : 6;
    this.root = new THREE.Group();
    this.root.name = 'DestructionRoot';
    this.scene.add(this.root);
  }

  public clear(): void {
    const skipGeos = new Set<THREE.BufferGeometry>(this.sharedCellGeos.values());
    disposeHierarchy(this.root, { skipGeometries: skipGeos });
    this.scene.remove(this.root);
    this.root = new THREE.Group();
    this.root.name = 'DestructionRoot';
    this.scene.add(this.root);
    this.softWalls = [];
    this.barricades = [];
    this.glassPanes = [];
    this.hatches = [];
    this.lights = [];
    this.activePointLights = 0;
    this.meshMap.clear();
    this.raycastTargets = [];
  }

  private getSharedCellGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
    let geo = this.sharedCellGeos.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      this.sharedCellGeos.set(key, geo);
    }
    return geo;
  }

  public addSoftWall(
    id: string,
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    height: number,
    thickness: number,
    axis: 'x' | 'z',
    portalId?: string,
    tintColor = 0xd6d0c7
  ): SoftWall {
    const cols = Math.max(3, Math.round(length / 0.94));
    const rows = Math.max(3, Math.round(height / 0.94));
    const cellLen = length / cols;
    const cellH = height / rows;

    const wall: SoftWall = {
      id,
      portalId,
      center: new THREE.Vector3(cx, baseY + height * 0.5, cz),
      cells: [],
      studs: [],
      cols,
      rows,
      brokenCount: 0,
      reinforced: false
    };

    // Internal vertical wooden studs (exposed when drywall cells break!)
    const studCount = Math.max(2, Math.floor(length / 1.35));
    for (let i = 0; i <= studCount; i++) {
      const offset = -length * 0.5 + (i / studCount) * length;
      const sw = axis === 'x' ? 0.08 : thickness * 0.5;
      const sd = axis === 'z' ? 0.08 : thickness * 0.5;
      const stud = new THREE.Mesh(
        new THREE.BoxGeometry(sw, height - 0.06, sd),
        this.mats.special.studWood
      );
      stud.position.set(
        axis === 'x' ? cx + offset : cx,
        baseY + height * 0.5,
        axis === 'z' ? cz + offset : cz
      );
      stud.receiveShadow = true;
      this.root.add(stud);
      wall.studs.push(stud);
    }

    const plasterMat = this.mats.getPBR('plaster', 0.45, 0.45, { color: tintColor, roughness: 0.9 });
    let cellIdx = 0;

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const localAlong = -length * 0.5 + (c + 0.5) * cellLen;
        const cellX = axis === 'x' ? cx + localAlong : cx;
        const cellY = baseY + (r + 0.5) * cellH;
        const cellZ = axis === 'z' ? cz + localAlong : cz;

        const w = axis === 'x' ? cellLen - 0.015 : thickness;
        const d = axis === 'z' ? cellLen - 0.015 : thickness;
        const h = cellH - 0.015;

        const mesh = new THREE.Mesh(this.getSharedCellGeo(w, h, d), plasterMat);
        mesh.position.set(cellX, cellY, cellZ);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.surface = 'plaster';
        mesh.userData.destructible = true;
        this.root.add(mesh);

        const colliderId = this.physics.addStaticBox(cellX, cellY, cellZ, w, h, d);
        const cell: SoftWallCell = {
          wallId: id,
          cellIndex: cellIdx++,
          col: c,
          row: r,
          mesh,
          colliderId,
          center: new THREE.Vector3(cellX, cellY, cellZ),
          hp: 55,
          broken: false
        };
        wall.cells.push(cell);
        this.meshMap.set(mesh.uuid, { kind: 'soft_cell', cell, wall });
        this.raycastTargets.push(mesh);
      }
    }

    this.softWalls.push(wall);
    return wall;
  }

  /**
   * R6 Defense Wall Reinforcement: bolts steel armor plates over an intact soft wall!
   */
  public reinforceSoftWall(wallId: string, emitNet = true): boolean {
    const wall = this.softWalls.find((w) => w.id === wallId);
    if (!wall || wall.reinforced || wall.brokenCount > wall.cells.length * 0.4) return false;
    wall.reinforced = true;
    for (const c of wall.cells) {
      if (!c.broken) {
        c.hp = 420; // bulletproof, only heavy breach explosives can break it!
        c.mesh.material = this.mats.special.reinforcedSteel;
        c.mesh.userData.surface = 'metal';
      }
    }
    this.audio.playBreakSurface('metal', wall.center);
    if (emitNet) {
      this.onNetEvent?.({ kind: 'reinforce', id: wallId });
    }
    return true;
  }

  public findNearestReinforceableWall(pos: THREE.Vector3, maxDist = 2.8): SoftWall | null {
    let best: SoftWall | null = null;
    let bestD = maxDist;
    for (const w of this.softWalls) {
      if (w.reinforced || w.brokenCount > w.cells.length * 0.4) continue;
      if (Math.abs(w.center.y - (pos.y + 1.4)) > 2.1) continue;
      const d = Math.hypot(w.center.x - pos.x, w.center.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  public addBarricade(
    id: string,
    cx: number,
    baseY: number,
    cz: number,
    width: number,
    height: number,
    axis: 'x' | 'z',
    isGarage = false,
    portalId?: string,
    hasDroneGap = true
  ): Barricade {
    // R6 Siege tactical drone clearance slot under every floor-level door/garage barricade (0.34m)!
    // Players (1.2m crouched / 1.8m standing) remain blocked, while recon drones roll right underneath!
    const gap = hasDroneGap ? 0.34 : 0;
    const effBaseY = baseY + gap;
    const effHeight = Math.max(0.6, height - gap);
    const plankCount = isGarage ? 6 : 5;
    const plankH = effHeight / plankCount;
    const thickness = isGarage ? 0.24 : 0.14;
    const mat = isGarage
      ? this.mats.getPBR('garage_metal', 2, 0.5, { color: 0x5c6672, metalness: 0.72, roughness: 0.45 })
      : this.mats.special.barricadePlank;

    const bar: Barricade = {
      id,
      portalId,
      planks: [],
      colliderId: this.physics.addStaticBox(
        cx,
        effBaseY + effHeight * 0.5,
        cz,
        axis === 'x' ? width : thickness,
        effHeight,
        axis === 'z' ? width : thickness
      ),
      isGarage,
      center: new THREE.Vector3(cx, effBaseY + effHeight * 0.5, cz),
      broken: false
    };

    for (let i = 0; i < plankCount; i++) {
      const py = effBaseY + (i + 0.5) * plankH;
      const w = axis === 'x' ? width - 0.04 : thickness;
      const d = axis === 'z' ? width - 0.04 : thickness;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, plankH - 0.045, d), mat);
      mesh.position.set(cx, py, cz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.userData.surface = isGarage ? 'metal' : 'wood';
      mesh.userData.destructible = true;
      this.root.add(mesh);

      const plank: BarricadePlank = {
        barricadeId: id,
        plankIndex: i,
        mesh,
        center: new THREE.Vector3(cx, py, cz),
        hp: isGarage ? 120 : 45,
        broken: false
      };
      bar.planks.push(plank);
      this.meshMap.set(mesh.uuid, { kind: 'barricade_plank', plank, bar });
      this.raycastTargets.push(mesh);
    }

    this.barricades.push(bar);
    return bar;
  }

  public addGlassPane(
    id: string,
    cx: number,
    baseY: number,
    cz: number,
    width: number,
    height: number,
    axis: 'x' | 'z'
  ): GlassPane {
    const w = axis === 'x' ? width : 0.05;
    const d = axis === 'z' ? width : 0.05;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), this.mats.special.glass);
    mesh.position.set(cx, baseY + height * 0.5, cz);
    mesh.userData.surface = 'glass';
    mesh.userData.destructible = true;
    this.root.add(mesh);

    const colliderId = this.physics.addStaticBox(cx, baseY + height * 0.5, cz, w, height, d);
    const pane: GlassPane = {
      id,
      mesh,
      colliderId,
      center: mesh.position.clone(),
      broken: false
    };
    this.glassPanes.push(pane);
    this.meshMap.set(mesh.uuid, { kind: 'glass', glass: pane });
    this.raycastTargets.push(mesh);
    return pane;
  }

  public addFloorHatch(
    id: string,
    cx: number,
    y: number,
    cz: number,
    w: number,
    d: number,
    portalId?: string
  ): FloorHatch {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.24, d),
      this.mats.special.hatchSteel
    );
    mesh.position.set(cx, y, cz);
    mesh.receiveShadow = true;
    mesh.userData.surface = 'wood';
    mesh.userData.destructible = true;
    this.root.add(mesh);

    const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.04, 0.26, d + 0.04));
    const frame = new THREE.LineSegments(
      frameGeo,
      new THREE.LineBasicMaterial({ color: 0xf5c400 })
    );
    mesh.add(frame);

    const colliderId = this.physics.addStaticBox(cx, y, cz, w, 0.24, d);
    const hatch: FloorHatch = {
      id,
      portalId,
      mesh,
      colliderId,
      center: new THREE.Vector3(cx, y, cz),
      hp: 110,
      broken: false
    };
    this.hatches.push(hatch);
    this.meshMap.set(mesh.uuid, { kind: 'hatch', hatch });
    this.raycastTargets.push(mesh);
    return hatch;
  }

  /**
   * Recessed matte-black metal fixture casing + downward glowing diffuser (eliminates ugly ceiling glare!).
   */
  public addDestructibleLight(
    id: string,
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    distance: number,
    tubeLength = 1.25
  ): DestructibleLight {
    // Matte-black ceiling fixture housing
    const casing = new THREE.Mesh(
      new THREE.BoxGeometry(tubeLength + 0.16, 0.09, 0.34),
      this.mats.special.lightCasing
    );
    casing.position.set(x, y + 0.04, z);
    this.root.add(casing);

    // Downward glowing diffuser panel (targetable & destructible!)
    const fixtureMesh = new THREE.Mesh(
      new THREE.BoxGeometry(tubeLength, 0.045, 0.22),
      this.mats.special.lampEmissiveOn
    );
    fixtureMesh.position.set(x, y - 0.025, z);
    fixtureMesh.userData.surface = 'glass';
    fixtureMesh.userData.destructible = true;
    this.root.add(fixtureMesh);

    let light: THREE.PointLight | null = null;
    if (this.activePointLights < this.maxPointLights) {
      light = new THREE.PointLight(color, intensity * 0.65, Math.min(distance + 4, 22), 1.6);
      light.position.set(x, y - 0.35, z);
      this.root.add(light);
      this.activePointLights++;
    }

    const dlight: DestructibleLight = {
      id,
      fixtureMesh,
      light,
      center: new THREE.Vector3(x, y, z),
      broken: false
    };
    this.lights.push(dlight);
    this.meshMap.set(fixtureMesh.uuid, { kind: 'light', dlight });
    this.raycastTargets.push(fixtureMesh);
    return dlight;
  }

  private removeRaycastTarget(mesh: THREE.Object3D): void {
    const idx = this.raycastTargets.indexOf(mesh);
    if (idx >= 0) this.raycastTargets.splice(idx, 1);
  }

  public handleHit(
    mesh: THREE.Object3D,
    hitPoint: THREE.Vector3,
    hitNormal: THREE.Vector3,
    damage: number
  ): { handled: boolean; canPenetrate: boolean; surface: 'plaster' | 'wood' | 'glass' | 'metal' } {
    const entry = this.meshMap.get(mesh.uuid);
    if (!entry) return { handled: false, canPenetrate: false, surface: 'plaster' };

    if (entry.kind === 'soft_cell') {
      const { cell, wall } = entry;
      if (!cell.broken) {
        if (wall.reinforced) {
          this.vfx.spawnImpactSparks(hitPoint, hitNormal, 7, 0xffdf75);
          return { handled: true, canPenetrate: false, surface: 'metal' };
        }
        cell.hp -= damage;
        this.vfx.spawnDustBurst(hitPoint, hitNormal, 3, 0.45);
        if (cell.hp <= 0) {
          this.breakSoftCell(cell, wall, true);
        }
      }
      return { handled: true, canPenetrate: !wall.reinforced, surface: wall.reinforced ? 'metal' : 'plaster' };
    }

    if (entry.kind === 'barricade_plank') {
      const { plank, bar } = entry;
      if (!plank.broken) {
        plank.hp -= damage;
        this.vfx.spawnDustBurst(hitPoint, hitNormal, 2, 0.35);
        if (plank.hp <= 0) {
          this.breakBarricadePlank(plank, bar, true);
        }
      }
      return { handled: true, canPenetrate: !bar.isGarage, surface: bar.isGarage ? 'metal' : 'wood' };
    }

    if (entry.kind === 'glass') {
      if (!entry.glass.broken) this.breakGlass(entry.glass, true);
      return { handled: true, canPenetrate: true, surface: 'glass' };
    }

    if (entry.kind === 'hatch') {
      if (!entry.hatch.broken) {
        entry.hatch.hp -= damage;
        this.vfx.spawnDustBurst(hitPoint, hitNormal, 3, 0.4);
        if (entry.hatch.hp <= 0) this.breakHatch(entry.hatch, true);
      }
      return { handled: true, canPenetrate: false, surface: 'wood' };
    }

    if (entry.kind === 'light') {
      if (!entry.dlight.broken) this.breakLight(entry.dlight, true);
      return { handled: true, canPenetrate: true, surface: 'glass' };
    }

    return { handled: false, canPenetrate: false, surface: 'plaster' };
  }

  private breakSoftCell(cell: SoftWallCell, wall: SoftWall, emitNet: boolean, spawnVfx = true): void {
    if (cell.broken) return;
    cell.broken = true;
    wall.brokenCount++;
    this.root.remove(cell.mesh);
    this.physics.removeStaticBox(cell.colliderId);
    this.removeRaycastTarget(cell.mesh);

    if (spawnVfx) {
      this.vfx.spawnPhysicsDebris(cell.center, this.mats.getPBR('plaster', 1, 1), 3, 0.16, 3.8);
      this.vfx.spawnDustBurst(cell.center, new THREE.Vector3(0, 1, 0), 3, 0.72);
      this.audio.playBreakSurface('plaster', cell.center);
    }
    this.onCellsBroken?.(1);

    if (wall.portalId) {
      const lowerBroken = wall.cells.filter((c) => c.broken && c.row <= 2).length;
      if (lowerBroken >= 2) this.nav.unlockPortal(wall.portalId);
    }

    if (emitNet) {
      this.onNetEvent?.({ kind: 'soft_cell', id: wall.id, subIndex: cell.cellIndex });
    }
  }

  private breakBarricadePlank(plank: BarricadePlank, bar: Barricade, emitNet: boolean): void {
    if (plank.broken) return;
    plank.broken = true;
    this.root.remove(plank.mesh);
    this.removeRaycastTarget(plank.mesh);

    this.vfx.spawnPhysicsDebris(
      plank.center,
      bar.isGarage ? this.mats.getPBR('garage_metal') : this.mats.special.barricadePlank,
      3,
      0.2,
      4.5
    );
    this.audio.playBreakSurface(bar.isGarage ? 'metal' : 'wood', plank.center);

    if (emitNet) {
      this.onNetEvent?.({ kind: 'barricade_plank', id: bar.id, subIndex: plank.plankIndex });
    }

    const brokenCount = bar.planks.filter((p) => p.broken).length;
    if (brokenCount >= 3 && !bar.broken) {
      this.collapseBarricade(bar, emitNet);
    }
  }

  public collapseBarricade(bar: Barricade, emitNet = true, spawnVfx = true): void {
    if (bar.broken) return;
    bar.broken = true;
    this.physics.removeStaticBox(bar.colliderId);
    let spawned = 0;
    for (const p of bar.planks) {
      if (!p.broken) {
        p.broken = true;
        this.root.remove(p.mesh);
        this.removeRaycastTarget(p.mesh);
        if (spawnVfx && spawned < 3) {
          this.vfx.spawnPhysicsDebris(
            p.center,
            bar.isGarage ? this.mats.getPBR('garage_metal') : this.mats.special.barricadePlank,
            2,
            0.22,
            5.0
          );
          spawned++;
        }
      }
    }
    if (spawnVfx) this.audio.playBreakSurface(bar.isGarage ? 'metal' : 'wood', bar.center);
    if (bar.portalId) this.nav.unlockPortal(bar.portalId);
    if (emitNet) {
      this.onNetEvent?.({ kind: 'barricade_collapse', id: bar.id });
    }
  }

  private breakGlass(pane: GlassPane, emitNet: boolean, spawnVfx = true): void {
    if (pane.broken) return;
    pane.broken = true;
    this.root.remove(pane.mesh);
    this.physics.removeStaticBox(pane.colliderId);
    this.removeRaycastTarget(pane.mesh);
    if (spawnVfx) {
      this.vfx.spawnPhysicsDebris(pane.center, this.mats.special.glass, 4, 0.13, 4.2);
      this.vfx.spawnImpactSparks(pane.center, new THREE.Vector3(0, 1, 0), 6, 0xdff6ff);
      this.audio.playBreakSurface('glass', pane.center);
    }
    if (emitNet) this.onNetEvent?.({ kind: 'glass', id: pane.id });
  }

  private breakHatch(hatch: FloorHatch, emitNet: boolean, spawnVfx = true): void {
    if (hatch.broken) return;
    hatch.broken = true;
    this.root.remove(hatch.mesh);
    this.physics.removeStaticBox(hatch.colliderId);
    this.removeRaycastTarget(hatch.mesh);
    if (spawnVfx) {
      this.vfx.spawnPhysicsDebris(hatch.center, this.mats.special.hatchSteel, 6, 0.24, 5.2);
      this.vfx.spawnDustBurst(hatch.center, new THREE.Vector3(0, 1, 0), 5, 1.0);
      this.audio.playBreakSurface('wood', hatch.center);
    }
    if (hatch.portalId) this.nav.unlockPortal(hatch.portalId);
    if (emitNet) this.onNetEvent?.({ kind: 'hatch', id: hatch.id });
  }

  private breakLight(dlight: DestructibleLight, emitNet: boolean, spawnVfx = true): void {
    if (dlight.broken) return;
    dlight.broken = true;
    if (dlight.light) dlight.light.intensity = 0;
    dlight.fixtureMesh.material = this.mats.special.lampEmissiveOff;
    this.removeRaycastTarget(dlight.fixtureMesh);
    if (spawnVfx) {
      this.vfx.spawnImpactSparks(dlight.center, new THREE.Vector3(0, -1, 0), 8, 0xfff0aa);
      this.audio.playBreakSurface('glass', dlight.center);
    }
    if (emitNet) this.onNetEvent?.({ kind: 'light', id: dlight.id });
  }

  public blastRadius(center: THREE.Vector3, radius: number, power = 200, emitNet = true): number {
    let brokenTotal = 0;
    // Cap per-blast debris & audio bursts so breaking 12+ soft cells in 1 explosion never stalls physics/audio!
    const MAX_VFX_EVENTS = 2;

    for (const wall of this.softWalls) {
      for (const cell of wall.cells) {
        if (cell.broken) continue;
        const d = cell.center.distanceTo(center);
        if (d <= radius) {
          const eff = wall.reinforced ? power * 0.45 : power;
          cell.hp -= eff * (1 - (d / radius) * 0.45);
          if (cell.hp <= 0) {
            this.breakSoftCell(cell, wall, false, brokenTotal < MAX_VFX_EVENTS);
            brokenTotal++;
          }
        }
      }
    }

    for (const bar of this.barricades) {
      if (!bar.broken && bar.center.distanceTo(center) <= radius + 0.8) {
        this.collapseBarricade(bar, false, brokenTotal < MAX_VFX_EVENTS + 1);
        brokenTotal++;
      }
    }

    for (const glass of this.glassPanes) {
      if (!glass.broken && glass.center.distanceTo(center) <= radius + 1.2) {
        this.breakGlass(glass, false, brokenTotal < MAX_VFX_EVENTS + 1);
        brokenTotal++;
      }
    }

    for (const hatch of this.hatches) {
      if (!hatch.broken && hatch.center.distanceTo(center) <= radius + 0.6) {
        this.breakHatch(hatch, false, brokenTotal < MAX_VFX_EVENTS + 1);
        brokenTotal++;
      }
    }

    for (const dlight of this.lights) {
      if (!dlight.broken && dlight.center.distanceTo(center) <= radius + 1.0) {
        this.breakLight(dlight, false, brokenTotal < MAX_VFX_EVENTS + 1);
        brokenTotal++;
      }
    }

    if (emitNet && brokenTotal > 0) {
      this.onNetEvent?.({
        kind: 'blast',
        id: 'blast',
        pos: [center.x, center.y, center.z],
        radius,
        power
      });
    }

    return brokenTotal;
  }

  /**
   * Apply a remote P2P destruction event identically without re-emitting.
   */
  public applyRemoteEvent(evt: DestructionNetEvent): void {
    if (evt.kind === 'soft_cell') {
      const w = this.softWalls.find((x) => x.id === evt.id);
      const c = w?.cells[evt.subIndex ?? -1];
      if (w && c && !c.broken) this.breakSoftCell(c, w, false);
    } else if (evt.kind === 'barricade_plank') {
      const b = this.barricades.find((x) => x.id === evt.id);
      const p = b?.planks[evt.subIndex ?? -1];
      if (b && p && !p.broken) this.breakBarricadePlank(p, b, false);
    } else if (evt.kind === 'barricade_collapse') {
      const b = this.barricades.find((x) => x.id === evt.id);
      if (b && !b.broken) this.collapseBarricade(b, false);
    } else if (evt.kind === 'glass') {
      const g = this.glassPanes.find((x) => x.id === evt.id);
      if (g && !g.broken) this.breakGlass(g, false);
    } else if (evt.kind === 'hatch') {
      const h = this.hatches.find((x) => x.id === evt.id);
      if (h && !h.broken) this.breakHatch(h, false);
    } else if (evt.kind === 'light') {
      const l = this.lights.find((x) => x.id === evt.id);
      if (l && !l.broken) this.breakLight(l, false);
    } else if (evt.kind === 'reinforce') {
      this.reinforceSoftWall(evt.id, false);
    } else if (evt.kind === 'blast' && evt.pos) {
      this.blastRadius(
        new THREE.Vector3(evt.pos[0], evt.pos[1], evt.pos[2]),
        evt.radius ?? 2.2,
        evt.power ?? 250,
        false
      );
    }
  }
}
