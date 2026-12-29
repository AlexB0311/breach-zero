import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MaterialLibrary, TextureSetKey } from '../engine/MaterialLibrary';
import { OptionalModels } from '../engine/ModelAssetLoader';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { BombSite, CtfFlag, DominationZone, HardpointSpot, RappelAnchor, Team } from '../types';

export interface MapBuildOutput {
  rappelAnchors: RappelAnchor[];
  spawns: Record<Team, THREE.Vector3[]>;
  bombDefenseSpawns: THREE.Vector3[];
  flybyRadius: number;
  flybyHeight: number;
}

export interface WallOpening {
  offset: number;
  width: number;
  bottom: number;
  height: number;
  barricade?: boolean;
  glass?: boolean;
  isGarage?: boolean;
  portalId?: string;
}

/**
 * Creates a BoxGeometry with physically accurate world-space box-projected UVs on all 6 faces.
 * Eliminates texture stretching on thin walls, edges, stairs & pillars while sharing 1 material per PBR set!
 */
function createWorldMappedBoxGeo(w: number, h: number, d: number, tileScale: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const inv = 1 / Math.max(0.25, tileScale);

  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);

    if (nx > 0.5) {
      uv.setXY(i, (pz + d * 0.5) * inv, (py + h * 0.5) * inv);
    } else if (ny > 0.5) {
      uv.setXY(i, (px + w * 0.5) * inv, (pz + d * 0.5) * inv);
    } else {
      uv.setXY(i, (px + w * 0.5) * inv, (py + h * 0.5) * inv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function createExtrudedProfile(
  pts: [number, number][],
  depth: number,
  bevel = 0.04,
  bevelSegments = 2
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const inner = Math.max(0.05, depth - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: inner,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments
  });
  geo.translate(0, 0, -inner * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export class MapContext {
  public root: THREE.Group;
  public staticMeshes: THREE.Object3D[] = [];
  public domZones: DominationZone[] = [];
  public hardpointSpots: HardpointSpot[] = [];
  public bombSites: BombSite[] = [];
  public ctfFlags: CtfFlag[] = [];
  public rainLines?: THREE.LineSegments;
  public snowPoints?: THREE.Points;
  public radarRects: { x: number; z: number; w: number; d: number }[] = [];

  // Dynamic environmental animations (flickering hearth fire, pulsing SWAT strobes, rising bubbles!)
  public animCallbacks: ((nowSec: number) => void)[] = [];

  constructor(
    public scene: THREE.Scene,
    public mats: MaterialLibrary,
    public physics: PhysicsWorld,
    public destruction: DestructionSystem,
    name: string,
    public optionalModels?: OptionalModels
  ) {
    this.root = new THREE.Group();
    this.root.name = name;
    this.scene.add(this.root);
  }

  public updateAnimations(nowSec: number): void {
    for (let i = 0; i < this.animCallbacks.length; i++) {
      this.animCallbacks[i](nowSec);
    }
  }

  public addStaticBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    surface: 'concrete' | 'wood' | 'plaster' | 'metal' | 'asphalt' = 'concrete',
    withCollider = true,
    castShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.surface = surface;
    this.root.add(mesh);
    this.staticMeshes.push(mesh);
    if (withCollider) {
      this.physics.addStaticBox(x, y, z, w, h, d);
    }
    return mesh;
  }

  public addPBRBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tex: TextureSetKey,
    tileScale = 3.2,
    surface: 'concrete' | 'wood' | 'plaster' | 'metal' | 'asphalt' = 'concrete',
    opts?: { color?: number; roughness?: number; metalness?: number; castShadow?: boolean; withCollider?: boolean }
  ): THREE.Mesh {
    const mat = this.mats.getPBR(tex, 1, 1, opts);
    const geo = createWorldMappedBoxGeo(w, h, d, tileScale);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = opts?.castShadow ?? true;
    mesh.receiveShadow = true;
    mesh.userData.surface = surface;
    this.root.add(mesh);
    this.staticMeshes.push(mesh);
    if (opts?.withCollider ?? true) {
      this.physics.addStaticBox(x, y, z, w, h, d);
    }
    return mesh;
  }

  /**
   * Sculpted Cylindrical Architectural Column (Marble / Log Timber / Steel) with Plinth & Capital!
   */
  public addColumn(
    x: number,
    baseY: number,
    z: number,
    radius: number,
    height: number,
    tex: TextureSetKey,
    surface: 'concrete' | 'wood' | 'metal' = 'concrete'
  ): void {
    const mat = this.mats.getPBR(tex, 1.5, Math.max(1, height / 2.2));
    const grp = new THREE.Group();
    grp.position.set(x, baseY, z);
    this.root.add(grp);

    const plinth = new THREE.Mesh(
      new RoundedBoxGeometry(radius * 2.5, 0.24, radius * 2.5, 2, 0.04),
      mat
    );
    plinth.position.y = 0.12;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    grp.add(plinth);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.94, radius * 1.02, height - 0.42, 18),
      mat
    );
    shaft.position.y = height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    shaft.userData.surface = surface;
    grp.add(shaft);

    const cap = new THREE.Mesh(
      new RoundedBoxGeometry(radius * 2.45, 0.22, radius * 2.45, 2, 0.04),
      mat
    );
    cap.position.y = height - 0.11;
    cap.castShadow = true;
    grp.add(cap);

    this.physics.addStaticBox(x, baseY + height * 0.5, z, radius * 2.1, height, radius * 2.1);
    this.staticMeshes.push(shaft, plinth);
  }

  /**
   * Realistic Sloped Trapezoidal Concrete Jersey Barrier (replaces rectangular courtyard cover blocks!)
   */
  public addJerseyBarrier(cx: number, baseY: number, cz: number, length: number, axis: 'x' | 'z'): void {
    const profile: [number, number][] = [
      [-0.38, 0],
      [0.38, 0],
      [0.34, 0.22],
      [0.18, 0.44],
      [0.13, 1.08],
      [-0.13, 1.08],
      [-0.18, 0.44],
      [-0.34, 0.22]
    ];
    const geo = createExtrudedProfile(profile, length, 0.03, 2);
    const mat = this.mats.getPBR('concrete', 1.4, 1.0, { roughness: 0.88 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, baseY, cz);
    if (axis === 'x') mesh.rotation.y = Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.surface = 'concrete';
    this.root.add(mesh);
    this.staticMeshes.push(mesh);

    const bw = axis === 'x' ? length : 0.74;
    const bd = axis === 'z' ? length : 0.74;
    this.physics.addStaticBox(cx, baseY + 0.55, cz, bw, 1.1, bd);
  }

  /**
   * Stacked Cylindrical Alpine Firewood Log Pile (replaces bark boxes outside Alpine Chalet!)
   */
  public addLogPile(cx: number, baseY: number, cz: number, length: number, axis: 'x' | 'z'): void {
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    if (axis === 'z') grp.rotation.y = Math.PI / 2;
    this.root.add(grp);

    const barkMat = this.mats.getPBR('bark', 1, 1);
    const cutMat = this.mats.getPBR('wood', 1, 1, { color: 0xc29b6c });
    const logGeo = new THREE.CylinderGeometry(0.16, 0.17, length, 10);
    logGeo.rotateZ(Math.PI / 2);

    const rows = [
      { y: 0.17, zs: [-0.34, 0, 0.34] },
      { y: 0.45, zs: [-0.28, 0.02, 0.3] },
      { y: 0.73, zs: [-0.22, 0.12] },
      { y: 0.99, zs: [-0.04] }
    ];
    for (const r of rows) {
      for (const lz of r.zs) {
        const log = new THREE.Mesh(logGeo, [barkMat, cutMat, cutMat]);
        log.position.set(0, r.y, lz);
        log.castShadow = true;
        log.receiveShadow = true;
        log.userData.surface = 'wood';
        grp.add(log);
        this.staticMeshes.push(log);
      }
    }
    // Snow cap dusted on top log
    const snowCap = new THREE.Mesh(
      new RoundedBoxGeometry(length * 0.94, 0.1, 0.42, 2, 0.04),
      this.mats.getPBR('snow', 1, 1, { roughness: 0.76 })
    );
    snowCap.position.set(0, 1.15, -0.04);
    grp.add(snowCap);

    const bw = axis === 'x' ? length : 0.92;
    const bd = axis === 'z' ? length : 0.92;
    this.physics.addStaticBox(cx, baseY + 0.56, cz, bw, 1.12, bd);
  }

  /**
   * Beveled Military Tactical Equipment Crate with Reinforced Corner Ribs & Latches!
   */
  public addTacticalCrate(cx: number, baseY: number, cz: number, w = 2.0, h = 1.2, d = 1.5): void {
    if (this.optionalModels?.tacticalCrate) {
      const crate = this.optionalModels.tacticalCrate.clone(true);
      crate.scale.set(w, h, d);
      crate.position.set(cx, baseY, cz);
      crate.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.userData.surface = 'metal';
          this.staticMeshes.push(obj);
        }
      });
      this.root.add(crate);
      this.addContactShadow(cx, baseY, cz, w * 1.32, d * 1.32, 0.45);
      this.physics.addStaticBox(cx, baseY + h * 0.5, cz, w, h, d);
      return;
    }

    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    this.root.add(grp);

    const body = new THREE.Mesh(
      new RoundedBoxGeometry(w, h, d, 3, 0.07),
      this.mats.special.tacticalCrate
    );
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.surface = 'metal';
    grp.add(body);

    // Lid lip + steel corner bumper straps
    const lid = new THREE.Mesh(
      new RoundedBoxGeometry(w + 0.05, 0.12, d + 0.05, 2, 0.03),
      this.mats.special.lightCasing
    );
    lid.position.y = h - 0.12;
    grp.add(lid);

    for (const rx of [-w * 0.32, w * 0.32]) {
      const rib = new THREE.Mesh(
        new RoundedBoxGeometry(0.11, h * 0.85, d + 0.06, 2, 0.025),
        this.mats.special.lightCasing
      );
      rib.position.set(rx, h * 0.48, 0);
      grp.add(rib);
    }

    this.physics.addStaticBox(cx, baseY + h * 0.5, cz, w, h, d);
    this.staticMeshes.push(body);
  }

  /**
   * Organic Sculpted Snow/Stone Boulder: uses Blender GLB crag boulder when present,
   * with graceful fallback to displaced IcosahedronGeometry.
   */
  public addOrganicBoulder(cx: number, baseY: number, cz: number, radius = 1.6, snowTop = false): void {
    if (this.optionalModels?.boulderRock) {
      const rock = this.optionalModels.boulderRock.clone(true);
      rock.scale.setScalar(radius);
      rock.position.set(cx, baseY - radius * 0.05, cz);
      rock.rotation.y = (cx * 1.37 + cz * 2.19) % (Math.PI * 2);
      if (!snowTop) {
        rock.traverse((obj) => {
          if (obj.name.toLowerCase().includes('snow')) obj.visible = false;
        });
      }
      rock.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.userData.surface = 'concrete';
          this.staticMeshes.push(obj);
        }
      });
      this.root.add(rock);
      this.addContactShadow(cx, baseY, cz, radius * 2.8, radius * 2.5, 0.45);
      this.physics.addStaticBox(cx, baseY + radius * 0.45, cz, radius * 1.6, radius * 1.1, radius * 1.6);
      return;
    }

    const geo = new THREE.IcosahedronGeometry(radius, 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cRock = new THREE.Color(0x4a5562);
    const cSnow = new THREE.Color(0xdce8f2);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n =
        1 +
        0.18 * Math.sin(x * 2.1 + cx) * Math.cos(z * 2.3 + cz) +
        0.12 * Math.sin(y * 3.4 + x * 1.7);
      const nx = x * n;
      const ny = y * n * 0.68;
      const nz = z * n;
      pos.setXYZ(i, nx, ny, nz);

      const snowAmt = snowTop ? THREE.MathUtils.clamp((ny / radius - 0.12) * 2.2, 0, 1) : 0;
      tmp.copy(cRock).lerp(cSnow, snowAmt);
      colors[i * 3 + 0] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.06
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, baseY + radius * 0.42, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.surface = 'concrete';
    this.root.add(mesh);
    this.staticMeshes.push(mesh);
    this.physics.addStaticBox(cx, baseY + radius * 0.45, cz, radius * 1.6, radius * 1.1, radius * 1.6);
  }

  /**
   * True Sweeping Gabled Alpine A-Frame Chalet Roof with Overhanging Eaves, Snow Blanket & Stone Chimney!
   * Completely replaces the boxy 3-step ziggurat roof from V3!
   */
  public addPitchedChaletRoof(
    baseY: number,
    widthX = 31.6,
    spanZ = 25.6,
    ridgeH = 5.4,
    chimneyZ = -1.8
  ): void {
    const grp = new THREE.Group();
    grp.position.set(0, baseY, 0);
    this.root.add(grp);

    // Solid ceiling slab for interior physics & occlusion
    this.addPBRBox(0, baseY + 0.15, 0, widthX - 1.2, 0.35, spanZ - 1.2, 'wood', 3.6, 'wood', { castShadow: true });

    // Sculpted Gable Timber Body (triangular prism running along X axis!)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-spanZ * 0.5, 0);
    gableShape.lineTo(spanZ * 0.5, 0);
    gableShape.lineTo(0, ridgeH);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
      depth: widthX - 2.6,
      bevelEnabled: false
    });
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-(widthX - 2.6) * 0.5, 0.25, 0);
    gableGeo.computeVertexNormals();
    const gableMesh = new THREE.Mesh(gableGeo, this.mats.getPBR('wood', 4, 2, { color: 0x704e32 }));
    gableMesh.castShadow = true;
    gableMesh.receiveShadow = true;
    grp.add(gableMesh);

    // Sweeping Overhanging Sloped Roof Panels (Timber underside + Thick Sculpted Snow Blanket on top!)
    const slopeLen = Math.hypot(spanZ * 0.5 + 1.6, ridgeH + 0.4);
    const slopeAng = Math.atan2(ridgeH + 0.4, spanZ * 0.5 + 1.6);
    const snowMat = this.mats.getPBR('snow', 5, 3, { roughness: 0.72 });
    const timberMat = this.mats.special.darkFurniture;

    for (const side of [-1, 1]) {
      // Dark wooden roof fascia & rafters slab
      const woodSlab = new THREE.Mesh(new RoundedBoxGeometry(widthX, 0.34, slopeLen, 2, 0.06), timberMat);
      woodSlab.position.set(0, ridgeH * 0.5 + 0.15, side * (spanZ * 0.25 + 0.35));
      woodSlab.rotation.x = side * slopeAng;
      woodSlab.castShadow = true;
      woodSlab.receiveShadow = true;
      grp.add(woodSlab);

      // Thick soft sculpted snow blanket sitting cleanly on top of each slope!
      const snowSlab = new THREE.Mesh(new RoundedBoxGeometry(widthX + 0.15, 0.42, slopeLen + 0.12, 3, 0.16), snowMat);
      snowSlab.position.set(0, ridgeH * 0.5 + 0.42, side * (spanZ * 0.25 + 0.35));
      snowSlab.rotation.x = side * slopeAng;
      snowSlab.receiveShadow = true;
      grp.add(snowSlab);
    }

    // Rounded snow ridge cap along the peak
    const ridgeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, widthX + 0.2, 12), snowMat);
    ridgeCap.rotation.z = Math.PI / 2;
    ridgeCap.position.set(0, ridgeH + 0.55, 0);
    grp.add(ridgeCap);

    // Exposed heavy wooden ridge beam protruding from gable ends
    const ridgeBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, widthX + 1.4, 10), timberMat);
    ridgeBeam.rotation.z = Math.PI / 2;
    ridgeBeam.position.set(0, ridgeH - 0.15, 0);
    grp.add(ridgeBeam);

    // Protruding Stone Fireplace Chimney Stack with chamfered coping & rain cap
    const chimMat = this.mats.getPBR('stone_tile', 2, 2.5);
    const chim = new THREE.Mesh(new RoundedBoxGeometry(2.3, 4.6, 1.7, 2, 0.08), chimMat);
    chim.position.set(0, ridgeH + 1.1, chimneyZ);
    chim.castShadow = true;
    grp.add(chim);

    const chimCap = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.24, 2.0, 2, 0.05), this.mats.special.lightCasing);
    chimCap.position.set(0, ridgeH + 3.45, chimneyZ);
    grp.add(chimCap);
  }

  /**
   * Curved Vaulted Subway Tunnel Arch Rib (Metro Labs — replaces flat rectangular ceiling beams!)
   */
  public addTunnelArchRib(zPos: number, spanX = 40, baseY = 4.6): void {
    const rad = spanX * 0.5;
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(rad, 0.42, 10, 32, Math.PI),
      this.mats.getPBR('concrete', 4, 1, { color: 0x3b444f })
    );
    arch.scale.set(1.0, 0.21, 1.0);
    arch.position.set(0, baseY, zPos);
    this.root.add(arch);
  }

  public buildWallWithOpenings(
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    height: number,
    thickness: number,
    axis: 'x' | 'z',
    tex: TextureSetKey,
    openings: WallOpening[],
    idPrefix: string,
    tintColor?: number
  ): void {
    const sorted = [...openings].sort((a, b) => a.offset - b.offset);
    let cursor = -length * 0.5;
    const end = length * 0.5;
    const surface = tex === 'brick' || tex === 'concrete' || tex === 'stone_tile' ? 'concrete' : 'plaster';

    const placeSeg = (segStart: number, segEnd: number, yLow: number, yHigh: number) => {
      const segLen = segEnd - segStart;
      const segH = yHigh - yLow;
      if (segLen <= 0.05 || segH <= 0.05) return;
      const midAlong = (segStart + segEnd) * 0.5;
      const sx = axis === 'x' ? cx + midAlong : cx;
      const sz = axis === 'z' ? cz + midAlong : cz;
      const w = axis === 'x' ? segLen : thickness;
      const d = axis === 'z' ? segLen : thickness;
      this.addPBRBox(sx, baseY + yLow + segH * 0.5, sz, w, segH, d, tex, 3.0, surface, {
        color: tintColor
      });
    };

    sorted.forEach((op, idx) => {
      const opStart = op.offset - op.width * 0.5;
      const opEnd = op.offset + op.width * 0.5;
      placeSeg(cursor, opStart, 0, height);
      if (op.bottom > 0.04) placeSeg(opStart, opEnd, 0, op.bottom);
      if (op.bottom + op.height < height - 0.04) placeSeg(opStart, opEnd, op.bottom + op.height, height);

      const ox = axis === 'x' ? cx + op.offset : cx;
      const oz = axis === 'z' ? cz + op.offset : cz;
      const frameMat = this.mats.special.darkFurniture;
      const ft = 0.09;

      if (axis === 'x') {
        this.addStaticBox(ox - op.width * 0.5, baseY + op.bottom + op.height * 0.5, oz, ft, op.height, thickness + 0.08, frameMat, 'wood', false);
        this.addStaticBox(ox + op.width * 0.5, baseY + op.bottom + op.height * 0.5, oz, ft, op.height, thickness + 0.08, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height, oz, op.width + ft, ft, thickness + 0.08, frameMat, 'wood', false);
        if (op.bottom > 0.04) {
          this.addStaticBox(ox, baseY + op.bottom, oz, op.width + ft, ft, thickness + 0.14, frameMat, 'wood', false);
        }
      } else {
        this.addStaticBox(ox, baseY + op.bottom + op.height * 0.5, oz - op.width * 0.5, thickness + 0.08, op.height, ft, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height * 0.5, oz + op.width * 0.5, thickness + 0.08, op.height, ft, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height, oz, thickness + 0.08, ft, op.width + ft, frameMat, 'wood', false);
        if (op.bottom > 0.04) {
          this.addStaticBox(ox, baseY + op.bottom, oz, thickness + 0.14, ft, op.width + ft, frameMat, 'wood', false);
        }
      }

      if (op.glass) {
        const gOff = axis === 'x' ? { x: 0, z: 0.14 } : { x: 0.14, z: 0 };
        this.destruction.addGlassPane(
          `${idPrefix}_glass_${idx}`,
          ox + gOff.x,
          baseY + op.bottom,
          oz + gOff.z,
          op.width - 0.08,
          op.height - 0.08,
          axis
        );
      }

      if (op.barricade) {
        // Floor-level doors & garage doors get a real 0.34m R6 Siege drone passage gap at the bottom!
        const hasDroneGap = op.bottom <= 0.05;
        this.destruction.addBarricade(
          `${idPrefix}_bar_${idx}`,
          ox,
          baseY + op.bottom,
          oz,
          op.width - 0.06,
          op.height - 0.06,
          axis,
          op.isGarage ?? false,
          op.portalId,
          hasDroneGap
        );
      }

      cursor = opEnd;
    });

    placeSeg(cursor, end, 0, height);
  }

  public addStaircase(
    x: number,
    yStart: number,
    zStart: number,
    width: number,
    rise: number,
    zEnd: number,
    steps: number,
    tex: TextureSetKey,
    axis: 'z' | 'x' = 'z'
  ): void {
    const stepH = rise / steps;
    const delta = axis === 'z' ? zEnd - zStart : zEnd - x;
    const stepD = Math.abs(delta) / steps;
    const dir = Math.sign(delta);
    const surf = tex === 'wood' ? 'wood' : 'concrete';

    for (let i = 0; i < steps; i++) {
      const sy = yStart + (i + 0.5) * stepH;
      if (axis === 'z') {
        const sz = zStart + (i + 0.5) * stepD * dir;
        this.addPBRBox(x, sy, sz, width, stepH, stepD + 0.05, tex, 2.2, surf, { castShadow: false });
      } else {
        const sx = x + (i + 0.5) * stepD * dir;
        this.addPBRBox(sx, sy, zStart, stepD + 0.05, stepH, width, tex, 2.2, surf, { castShadow: false });
      }
    }
  }

  /**
   * Sculpted Aerodynamic Tactical SWAT BearCat Armored Vehicle!
   * Extruded sloped body profile, wheel arches, tubular steel bullbar, multi-spoke rims, circular LED headlamps & pulsing strobe bar!
   */
  public addArmoredVan(cx: number, baseY: number, cz: number, rotY = 0): void {
    if (this.optionalModels?.vehicleBearcat) {
      const van = this.optionalModels.vehicleBearcat.clone(true);
      van.position.set(cx, baseY, cz);
      van.rotation.y = rotY;
      van.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.userData.surface = 'metal';
          this.staticMeshes.push(obj);
        }
      });
      this.root.add(van);
      this.addContactShadow(cx, baseY, cz, 3.6, 6.2, 0.56);
      const cos = Math.abs(Math.cos(rotY));
      const sin = Math.abs(Math.sin(rotY));
      this.physics.addStaticBox(cx, baseY + 1.15, cz, 2.3 * cos + 4.9 * sin, 2.3, 4.9 * cos + 2.3 * sin);
      return;
    }

    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const bodyMat = this.mats.special.vehiclePaint;
    const trimMat = this.mats.special.lightCasing;

    // Sculpted armored BearCat silhouette in (Z, Y) side profile -> extruded across X!
    const vanPts: [number, number][] = [
      [-2.85, 0.55],
      [-2.82, 1.32],
      [-2.1, 1.48],
      [-1.52, 2.32],
      [2.52, 2.34],
      [2.82, 2.1],
      [2.82, 0.58],
      [2.28, 0.58],
      [2.1, 0.96],
      [1.36, 0.96],
      [1.18, 0.55],
      [-1.22, 0.55],
      [-1.4, 0.96],
      [-2.16, 0.96],
      [-2.34, 0.55]
    ];
    const hullGeo = createExtrudedProfile(vanPts, 2.36, 0.09, 3);
    hullGeo.rotateY(-Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, bodyMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    hull.userData.surface = 'metal';
    grp.add(hull);

    // Armored angled windshield & side tactical windows
    const shield = new THREE.Mesh(new RoundedBoxGeometry(2.02, 0.64, 0.08, 2, 0.02), this.mats.special.glass);
    shield.position.set(0, 1.94, -1.76);
    shield.rotation.x = -0.58;
    grp.add(shield);

    for (const sx of [-1.19, 1.19]) {
      const sideWin = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.44, 1.5, 2, 0.02), this.mats.special.glass);
      sideWin.position.set(sx, 1.88, -0.3);
      grp.add(sideWin);
      // Wing side mirror
      const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.28, 0.14, 2, 0.03), trimMat);
      mirror.position.set(sx * 1.12, 1.65, -1.55);
      grp.add(mirror);
    }

    // Tubular steel ram bullbar + radiator grille
    const bullBar = new THREE.Mesh(new RoundedBoxGeometry(2.44, 0.34, 0.24, 2, 0.06), trimMat);
    bullBar.position.set(0, 0.72, -2.92);
    grp.add(bullBar);
    for (const bx of [-0.62, 0.62]) {
      const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.72, 10), trimMat);
      guard.position.set(bx, 1.05, -2.95);
      grp.add(guard);
    }
    const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.65, 10), trimMat);
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.set(0, 1.32, -2.95);
    grp.add(crossBar);

    // Roof tactical hatch turret
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.58, 0.14, 18), trimMat);
    hatch.position.set(0, 2.45, 0.75);
    grp.add(hatch);

    // 4 Sculpted Rubber Tires + Deep-Dish Alloy Rims + Brake Caliper Detail
    const tireGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.36, 18);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.39, 14);
    rimGeo.rotateZ(Math.PI / 2);
    for (const wx of [-1.14, 1.14]) {
      for (const wz of [-1.78, 1.72]) {
        const tire = new THREE.Mesh(tireGeo, this.mats.special.tireRubber);
        tire.position.set(wx, 0.5, wz);
        tire.castShadow = true;
        grp.add(tire);
        const rim = new THREE.Mesh(rimGeo, this.mats.special.gunMetal);
        rim.position.set(wx, 0.5, wz);
        grp.add(rim);
        const hub = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), this.mats.special.gunChrome);
        hub.position.set(wx + Math.sign(wx) * 0.17, 0.5, wz);
        grp.add(hub);
      }
    }

    // Circular LED Headlamps + Twin Rear Brake Lights
    for (const hx of [-0.88, 0.88]) {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 14), this.mats.special.headlightGlow);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(hx, 1.12, -2.86);
      grp.add(hl);

      const tail = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.14, 0.06, 2, 0.02), this.mats.special.redEmergency);
      tail.position.set(hx, 1.1, 2.86);
      grp.add(tail);
    }

    // Animated Alternating Red / Blue SWAT Roof Strobe Lightbar!
    const barLMat = this.mats.special.visorGlowAlpha.clone();
    const barRMat = this.mats.special.redEmergency.clone();
    const barL = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.14, 0.26, 2, 0.04), barLMat);
    barL.position.set(-0.38, 2.48, -0.92);
    grp.add(barL);
    const barR = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.14, 0.26, 2, 0.04), barRMat);
    barR.position.set(0.38, 2.48, -0.92);
    grp.add(barR);

    const phaseOff = (cx + cz) * 0.3;
    this.animCallbacks.push((t) => {
      const pulse = Math.sin((t + phaseOff) * 9.5);
      barLMat.emissiveIntensity = pulse > 0 ? 2.8 : 0.35;
      barRMat.emissiveIntensity = pulse <= 0 ? 2.8 : 0.35;
    });

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const bw = 2.55 * cos + 5.9 * sin;
    const bd = 5.9 * cos + 2.55 * sin;
    this.physics.addStaticBox(cx, baseY + 1.25, cz, bw, 2.5, bd);
    this.staticMeshes.push(hull);
  }

  /**
   * Courtyard / Industrial Floodlight Tower with Tapered Cylindrical Mast & Volumetric Light Shaft!
   */
  public addFloodlightTower(
    x: number,
    z: number,
    targetX: number,
    targetZ: number,
    height = 7.0,
    withPointLight = true,
    warm = false
  ): void {
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.16, height, 12),
      this.mats.getPBR('metal', 1, 2)
    );
    mast.position.set(x, height * 0.5, z);
    mast.castShadow = true;
    this.root.add(mast);
    this.physics.addStaticBox(x, height * 0.5, z, 0.32, height, 0.32);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.45, 12),
      this.mats.getPBR('concrete', 1, 1)
    );
    base.position.set(x, 0.225, z);
    this.root.add(base);

    const head = new THREE.Mesh(
      new RoundedBoxGeometry(1.08, 0.34, 0.42, 2, 0.06),
      this.mats.special.lightCasing
    );
    head.position.set(x, height, z);
    head.lookAt(targetX, 1.2, targetZ);
    this.root.add(head);

    const bulb = new THREE.Mesh(
      new RoundedBoxGeometry(0.92, 0.22, 0.08, 2, 0.02),
      this.mats.special.lampEmissiveOn
    );
    bulb.position.set(0, 0, 0.22);
    head.add(bulb);

    const coneGeo = new THREE.ConeGeometry(3.8, height * 1.15, 16, 1, true);
    const cone = new THREE.Mesh(
      coneGeo,
      warm ? this.mats.special.volumetricBeamWarm : this.mats.special.volumetricBeamBlue
    );
    cone.position.set((x + targetX) * 0.18 + x * 0.82, height * 0.5, (z + targetZ) * 0.18 + z * 0.82);
    this.root.add(cone);
    void withPointLight;
  }

  /**
   * Builds an organic alpine conifer: uses Blender GLB (56+ drooping pine boughs!) when present,
   * falling back to multi-tier procedural geometry if GLB is absent.
   */
  private addOrganicPineTree(tx: number, tz: number, h: number, seed: number, snowy: boolean): void {
    if (this.optionalModels?.pineTree) {
      const tree = this.optionalModels.pineTree.clone(true);
      const s = h / 10.0;
      tree.scale.set(s * (0.94 + (seed % 3) * 0.06), s, s * (0.94 + ((seed + 1) % 3) * 0.06));
      tree.position.set(tx, -0.35, tz);
      tree.rotation.set(
        Math.sin(seed * 3.1) * 0.025,
        seed * 1.73,
        Math.cos(seed * 2.3) * 0.025
      );
      tree.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = Math.hypot(tx, tz) <= 34;
          obj.receiveShadow = true;
        }
      });
      if (!snowy) {
        tree.traverse((obj) => {
          if (obj.name.toLowerCase().includes('snow')) obj.visible = false;
        });
      }
      this.root.add(tree);
      this.addContactShadow(tx, -0.32, tz, h * 0.56, h * 0.56, 0.36);
      return;
    }

    const trunkMat = this.mats.getPBR('bark', 1, 2, { color: 0x4b382a });
    const foliageMat = snowy ? this.mats.special.snowPineFoliage : this.mats.special.pineFoliage;
    const snowMat = this.mats.getPBR('snow', 1, 1, { roughness: 0.74 });

    const grp = new THREE.Group();
    grp.position.set(tx, -0.35, tz);
    grp.rotation.y = seed * 1.7;
    this.root.add(grp);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, h * 0.44, 8), trunkMat);
    trunk.position.y = h * 0.22;
    grp.add(trunk);

    // 4 layered staggered pine bough tiers (ZERO single-cone toy trees!)
    const tiers = [
      { y: 0.38, r: 2.85, th: 0.34, sides: 9 },
      { y: 0.56, r: 2.3, th: 0.3, sides: 8 },
      { y: 0.73, r: 1.68, th: 0.26, sides: 8 },
      { y: 0.88, r: 1.02, th: 0.22, sides: 7 }
    ];
    tiers.forEach((tr, idx) => {
      const rad = tr.r * (0.9 + ((seed + idx) % 3) * 0.12);
      const tier = new THREE.Mesh(new THREE.ConeGeometry(rad, h * tr.th, tr.sides), foliageMat);
      tier.position.y = h * tr.y;
      tier.rotation.y = idx * 0.65;
      grp.add(tier);

      if (snowy && idx >= 1) {
        const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.74, h * tr.th * 0.42, tr.sides), snowMat);
        cap.position.y = h * (tr.y + tr.th * 0.32);
        cap.rotation.y = idx * 0.65;
        grp.add(cap);
      }
    });
  }

  /**
   * Builds a continuous 360-degree rugged ridged Alpine Mountain Range Ring with rocky normal-map micro-relief!
   */
  private addOrganicAlpineMountains(): void {
    const segAng = 160;
    const segRad = 22;
    const innerR = 64;
    const outerR = 185;

    const verts: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const colBase = new THREE.Color(0x232d38);
    const colRock = new THREE.Color(0x3a424c);
    const colCliff = new THREE.Color(0x2a313a);
    const colSnow = new THREE.Color(0xd2e0ee);
    const tmp = new THREE.Color();

    const sampleHeight = (ang: number, t: number): number => {
      const env = Math.sin(Math.pow(t, 0.82) * Math.PI) * (0.58 + 0.65 * t);
      // Multi-octave ridged multifractal peaks (sharp dramatic crests instead of smooth blobs!)
      const r1 = Math.pow(1.0 - Math.abs(Math.sin(ang * 4.5 + 0.35)), 1.6);
      const r2 = Math.pow(1.0 - Math.abs(Math.sin(ang * 9.0 + t * 5.8 - 0.7)), 1.9) * 0.62;
      const r3 = Math.pow(1.0 - Math.abs(Math.cos(ang * 17.0 - t * 11.2)), 2.0) * 0.34;
      const r4 = Math.sin(ang * 31.0 + t * 19.0) * 0.14;
      const crag = Math.abs(Math.sin(ang * 7.0 + t * 4.1) * Math.cos(ang * 13.0 - t * 3.2)) * 0.38;
      return Math.max(0, env * (18 + 52 * r1 + 26 * r2 + 16 * r3 + 8 * r4 + 20 * crag));
    };

    for (let r = 0; r <= segRad; r++) {
      const t = r / segRad;
      const rad = THREE.MathUtils.lerp(innerR, outerR, t);
      for (let a = 0; a <= segAng; a++) {
        const ang = (a / segAng) * Math.PI * 2;
        const h = sampleHeight(ang, t) - 1.4;
        verts.push(Math.cos(ang) * rad, h, Math.sin(ang) * rad);
        uvs.push((a / segAng) * 28, t * 6);

        // Estimate slope to keep steep rock faces dark granite while upper ledges hold snow!
        const hNext = sampleHeight(ang, Math.min(1, t + 0.04)) - 1.4;
        const slope = Math.abs(hNext - h) / Math.max(1.0, (outerR - innerR) * 0.04);
        const snowLine = 17 + Math.sin(ang * 9.0) * 5.5 + Math.cos(ang * 17.0) * 3.0;
        const altSnow = THREE.MathUtils.clamp((h - snowLine) / 14.0, 0, 1);
        const cliffFactor = THREE.MathUtils.clamp((slope - 0.55) / 0.8, 0, 1);
        const snowMix = altSnow * (1.0 - cliffFactor * 0.78);
        const lowMix = THREE.MathUtils.clamp(h / 15.0, 0, 1);
        tmp.copy(colBase).lerp(colRock, lowMix).lerp(colCliff, cliffFactor * 0.65).lerp(colSnow, snowMix);
        colors.push(tmp.r, tmp.g, tmp.b);
      }
    }

    const row = segAng + 1;
    for (let r = 0; r < segRad; r++) {
      for (let a = 0; a < segAng; a++) {
        const i0 = r * row + a;
        const i1 = i0 + 1;
        const i2 = (r + 1) * row + a;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const rockNor = this.mats.getPBR('stone_tile', 1, 1).normalMap;
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: rockNor || undefined,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughness: 0.94,
      metalness: 0.04,
      flatShading: false
    });
    const mtnMesh = new THREE.Mesh(geo, mat);
    this.root.add(mtnMesh);
  }

  /**
   * Distant skyline / organic pine forest / harbor cranes / sculpted alpine mountain range!
   * CRITICAL BUGFIX V4: Outer ground skirt ONLY covers OUTSIDE the playable perimeter (|x|>38 or |z|>36),
   * completely eliminating the white/dark ground plane cutting through basements & garage ramps!
   */
  public addSurroundingBackdrop(style: 'suburbs' | 'urban' | 'harbor' | 'alpine' | 'metro'): void {
    if (style === 'metro') {
      const shell = new THREE.Mesh(
        new THREE.BoxGeometry(115, 22, 115),
        new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.95, side: THREE.BackSide })
      );
      shell.position.set(0, 6.5, 0);
      this.root.add(shell);
      return;
    }

    // 4-panel outer terrain frame leaving an OPEN HOLE across [-38..+38, -36..+36] so basements & ramps are 100% clear!
    const outerColor = style === 'alpine' ? 0xcad9e6 : 0x0b0f17;
    const outerMat = new THREE.MeshStandardMaterial({
      color: outerColor,
      roughness: style === 'alpine' ? 0.85 : 0.96
    });
    const holeX = 38.5;
    const holeZ = 36.5;
    const far = 210;
    const strips: [number, number, number, number][] = [
      [0, -(holeZ + far) * 0.5, far * 2, far - holeZ], // North skirt
      [0, (holeZ + far) * 0.5, far * 2, far - holeZ], // South skirt
      [-(holeX + far) * 0.5, 0, far - holeX, holeZ * 2], // West skirt
      [(holeX + far) * 0.5, 0, far - holeX, holeZ * 2] // East skirt
    ];
    for (const [sx, sz, sw, sd] of strips) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), outerMat);
      p.rotation.x = -Math.PI / 2;
      p.position.set(sx, -0.35, sz);
      this.root.add(p);
    }

    if (style === 'alpine') {
      // Multi-tiered organic snow-dusted pine forest ring
      for (let i = 0; i < 48; i++) {
        const ang = (i / 48) * Math.PI * 2 + (i % 3) * 0.04;
        const rad = 41 + (i % 5) * 6.2;
        const tx = Math.cos(ang) * rad;
        const tz = Math.sin(ang) * rad;
        const h = 9.0 + (i % 4) * 3.4;
        this.addOrganicPineTree(tx, tz, h, i, true);
      }
      // Sculpted alpine granite & snow boulders outside the perimeter wall
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + 0.22;
        const rad = 43 + (i % 3) * 5;
        this.addOrganicBoulder(Math.cos(ang) * rad, -0.4, Math.sin(ang) * rad, 2.2 + (i % 3) * 0.9, true);
      }
      // Continuous organic displaced Alpine mountain range (ZERO cone party hats!)
      this.addOrganicAlpineMountains();
      return;
    }

    if (style === 'suburbs') {
      for (let i = 0; i < 42; i++) {
        const ang = (i / 42) * Math.PI * 2 + (i % 3) * 0.04;
        const rad = 42 + (i % 5) * 6.5;
        this.addOrganicPineTree(Math.cos(ang) * rad, Math.sin(ang) * rad, 8.2 + (i % 4) * 3.0, i, false);
      }
    }

    // Distant urban/industrial skyline towers with terraced setbacks & lit window tiers
    const towerCount = style === 'urban' ? 38 : style === 'harbor' ? 22 : 18;
    const winMatWarm = new THREE.MeshBasicMaterial({ color: 0xffd280 });
    const winMatBlue = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
    for (let i = 0; i < towerCount; i++) {
      const ang = (i / towerCount) * Math.PI * 2;
      const rad = style === 'urban' ? 56 + (i % 4) * 14 : 74 + (i % 3) * 16;
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad;
      const bw = 7 + (i % 4) * 3.5;
      const bd = 7 + ((i + 2) % 4) * 3.5;
      const bh = style === 'urban' ? 26 + (i % 6) * 11 : 15 + (i % 5) * 7;

      const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), this.mats.special.cityTower);
      bldg.position.set(bx, bh * 0.5 - 0.5, bz);
      this.root.add(bldg);

      // Crown setback + glowing penthouse window strip
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.68, bh * 0.16, bd * 0.68),
        this.mats.special.cityTower
      );
      crown.position.set(bx, bh + bh * 0.06, bz);
      this.root.add(crown);

      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.72, 0.5, bd * 0.72),
        i % 3 === 0 ? this.mats.special.redEmergency : i % 2 === 0 ? winMatWarm : winMatBlue
      );
      beacon.position.set(bx, bh - 2.2, bz);
      this.root.add(beacon);
    }

    if (style === 'harbor') {
      const craneMat = this.mats.getPBR('rust_metal', 2, 2, { color: 0x3b4856 });
      for (const cx of [-45, 45]) {
        for (const lz of [-15, 15]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.85, 24, 8), craneMat);
          leg.position.set(cx, 12, lz);
          this.root.add(leg);
        }
        const boom = new THREE.Mesh(new RoundedBoxGeometry(2.2, 2.0, 44, 2, 0.2), craneMat);
        boom.position.set(cx, 22, 0);
        this.root.add(boom);
        const warn = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), this.mats.special.redEmergency);
        warn.position.set(cx, 24.5, 0);
        this.root.add(warn);
      }
    }
  }

  public addRainStreaks(
    count = 950,
    areaW = 68,
    areaD = 68,
    excludeIndoor?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      let x = (Math.random() - 0.5) * areaW;
      let z = (Math.random() - 0.5) * areaD;
      if (
        excludeIndoor &&
        x > excludeIndoor.minX &&
        x < excludeIndoor.maxX &&
        z > excludeIndoor.minZ &&
        z < excludeIndoor.maxZ
      ) {
        x = x < 0 ? excludeIndoor.minX - 1.2 - Math.random() * 14 : excludeIndoor.maxX + 1.2 + Math.random() * 14;
      }
      const y = Math.random() * 20;
      const len = 0.55 + Math.random() * 0.45;
      positions[i * 6 + 0] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x + 0.06;
      positions[i * 6 + 4] = y - len;
      positions[i * 6 + 5] = z + 0.04;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xaad0f5,
      transparent: true,
      opacity: 0.28
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.root.add(this.rainLines);
  }

  public addSnowfall(
    count = 1200,
    areaW = 72,
    areaD = 72,
    excludeIndoor?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      let x = (Math.random() - 0.5) * areaW;
      let z = (Math.random() - 0.5) * areaD;
      if (
        excludeIndoor &&
        x > excludeIndoor.minX &&
        x < excludeIndoor.maxX &&
        z > excludeIndoor.minZ &&
        z < excludeIndoor.maxZ
      ) {
        x = x < 0 ? excludeIndoor.minX - 1.5 - Math.random() * 16 : excludeIndoor.maxX + 1.5 + Math.random() * 16;
      }
      positions[i * 3 + 0] = x;
      positions[i * 3 + 1] = Math.random() * 22;
      positions[i * 3 + 2] = z;
    }

    const sfCanvas = document.createElement('canvas');
    sfCanvas.width = 32;
    sfCanvas.height = 32;
    const sctx = sfCanvas.getContext('2d')!;
    const grad = sctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(240, 248, 255, 0.95)');
    grad.addColorStop(0.45, 'rgba(220, 236, 252, 0.55)');
    grad.addColorStop(1, 'rgba(220, 236, 252, 0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 32, 32);
    const sfTex = new THREE.CanvasTexture(sfCanvas);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xeef6ff,
      map: sfTex,
      size: 0.22,
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.root.add(this.snowPoints);
  }

  /**
   * Sculpted Alpine Chalet Stone Hearth Fireplace with Cylindrical Charred Logs & Dynamic Flickering Flames!
   */
  public addFireplace(cx: number, baseY: number, cz: number, rotY = 0): void {
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const stone = this.mats.getPBR('stone_tile', 1.6, 2.2, { roughness: 0.85 });
    const plinth = new THREE.Mesh(new RoundedBoxGeometry(3.45, 0.36, 1.48, 3, 0.06), stone);
    plinth.position.set(0, 0.18, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    grp.add(plinth);

    for (const px of [-1.25, 1.25]) {
      const pil = new THREE.Mesh(new RoundedBoxGeometry(0.86, 1.82, 1.24, 3, 0.07), stone);
      pil.position.set(px, 1.15, 0);
      pil.castShadow = true;
      grp.add(pil);
    }

    const chimney = new THREE.Mesh(new RoundedBoxGeometry(3.2, 5.4, 1.24, 3, 0.08), stone);
    chimney.position.set(0, 4.7, 0);
    chimney.castShadow = true;
    grp.add(chimney);

    const mantel = new THREE.Mesh(new RoundedBoxGeometry(3.68, 0.24, 1.62, 3, 0.06), this.mats.special.darkFurniture);
    mantel.position.set(0, 2.06, 0.08);
    grp.add(mantel);

    // Stacked cylindrical charred firewood logs inside hearth
    const logGeo = new THREE.CylinderGeometry(0.11, 0.12, 1.15, 10);
    logGeo.rotateZ(Math.PI / 2);
    for (const [ly, lz, ry] of [
      [0.44, -0.1, 0.12],
      [0.44, 0.14, -0.08],
      [0.58, 0.02, 0.28]
    ]) {
      const log = new THREE.Mesh(logGeo, this.mats.special.charredWood);
      log.position.set(0, ly, lz);
      log.rotation.y = ry;
      grp.add(log);
    }

    // Animated layered sculpted flame tongues + glowing ember bed
    const flameGroup = new THREE.Group();
    flameGroup.position.set(0, 0.56, 0.02);
    grp.add(flameGroup);

    const flameMat = this.mats.special.fireGlow.clone();
    const flames: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const fl = new THREE.Mesh(
        new THREE.ConeGeometry(0.18 + (i % 2) * 0.08, 0.52 + (i % 3) * 0.18, 8),
        flameMat
      );
      fl.position.set((i - 2) * 0.24, 0.24, (i % 2 - 0.5) * 0.12);
      flameGroup.add(fl);
      flames.push(fl);
    }

    const fireLight = new THREE.PointLight(0xff8433, 12.5, 19, 1.5);
    fireLight.position.set(0, 1.15, 0.52);
    grp.add(fireLight);

    this.animCallbacks.push((t) => {
      const flick = 1 + Math.sin(t * 11.3) * 0.12 + Math.sin(t * 23.7) * 0.07;
      fireLight.intensity = 12.2 * flick;
      for (let i = 0; i < flames.length; i++) {
        flames[i].scale.y = 0.82 + Math.sin(t * (9 + i * 2.3) + i) * 0.24;
        flames[i].rotation.z = Math.sin(t * 6.5 + i * 1.4) * 0.12;
      }
    });

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    this.physics.addStaticBox(cx, baseY + 3.5, cz, 3.4 * cos + 1.4 * sin, 7.0, 1.4 * cos + 3.4 * sin);
    this.staticMeshes.push(plinth, chimney);
  }

  /**
   * Aerodynamic Sculpted Walk-Through Metro Subway Car!
   * Curved arched roofline, beveled sloped front/rear cabs, recessed windshields, circular LED headlights & interior handrails!
   */
  public addSubwayCar(
    cx: number,
    baseY: number,
    cz: number,
    length = 15.0,
    stripeHex = 0x0284c7,
    idPrefix = 'train'
  ): void {
    const w = 3.1;
    const h = 2.95;
    const bodyMat = this.mats.getPBR('metal', 2, 1, { color: 0xc8d2dc, metalness: 0.72, roughness: 0.3 });
    const darkTrim = this.mats.special.lightCasing;
    const stripeMat = new THREE.MeshPhysicalMaterial({
      color: stripeHex,
      roughness: 0.35,
      metalness: 0.35,
      clearcoat: 0.4
    });
    const floorMat = this.mats.getPBR('painted_concrete', 2, 4, { color: 0x3b444f });

    // Train floor & curved arched subway roof (properly oriented along Z, domed gently in +Y!)
    this.addStaticBox(cx, baseY + 0.14, cz, w, 0.28, length, floorMat, 'metal', true, false);
    const roofGeo = new THREE.CylinderGeometry(w * 0.505, w * 0.505, length - 0.15, 18, 1, false, Math.PI * 0.5, Math.PI);
    roofGeo.rotateX(Math.PI / 2);
    const roofMesh = new THREE.Mesh(roofGeo, bodyMat);
    roofMesh.scale.set(1, 0.17, 1);
    roofMesh.position.set(cx, baseY + h - 0.14, cz);
    roofMesh.castShadow = true;
    this.root.add(roofMesh);
    this.physics.addStaticBox(cx, baseY + h - 0.08, cz, w + 0.1, 0.26, length);

    // Sculpted beveled aerodynamic front & rear driver cabs!
    for (const endDir of [-1, 1]) {
      const ez = cz + endDir * (length * 0.5);
      const cab = new THREE.Mesh(new RoundedBoxGeometry(w, h - 0.15, 0.42, 3, 0.12), bodyMat);
      cab.position.set(cx, baseY + h * 0.5, ez);
      cab.castShadow = true;
      cab.receiveShadow = true;
      this.root.add(cab);
      this.staticMeshes.push(cab);
      this.physics.addStaticBox(cx, baseY + h * 0.5, ez, w, h, 0.4);

      // Sloped tinted driver cab windshield + LED destination header bar
      const wind = new THREE.Mesh(new RoundedBoxGeometry(2.35, 0.96, 0.08, 2, 0.03), this.mats.special.glass);
      wind.position.set(cx, baseY + 1.92, ez + endDir * 0.2);
      this.root.add(wind);

      const dest = new THREE.Mesh(
        new RoundedBoxGeometry(1.5, 0.18, 0.06, 2, 0.02),
        stripeHex === 0x0ea5e9 ? this.mats.special.visorGlowAlpha : this.mats.special.visorGlowBravo
      );
      dest.position.set(cx, baseY + 2.52, ez + endDir * 0.21);
      this.root.add(dest);

      // Circular recessed LED headlamps + bumper skirt
      const skirt = new THREE.Mesh(new RoundedBoxGeometry(w - 0.15, 0.34, 0.22, 2, 0.06), darkTrim);
      skirt.position.set(cx, baseY + 0.32, ez + endDir * 0.18);
      this.root.add(skirt);

      for (const hx of [-0.95, 0.95]) {
        const lamp = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.07, 14),
          endDir > 0 ? this.mats.special.headlightGlow : this.mats.special.redEmergency
        );
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set(cx + hx, baseY + 1.04, ez + endDir * 0.22);
        this.root.add(lamp);
      }
    }

    // Side walls with 2 wide open boarding doorways + breakable windows + interior steel grab poles!
    const doorOffsets = [-length * 0.27, length * 0.27];
    for (const side of [-1, 1]) {
      const sx = cx + side * (w * 0.5 - 0.08);
      this.addStaticBox(sx, baseY + h - 0.36, cz, 0.18, 0.32, length - 0.2, stripeMat, 'metal', false, false);

      const segs: [number, number][] = [
        [-length * 0.5 + 0.2, doorOffsets[0] - 1.1],
        [doorOffsets[0] + 1.1, doorOffsets[1] - 1.1],
        [doorOffsets[1] + 1.1, length * 0.5 - 0.2]
      ];
      segs.forEach(([z0, z1], sIdx) => {
        const sl = z1 - z0;
        const zm = (z0 + z1) * 0.5;
        if (sl < 0.2) return;
        this.addStaticBox(sx, baseY + 0.65, cz + zm, 0.18, 1.05, sl, bodyMat, 'metal', true, true);
        if (sl > 1.2) {
          this.destruction.addGlassPane(
            `${idPrefix}_g_${side > 0 ? 'e' : 'w'}_${sIdx}`,
            sx,
            baseY + 1.18,
            cz + zm,
            sl - 0.15,
            1.28,
            'z'
          );
        }
      });
    }

    // Interior brushed steel grab poles
    for (const pz of [-2.4, 0, 2.4]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, h - 0.4, 10),
        this.mats.special.gunChrome
      );
      pole.position.set(cx, baseY + h * 0.5, cz + pz);
      this.root.add(pole);
    }

    const l = new THREE.PointLight(0xd9f2ff, 6.8, 15, 1.5);
    l.position.set(cx, baseY + h - 0.45, cz);
    this.root.add(l);
  }

  /**
   * Sculpted Glowing Cyan Bio-Lab Containment Cylinder with Structural Steel Ribs & Rising Bubbles!
   */
  public addBioTank(cx: number, baseY: number, cz: number, height = 3.2): void {
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    this.root.add(grp);

    const capMat = this.mats.special.lightCasing;
    const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.86, 0.44, 22), capMat);
    bot.position.y = 0.22;
    grp.add(bot);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.76, 0.44, 22), capMat);
    top.position.y = height - 0.22;
    grp.add(top);

    // 4 vertical steel structural ribs around the cylinder
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, height - 0.6, 8), this.mats.special.gunMetal);
      rib.position.set(Math.cos(ang) * 0.72, height * 0.5, Math.sin(ang) * 0.72);
      grp.add(rib);
    }

    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.64, 0.64, height - 0.8, 22),
      this.mats.special.bioTubeGlow
    );
    tube.position.y = height * 0.5;
    grp.add(tube);

    // Rising suspended glowing bubbles inside bio-fluid
    const bubbles: { m: THREE.Mesh; speed: number; phase: number }[] = [];
    const bMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc });
    for (let i = 0; i < 6; i++) {
      const bm = new THREE.Mesh(new THREE.SphereGeometry(0.045 + (i % 3) * 0.02, 8, 6), bMat);
      const ang = i * 1.1;
      bm.position.set(Math.cos(ang) * 0.26, 0.6 + i * 0.3, Math.sin(ang) * 0.26);
      grp.add(bm);
      bubbles.push({ m: bm, speed: 0.45 + (i % 3) * 0.2, phase: i * 0.4 });
    }

    const light = new THREE.PointLight(0x22d3ee, 5.8, 12, 1.6);
    light.position.y = height * 0.55;
    grp.add(light);

    this.animCallbacks.push((t) => {
      light.intensity = 5.5 + Math.sin(t * 2.6 + cx) * 0.8;
      for (const b of bubbles) {
        const y = 0.5 + ((t * b.speed + b.phase) % (height - 1.1));
        b.m.position.y = y;
      }
    });

    this.physics.addStaticBox(cx, baseY + height * 0.5, cz, 1.5, height, 1.5);
    this.staticMeshes.push(bot, tube);
  }

  public registerHardpointSpot(
    id: string,
    name: string,
    floorLabel: string,
    pos: THREE.Vector3,
    radius = 4.0
  ): void {
    this.hardpointSpots.push({
      id,
      name,
      floorLabel,
      position: pos.clone(),
      radius
    });
  }

  /**
   * Sculpted Plush Modern Designer Sofa with Individual Rounded Seat/Back Cushions, Throw Pillows & Wooden Legs!
   * ZERO sharp rectangular sofa blocks!
   */
  public addSofa(cx: number, baseY: number, cz: number, rotY = 0): void {
    const g = new THREE.Group();
    g.position.set(cx, baseY, cz);
    g.rotation.y = rotY;
    this.root.add(g);

    const fab = this.mats.special.sofaFabric;
    const pilMat = this.mats.special.sofaPillow;
    const wood = this.mats.special.darkFurniture;

    // Tapered walnut legs
    for (const lx of [-0.42, 0.42]) {
      for (const lz of [-1.42, 1.42]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.16, 10), wood);
        leg.position.set(lx, 0.08, lz);
        g.add(leg);
      }
    }

    // Rounded upholstered lower frame base
    const base = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.22, 3.16, 3, 0.06), fab);
    base.position.set(0, 0.24, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // 3 individual plush rounded seat cushions
    for (const czOff of [-0.94, 0, 0.94]) {
      const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.22, 0.91, 4, 0.08), fab);
      cushion.position.set(0.05, 0.44, czOff);
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      g.add(cushion);

      // Angled plush back cushion
      const backC = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.56, 0.89, 4, 0.09), fab);
      backC.position.set(-0.32, 0.72, czOff);
      backC.rotation.z = 0.18;
      backC.castShadow = true;
      g.add(backC);
    }

    // Curved upholstered back shell + bolster armrests
    const backShell = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.76, 3.16, 3, 0.07), fab);
    backShell.position.set(-0.44, 0.58, 0);
    backShell.castShadow = true;
    g.add(backShell);

    for (const az of [-1.48, 1.48]) {
      const arm = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.56, 0.26, 4, 0.09), fab);
      arm.position.set(0, 0.44, az);
      arm.castShadow = true;
      g.add(arm);

      // Accent throw pillow tucked against each armrest!
      const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.34, 0.34, 3, 0.07), pilMat);
      pillow.position.set(-0.08, 0.68, az * 0.84);
      pillow.rotation.set(az > 0 ? -0.32 : 0.32, 0.25, 0.22);
      g.add(pillow);
    }

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    this.physics.addStaticBox(cx, baseY + 0.5, cz, 1.12 * cos + 3.2 * sin, 1.0, 3.2 * cos + 1.12 * sin);
    this.staticMeshes.push(base, backShell);
  }

  /**
   * Sculpted Tactical Command Workstation with Beveled Desk, Curved Multi-Monitors & Ergonomic Swivel Chair!
   */
  public addTacticalDeskWithMonitors(cx: number, baseY: number, cz: number, rotY = 0): void {
    const g = new THREE.Group();
    g.position.set(cx, baseY, cz);
    g.rotation.y = rotY;
    this.root.add(g);

    const wood = this.mats.special.darkFurniture;
    const frameMat = this.mats.special.lightCasing;
    const top = new THREE.Mesh(new RoundedBoxGeometry(3.2, 0.09, 1.25, 3, 0.03), wood);
    top.position.set(0, 0.88, 0);
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    // Tubular A-frame steel legs
    for (const lx of [-1.42, 1.42]) {
      for (const lz of [-0.46, 0.46]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.86, 10), frameMat);
        leg.position.set(lx, 0.43, lz);
        g.add(leg);
      }
    }

    // Triple curved-bezel tactical command monitors + keyboard
    for (const mx of [-0.92, 0, 0.92]) {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.26, 10), frameMat);
      stand.position.set(mx, 1.05, -0.35);
      g.add(stand);
      const bezel = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.5, 0.045, 2, 0.015), frameMat);
      bezel.position.set(mx, 1.32, -0.35);
      bezel.rotation.y = mx * -0.22;
      g.add(bezel);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.81, 0.45), this.mats.special.screenGlow);
      scr.position.set(0, 0, 0.025);
      bezel.add(scr);
    }

    const kb = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.025, 0.16, 2, 0.008), frameMat);
    kb.position.set(0, 0.94, 0.16);
    g.add(kb);

    // Ergonomic Swivel Tactical Office Chair tucked in front of desk!
    const chair = new THREE.Group();
    chair.position.set(0.15, 0, 0.85);
    chair.rotation.y = 0.24;
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.44, 10), frameMat);
    piston.position.y = 0.26;
    chair.add(piston);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), frameMat);
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = a;
      spoke.position.set(Math.cos(a) * 0.16, 0.06, Math.sin(a) * 0.16);
      chair.add(spoke);
    }
    const cSeat = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.09, 0.52, 3, 0.04), this.mats.special.sofaFabric);
    cSeat.position.y = 0.5;
    chair.add(cSeat);
    const cBack = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.64, 0.09, 3, 0.04), this.mats.special.sofaFabric);
    cBack.position.set(0, 0.86, 0.24);
    cBack.rotation.x = 0.14;
    chair.add(cBack);
    g.add(chair);

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    this.physics.addStaticBox(cx, baseY + 0.48, cz, 3.2 * cos + 1.25 * sin, 0.96, 1.25 * cos + 3.2 * sin);
    this.staticMeshes.push(top);
  }

  public addShippingContainer(
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    axis: 'x' | 'z',
    colorHex: number,
    openThrough = false
  ): void {
    const w = axis === 'x' ? length : 2.6;
    const d = axis === 'z' ? length : 2.6;
    const h = 2.75;
    const mat = this.mats.getPBR('container', length / 2.2, 1.1, {
      color: colorHex,
      roughness: 0.54,
      metalness: 0.28
    });

    if (!openThrough) {
      this.addStaticBox(cx, baseY + h * 0.5, cz, w, h, d, mat, 'metal', true, true);
    } else {
      this.addStaticBox(cx, baseY + 0.08, cz, w, 0.16, d, this.mats.getPBR('wood', 2, 1), 'wood', true, false);
      this.addStaticBox(cx, baseY + h - 0.08, cz, w, 0.16, d, mat, 'metal', true, true);
      if (axis === 'x') {
        this.addStaticBox(cx, baseY + h * 0.5, cz - 1.22, length, h, 0.16, mat, 'metal', true, true);
        this.addStaticBox(cx, baseY + h * 0.5, cz + 1.22, length, h, 0.16, mat, 'metal', true, true);
      } else {
        this.addStaticBox(cx - 1.22, baseY + h * 0.5, cz, 0.16, h, length, mat, 'metal', true, true);
        this.addStaticBox(cx + 1.22, baseY + h * 0.5, cz, 0.16, h, length, mat, 'metal', true, true);
      }
    }

    // Steel ISO corner bumper pillars & top frame rail
    const trim = this.mats.special.lightCasing;
    for (const sx of [-w * 0.5 + 0.08, w * 0.5 - 0.08]) {
      for (const sz of [-d * 0.5 + 0.08, d * 0.5 - 0.08]) {
        const post = new THREE.Mesh(new RoundedBoxGeometry(0.18, h + 0.04, 0.18, 2, 0.03), trim);
        post.position.set(cx + sx, baseY + h * 0.5, cz + sz);
        this.root.add(post);
      }
    }
  }

  public registerDominationZone(
    id: 'A' | 'B' | 'C',
    name: string,
    floorLabel: string,
    pos: THREE.Vector3,
    radius: number
  ): void {
    const ringGeo = new THREE.RingGeometry(radius - 0.16, radius, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.copy(pos);
    this.root.add(ringMesh);

    const colGeo = new THREE.CylinderGeometry(radius, radius, 2.3, 32, 1, true);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.08,
      depthWrite: false
    });
    const beaconMesh = new THREE.Mesh(colGeo, colMat);
    beaconMesh.position.set(pos.x, pos.y + 1.15, pos.z);
    this.root.add(beaconMesh);

    this.domZones.push({
      id,
      name,
      floorLabel,
      position: pos.clone(),
      radius,
      owner: 'neutral',
      capturingTeam: null,
      progress: 0,
      contested: false,
      ringMesh,
      beaconMesh
    });
  }

  public registerBombSite(
    id: 'A' | 'B',
    name: string,
    floorLabel: string,
    pos: THREE.Vector3,
    radius = 3.6
  ): void {
    const grp = new THREE.Group();
    grp.position.copy(pos);
    this.root.add(grp);

    // Sculpted Armored R6 Biohazard Bomb Pelican Case + Twin Cylindrical Chemical Canisters!
    const base = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.72, 0.78, 3, 0.07), this.mats.special.bombCase);
    base.position.y = 0.36;
    base.castShadow = true;
    grp.add(base);

    const topUnit = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.34, 0.56, 3, 0.06), this.mats.special.lightCasing);
    topUnit.position.y = 0.88;
    grp.add(topUnit);

    const vialMat = this.mats.special.bombBioGlow.clone();
    for (const vx of [-0.24, 0.24]) {
      const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.54, 16), vialMat);
      vial.position.set(vx, 0.86, 0.15);
      grp.add(vial);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.06, 16), this.mats.special.gunMetal);
      cap.position.set(vx, 1.13, 0.15);
      grp.add(cap);
    }

    const ringGeo = new THREE.RingGeometry(radius - 0.12, radius, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    ring.position.y = 0.04;
    grp.add(ring);

    grp.visible = false;

    this.bombSites.push({
      id,
      name,
      floorLabel,
      position: pos.clone(),
      radius,
      group: grp,
      vialMat
    });
  }

  public registerCtfFlag(team: Team, name: string, homePos: THREE.Vector3): void {
    const grp = new THREE.Group();
    grp.position.copy(homePos);
    this.root.add(grp);

    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.78, 0.1, 24),
      this.mats.special.lightCasing
    );
    plate.position.y = 0.05;
    grp.add(plate);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.045, 2.75, 12),
      this.mats.special.gunMetal
    );
    pole.position.y = 1.38;
    grp.add(pole);

    const clothGeo = new THREE.PlaneGeometry(1.15, 0.68, 8, 2);
    clothGeo.translate(0.58, 0, 0);
    const clothMesh = new THREE.Mesh(
      clothGeo,
      team === 'alpha' ? this.mats.special.flagAlpha : this.mats.special.flagBravo
    );
    clothMesh.position.set(0, 2.32, 0);
    grp.add(clothMesh);

    grp.visible = false;

    this.ctfFlags.push({
      team,
      name,
      homePos: homePos.clone(),
      position: homePos.clone(),
      state: 'home',
      carrierId: null,
      carrierName: null,
      dropTimer: 0,
      group: grp,
      clothMesh
    });
  }

  private contactShadowMat: THREE.MeshBasicMaterial | null = null;
  private getGroundContactShadowMat(): THREE.MeshBasicMaterial {
    if (this.contactShadowMat) return this.contactShadowMat;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
    g.addColorStop(0, 'rgba(0,0,0,0.75)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });
    this.contactShadowMat.userData.disposable = true;
    return this.contactShadowMat;
  }

  /**
   * Batches repeated box props (bollards, timber posts, crates, pine accents) into ONE GPU InstancedMesh draw call.
   */
  public addInstancedBoxes(
    instances: { pos: [number, number, number]; scale: [number, number, number]; rotY?: number }[],
    mat: THREE.Material,
    castShadow = false
  ): THREE.InstancedMesh {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(geo, mat, instances.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < instances.length; i++) {
      const it = instances[i];
      dummy.position.set(it.pos[0], it.pos[1], it.pos[2]);
      dummy.scale.set(it.scale[0], it.scale[1], it.scale[2]);
      dummy.rotation.set(0, it.rotY ?? 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  /**
   * Grounded soft radial contact shadow decal to anchor vehicles and furniture to floors.
   */
  public addContactShadow(x: number, y: number, z: number, w: number, d: number, opacity = 0.52): void {
    const mat = this.getGroundContactShadowMat().clone();
    mat.opacity = opacity;
    mat.userData.disposable = true;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, y + 0.022, z);
    this.root.add(plane);
  }

  private puddleAlphaTex: THREE.CanvasTexture | null = null;
  private getPuddleAlphaTex(): THREE.CanvasTexture {
    if (this.puddleAlphaTex) return this.puddleAlphaTex;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 256);
    // Multi-lobe organic feathered puddle mask
    const lobes = [
      [128, 128, 92],
      [96, 118, 66],
      [162, 134, 62],
      [126, 94, 54],
      [134, 162, 56],
      [82, 148, 42],
      [172, 102, 40]
    ];
    for (const [lx, ly, lr] of lobes) {
      const g = ctx.createRadialGradient(lx, ly, lr * 0.15, lx, ly, lr);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.52)');
      g.addColorStop(0.82, 'rgba(255,255,255,0.14)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.fill();
    }
    this.puddleAlphaTex = new THREE.CanvasTexture(c);
    return this.puddleAlphaTex;
  }

  private moteTex: THREE.CanvasTexture | null = null;
  private getSoftMoteTex(): THREE.CanvasTexture {
    if (this.moteTex) return this.moteTex;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this.moteTex = new THREE.CanvasTexture(c);
    return this.moteTex;
  }

  /**
   * High-clearcoat reflective organic wet puddle decal using HDRI environment reflections at near-zero GPU cost.
   */
  public addWetPuddle(x: number, y: number, z: number, radiusX: number, radiusZ: number): void {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1420,
      alphaMap: this.getPuddleAlphaTex(),
      roughness: 0.05,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    });
    mat.userData.disposable = true;
    const puddle = new THREE.Mesh(geo, mat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.rotation.z = ((x * 13 + z * 7) % 628) * 0.01;
    puddle.scale.set(radiusX, radiusZ, 1);
    puddle.position.set(x, y + 0.028, z);
    this.root.add(puddle);
  }

  /**
   * Soft Fresnel + vertical-faded volumetric light cone (zero hard polygon edges!).
   */
  public addVolumetricShaft(
    x: number,
    y: number,
    z: number,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    color = 0xffe4b8,
    opacity = 0.14
  ): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 28, 1, true);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          // Smooth vertical falloff (zero hard top/bottom cuts)
          float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
          // Soft edge fade using view-angle facing (eliminates silhouette edges)
          float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float edge = pow(facing, 1.85);
          float alpha = vert * edge * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    mat.userData.disposable = true;
    const shaft = new THREE.Mesh(geo, mat);
    shaft.position.set(x, y, z);
    this.root.add(shaft);
    return shaft;
  }

  /**
   * Animated drifting atmospheric dust/spore motes (uses THREE.Points with soft radial sprite = 1 draw call).
   */
  public addAmbientMotes(
    count: number,
    spreadX: number,
    spreadZ: number,
    minY: number,
    maxY: number,
    color = 0xfde8c8,
    size = 0.14,
    opacity = 0.38
  ): void {
    const positions = new Float32Array(count * 3);
    const baseY = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * spreadX;
      const y = minY + Math.random() * (maxY - minY);
      positions[i * 3 + 1] = y;
      baseY[i] = y;
      positions[i * 3 + 2] = (Math.random() - 0.5) * spreadZ;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color,
      map: this.getSoftMoteTex(),
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    mat.userData.disposable = true;
    const pts = new THREE.Points(geo, mat);
    this.root.add(pts);
    this.animCallbacks.push((nowSec: number) => {
      const attr = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        attr.setY(i, baseY[i] + Math.sin(nowSec * 0.7 + i * 0.9) * 0.35);
      }
      attr.needsUpdate = true;
    });
  }

  /**
   * Instanced ground micro-detail (only 3-4 draw calls total per map!):
   * scattered gravel/rubble stones, alpine dry grass tufts, perimeter wheel-stops, and hazard door aprons.
   */
  public addGroundDetails(opts: {
    areaX: number;
    areaZ: number;
    seed: number;
    snowy?: boolean;
    hazardStrips?: [number, number, number, number, number][];
  }): void {
    const dummy = new THREE.Object3D();
    let s = Math.max(1, opts.seed);
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    // 1. Scattered gravel/rubble stones near perimeter & lanes (1 InstancedMesh call)
    const stoneCount = 96;
    const stoneGeo = new THREE.DodecahedronGeometry(0.11, 0);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: opts.snowy ? 0x62707e : 0x52575e,
      roughness: 0.92,
      metalness: 0.04
    });
    stoneMat.userData.disposable = true;
    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCount);
    let placed = 0;
    let attempts = 0;
    while (placed < stoneCount && attempts < stoneCount * 6) {
      attempts++;
      const rx = (rnd() * 2 - 1) * opts.areaX;
      const rz = (rnd() * 2 - 1) * opts.areaZ;
      // Keep interior building floors clean (only scatter stones outside central structures)
      if (Math.abs(rx) < opts.areaX * 0.56 && Math.abs(rz) < opts.areaZ * 0.56) continue;
      const sc = 0.55 + rnd() * 1.35;
      dummy.position.set(rx, 0.03 * sc, rz);
      dummy.rotation.set(rnd() * 3, rnd() * 6, rnd() * 3);
      dummy.scale.set(sc * 1.25, sc * 0.52, sc);
      dummy.updateMatrix();
      stones.setMatrixAt(placed++, dummy.matrix);
    }
    stones.count = placed;
    stones.instanceMatrix.needsUpdate = true;
    stones.receiveShadow = true;
    this.root.add(stones);

    // 2. Low-poly dry alpine scrub / grass tufts along perimeter walls (1 InstancedMesh call)
    const tuftCount = 72;
    const tuftGeo = new THREE.ConeGeometry(0.16, 0.34, 5);
    tuftGeo.translate(0, 0.14, 0);
    const tuftMat = new THREE.MeshStandardMaterial({
      color: opts.snowy ? 0x455346 : 0x505a3e,
      roughness: 0.95,
      metalness: 0.0
    });
    tuftMat.userData.disposable = true;
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
    for (let i = 0; i < tuftCount; i++) {
      const edge = i % 4;
      const spread = (rnd() * 2 - 1);
      const px = edge < 2 ? spread * opts.areaX : (edge === 2 ? -opts.areaX + rnd() * 5 : opts.areaX - rnd() * 5);
      const pz = edge >= 2 ? spread * opts.areaZ : (edge === 0 ? -opts.areaZ + rnd() * 5 : opts.areaZ - rnd() * 5);
      const sc = 0.7 + rnd() * 1.1;
      dummy.position.set(px, 0.0, pz);
      dummy.rotation.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
      dummy.scale.set(sc, sc * (0.7 + rnd() * 0.6), sc);
      dummy.updateMatrix();
      tufts.setMatrixAt(i, dummy.matrix);
    }
    tufts.instanceMatrix.needsUpdate = true;
    tufts.receiveShadow = true;
    this.root.add(tufts);

    // 3. Weathered yellow/black painted hazard apron decals in front of doors/bays
    if (opts.hazardStrips && opts.hazardStrips.length > 0) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = 'rgba(20, 22, 26, 0.68)';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = 'rgba(234, 179, 8, 0.78)';
      for (let x = -64; x < 320; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 64);
        ctx.lineTo(x + 16, 64);
        ctx.lineTo(x + 36, 0);
        ctx.lineTo(x + 20, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 60);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const hMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      });
      hMat.userData.disposable = true;
      for (const [hx, hy, hz, hw, hd] of opts.hazardStrips) {
        const dec = new THREE.Mesh(new THREE.PlaneGeometry(hw, hd), hMat);
        dec.rotation.x = -Math.PI / 2;
        dec.position.set(hx, hy + 0.024, hz);
        this.root.add(dec);
      }
    }
  }
}
