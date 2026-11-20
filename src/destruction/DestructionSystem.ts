import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { VFXSystem } from '../effects/VFXSystem';
import { AudioEngine } from '../audio/AudioEngine';
import { NavGraph } from '../map/NavGraph';

export interface SoftWallCell {
  wallId: string;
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
  cells: SoftWallCell[];
  studs: THREE.Mesh[];
  cols: number;
  rows: number;
  brokenCount: number;
}

export interface BarricadePlank {
  barricadeId: string;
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
  light: THREE.PointLight;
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

  public softWalls: SoftWall[] = [];
  public barricades: Barricade[] = [];
  public glassPanes: GlassPane[] = [];
  public hatches: FloorHatch[] = [];
  public lights: DestructibleLight[] = [];

  // Fast lookup map from Three.js Mesh UUID -> destructible descriptor
  private meshMap = new Map<
    string,
    | { kind: 'soft_cell'; cell: SoftWallCell; wall: SoftWall }
    | { kind: 'barricade_plank'; plank: BarricadePlank; bar: Barricade }
    | { kind: 'glass'; glass: GlassPane }
    | { kind: 'hatch'; hatch: FloorHatch }
    | { kind: 'light'; dlight: DestructibleLight }
  >();

  public raycastTargets: THREE.Object3D[] = [];

  constructor(
    scene: THREE.Scene,
    mats: MaterialLibrary,
    physics: PhysicsWorld,
    vfx: VFXSystem,
    audio: AudioEngine,
    nav: NavGraph
  ) {
    this.scene = scene;
    this.mats = mats;
    this.physics = physics;
    this.vfx = vfx;
    this.audio = audio;
    this.nav = nav;
    this.root = new THREE.Group();
    this.root.name = 'DestructionRoot';
    this.scene.add(this.root);
  }

  public clear(): void {
    this.scene.remove(this.root);
    this.root = new THREE.Group();
    this.root.name = 'DestructionRoot';
    this.scene.add(this.root);
    this.softWalls = [];
    this.barricades = [];
    this.glassPanes = [];
    this.hatches = [];
    this.lights = [];
    this.meshMap.clear();
    this.raycastTargets = [];
  }

  /**
   * Builds a genuine R6 micro-destructible soft wall:
   * - Internal wooden framing studs (visible when plaster cells blow open)
   * - Grid of individual destructible plaster cells, each with its own Rapier collider!
   */
  public addSoftWall(
    id: string,
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    height: number,
    thickness: number,
    axis: 'x' | 'z', // 'x' means wall stretches along X; 'z' means stretches along Z
    portalId?: string
  ): SoftWall {
    const cols = Math.max(3, Math.round(length / 0.72));
    const rows = Math.max(3, Math.round(height / 0.72));
    const cellLen = length / cols;
    const cellH = height / rows;

    const wall: SoftWall = {
      id,
      portalId,
      cells: [],
      studs: [],
      cols,
      rows,
      brokenCount: 0
    };

    // Internal vertical wooden studs (visual framing inside drywall cavity)
    const studCount = Math.max(2, Math.floor(length / 1.35));
    for (let i = 0; i <= studCount; i++) {
      const offset = -length * 0.5 + (i / studCount) * length;
      const sw = axis === 'x' ? 0.08 : thickness * 0.52;
      const sd = axis === 'z' ? 0.08 : thickness * 0.52;
      const stud = new THREE.Mesh(
        new THREE.BoxGeometry(sw, height - 0.06, sd),
        this.mats.special.studWood
      );
      stud.position.set(
        axis === 'x' ? cx + offset : cx,
        baseY + height * 0.5,
        axis === 'z' ? cz + offset : cz
      );
      stud.castShadow = true;
      stud.receiveShadow = true;
      this.root.add(stud);
      wall.studs.push(stud);
    }

    // Individual destructible plaster cells
    const plasterMat = this.mats.getPBR('plaster', 0.45, 0.45, { color: 0xd6d0c7, roughness: 0.9 });

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const localAlong = -length * 0.5 + (c + 0.5) * cellLen;
        const cellX = axis === 'x' ? cx + localAlong : cx;
        const cellY = baseY + (r + 0.5) * cellH;
        const cellZ = axis === 'z' ? cz + localAlong : cz;

        const w = axis === 'x' ? cellLen - 0.015 : thickness;
        const d = axis === 'z' ? cellLen - 0.015 : thickness;
        const h = cellH - 0.015;

        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
        mesh.position.set(cellX, cellY, cellZ);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.surface = 'plaster';
        mesh.userData.destructible = true;
        this.root.add(mesh);

        const colliderId = this.physics.addStaticBox(cellX, cellY, cellZ, w, h, d);
        const cell: SoftWallCell = {
          wallId: id,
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

  public addBarricade(
    id: string,
    cx: number,
    baseY: number,
    cz: number,
    width: number,
    height: number,
    axis: 'x' | 'z',
    isGarage = false,
    portalId?: string
  ): Barricade {
    const plankCount = isGarage ? 6 : 5;
    const plankH = height / plankCount;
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
        baseY + height * 0.5,
        cz,
        axis === 'x' ? width : thickness,
        height,
        axis === 'z' ? width : thickness
      ),
      isGarage,
      center: new THREE.Vector3(cx, baseY + height * 0.5, cz),
      broken: false
    };

    for (let i = 0; i < plankCount; i++) {
      const py = baseY + (i + 0.5) * plankH;
      const w = axis === 'x' ? width - 0.04 : thickness;
      const d = axis === 'z' ? width - 0.04 : thickness;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, plankH - 0.045, d), mat);
      mesh.position.set(cx, py, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.surface = isGarage ? 'metal' : 'wood';
      mesh.userData.destructible = true;
      this.root.add(mesh);

      const plank: BarricadePlank = {
        barricadeId: id,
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
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.surface = 'wood';
    mesh.userData.destructible = true;
    this.root.add(mesh);

    // Tactical yellow frame outline on top of hatch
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

  public addDestructibleLight(
    id: string,
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    distance: number,
    tubeLength = 1.2
  ): DestructibleLight {
    const fixtureMesh = new THREE.Mesh(
      new THREE.BoxGeometry(tubeLength, 0.12, 0.24),
      this.mats.special.lampEmissiveOn
    );
    fixtureMesh.position.set(x, y, z);
    fixtureMesh.userData.surface = 'glass';
    fixtureMesh.userData.destructible = true;
    this.root.add(fixtureMesh);

    const light = new THREE.PointLight(color, intensity * 0.52, Math.min(distance, 13), 1.8);
    light.position.set(x, y - 0.25, z);
    this.root.add(light);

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

  /**
   * Handle direct bullet / melee hit on a destructible mesh.
   * Returns true if the mesh was destructible & handled, plus whether the projectile can wallbang through it.
   */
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
        cell.hp -= damage;
        this.vfx.spawnDustBurst(hitPoint, hitNormal, 3, 0.45);
        if (cell.hp <= 0) {
          this.breakSoftCell(cell, wall);
        }
      }
      return { handled: true, canPenetrate: true, surface: 'plaster' };
    }

    if (entry.kind === 'barricade_plank') {
      const { plank, bar } = entry;
      if (!plank.broken) {
        plank.hp -= damage;
        this.vfx.spawnDustBurst(hitPoint, hitNormal, 2, 0.35);
        if (plank.hp <= 0) {
          this.breakBarricadePlank(plank, bar);
        }
      }
      return { handled: true, canPenetrate: !bar.isGarage, surface: bar.isGarage ? 'metal' : 'wood' };
    }

    if (entry.kind === 'glass') {
      if (!entry.glass.broken) {
        this.breakGlass(entry.glass);
      }
      return { handled: true, canPenetrate: true, surface: 'glass' };
    }

    if (entry.kind === 'hatch') {
      if (!entry.hatch.broken) {
        entry.hatch.hp -= damage;
        this.vfx.spawnDustBurst(hitPoint, hitNormal, 3, 0.4);
        if (entry.hatch.hp <= 0) {
          this.breakHatch(entry.hatch);
        }
      }
      return { handled: true, canPenetrate: false, surface: 'wood' };
    }

    if (entry.kind === 'light') {
      if (!entry.dlight.broken) {
        this.breakLight(entry.dlight);
      }
      return { handled: true, canPenetrate: true, surface: 'glass' };
    }

    return { handled: false, canPenetrate: false, surface: 'plaster' };
  }

  private breakSoftCell(cell: SoftWallCell, wall: SoftWall): void {
    if (cell.broken) return;
    cell.broken = true;
    wall.brokenCount++;
    this.root.remove(cell.mesh);
    this.physics.removeStaticBox(cell.colliderId);
    this.removeRaycastTarget(cell.mesh);

    this.vfx.spawnPhysicsDebris(
      cell.center,
      this.mats.getPBR('plaster', 1, 1),
      4,
      0.16,
      3.8
    );
    this.vfx.spawnDustBurst(cell.center, new THREE.Vector3(0, 1, 0), 4, 0.75);
    this.audio.playBreakSurface('plaster', cell.center);

    // Unlock AI nav portal once a walkable breach hole exists in lower 3 rows
    if (wall.portalId) {
      const lowerBroken = wall.cells.filter((c) => c.broken && c.row <= 2).length;
      if (lowerBroken >= 3) {
        this.nav.unlockPortal(wall.portalId);
      }
    }
  }

  private breakBarricadePlank(plank: BarricadePlank, bar: Barricade): void {
    if (plank.broken) return;
    plank.broken = true;
    this.root.remove(plank.mesh);
    this.removeRaycastTarget(plank.mesh);

    this.vfx.spawnPhysicsDebris(
      plank.center,
      bar.isGarage ? this.mats.getPBR('garage_metal') : this.mats.special.barricadePlank,
      4,
      0.2,
      4.5
    );
    this.audio.playBreakSurface(bar.isGarage ? 'metal' : 'wood', plank.center);

    const brokenCount = bar.planks.filter((p) => p.broken).length;
    if (brokenCount >= 3 && !bar.broken) {
      this.collapseBarricade(bar);
    }
  }

  public collapseBarricade(bar: Barricade): void {
    if (bar.broken) return;
    bar.broken = true;
    this.physics.removeStaticBox(bar.colliderId);
    for (const p of bar.planks) {
      if (!p.broken) {
        p.broken = true;
        this.root.remove(p.mesh);
        this.removeRaycastTarget(p.mesh);
        this.vfx.spawnPhysicsDebris(
          p.center,
          bar.isGarage ? this.mats.getPBR('garage_metal') : this.mats.special.barricadePlank,
          2,
          0.22,
          5.0
        );
      }
    }
    this.audio.playBreakSurface(bar.isGarage ? 'metal' : 'wood', bar.center);
    if (bar.portalId) {
      this.nav.unlockPortal(bar.portalId);
    }
  }

  private breakGlass(pane: GlassPane): void {
    if (pane.broken) return;
    pane.broken = true;
    this.root.remove(pane.mesh);
    this.physics.removeStaticBox(pane.colliderId);
    this.removeRaycastTarget(pane.mesh);
    this.vfx.spawnPhysicsDebris(pane.center, this.mats.special.glass, 6, 0.13, 4.2);
    this.vfx.spawnImpactSparks(pane.center, new THREE.Vector3(0, 1, 0), 8, 0xdff6ff);
    this.audio.playBreakSurface('glass', pane.center);
  }

  private breakHatch(hatch: FloorHatch): void {
    if (hatch.broken) return;
    hatch.broken = true;
    this.root.remove(hatch.mesh);
    this.physics.removeStaticBox(hatch.colliderId);
    this.removeRaycastTarget(hatch.mesh);
    this.vfx.spawnPhysicsDebris(hatch.center, this.mats.special.hatchSteel, 10, 0.24, 5.2);
    this.vfx.spawnDustBurst(hatch.center, new THREE.Vector3(0, 1, 0), 7, 1.1);
    this.audio.playBreakSurface('wood', hatch.center);
    if (hatch.portalId) {
      this.nav.unlockPortal(hatch.portalId);
    }
  }

  private breakLight(dlight: DestructibleLight): void {
    if (dlight.broken) return;
    dlight.broken = true;
    dlight.light.intensity = 0;
    dlight.fixtureMesh.material = this.mats.special.lampEmissiveOff;
    this.removeRaycastTarget(dlight.fixtureMesh);
    this.vfx.spawnImpactSparks(dlight.center, new THREE.Vector3(0, -1, 0), 14, 0xfff0aa);
    this.audio.playBreakSurface('glass', dlight.center);
  }

  /**
   * Radial explosion / Sledgehammer / Breach round destruction.
   */
  public blastRadius(center: THREE.Vector3, radius: number, power = 200): number {
    let brokenTotal = 0;

    for (const wall of this.softWalls) {
      for (const cell of wall.cells) {
        if (cell.broken) continue;
        const d = cell.center.distanceTo(center);
        if (d <= radius) {
          cell.hp -= power * (1 - (d / radius) * 0.45);
          if (cell.hp <= 0) {
            this.breakSoftCell(cell, wall);
            brokenTotal++;
          }
        }
      }
    }

    for (const bar of this.barricades) {
      if (bar.broken) continue;
      if (bar.center.distanceTo(center) <= radius + 0.8) {
        this.collapseBarricade(bar);
        brokenTotal++;
      }
    }

    for (const glass of this.glassPanes) {
      if (!glass.broken && glass.center.distanceTo(center) <= radius + 1.2) {
        this.breakGlass(glass);
        brokenTotal++;
      }
    }

    for (const hatch of this.hatches) {
      if (!hatch.broken && hatch.center.distanceTo(center) <= radius + 0.6) {
        this.breakHatch(hatch);
        brokenTotal++;
      }
    }

    for (const dlight of this.lights) {
      if (!dlight.broken && dlight.center.distanceTo(center) <= radius + 1.0) {
        this.breakLight(dlight);
        brokenTotal++;
      }
    }

    return brokenTotal;
  }
}
