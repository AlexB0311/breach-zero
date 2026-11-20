import * as THREE from 'three';
import { MaterialLibrary, TextureSetKey } from '../engine/MaterialLibrary';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { NavGraph } from './NavGraph';
import { DominationZone, RappelAnchor, Team } from '../types';

interface WallOpening {
  offset: number; // along wall local length from center
  width: number;
  bottom: number; // relative to floor baseY
  height: number;
  barricade?: boolean;
  glass?: boolean;
  isGarage?: boolean;
  portalId?: string;
}

export interface BuiltMap {
  root: THREE.Group;
  staticMeshes: THREE.Object3D[];
  domZones: DominationZone[];
  rappelAnchors: RappelAnchor[];
  spawns: Record<Team, THREE.Vector3[]>;
  atmospherePoints?: THREE.Points;
}

export class MapBuilder {
  private scene: THREE.Scene;
  private mats: MaterialLibrary;
  private physics: PhysicsWorld;
  private destruction: DestructionSystem;
  private nav: NavGraph;

  private root!: THREE.Group;
  private staticMeshes: THREE.Object3D[] = [];
  private domZones: DominationZone[] = [];
  private rappelAnchors: RappelAnchor[] = [];
  private spawns: Record<Team, THREE.Vector3[]> = { alpha: [], bravo: [] };

  constructor(
    scene: THREE.Scene,
    mats: MaterialLibrary,
    physics: PhysicsWorld,
    destruction: DestructionSystem,
    nav: NavGraph
  ) {
    this.scene = scene;
    this.mats = mats;
    this.physics = physics;
    this.destruction = destruction;
    this.nav = nav;
  }

  public buildVillaKilo(): BuiltMap {
    if (this.root) this.scene.remove(this.root);
    this.root = new THREE.Group();
    this.root.name = 'VillaKiloCompound';
    this.scene.add(this.root);
    this.staticMeshes = [];
    this.domZones = [];
    this.rappelAnchors = [];
    this.destruction.clear();
    this.nav.clear();

    this.buildExteriorPerimeter();
    this.buildBasementFloor();
    this.buildGroundFloor();
    this.buildFirstFloor();
    this.buildRoof();
    this.buildStaircasesAndRamp();
    this.buildFurnitureAndCover();
    this.buildDominationZones();
    this.buildRappelAnchors();
    this.buildSpawns();
    this.buildNavigationGraph();
    const atmospherePoints = this.buildAtmosphereRain();

    return {
      root: this.root,
      staticMeshes: this.staticMeshes,
      domZones: this.domZones,
      rappelAnchors: this.rappelAnchors,
      spawns: this.spawns,
      atmospherePoints
    };
  }

  private buildAtmosphereRain(): THREE.Points {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      let x = (Math.random() - 0.5) * 64;
      let z = (Math.random() - 0.5) * 64;
      // Keep rain strictly outside Villa Kilo interior footprint!
      if (Math.abs(x) < 13.8 && Math.abs(z) < 10.8) {
        x = (x < 0 ? -1 : 1) * (14.5 + Math.random() * 16);
      }
      positions[i * 3] = x;
      positions[i * 3 + 1] = Math.random() * 18;
      positions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x9ec5e8,
      size: 0.08,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });
    const pts = new THREE.Points(geo, mat);
    this.root.add(pts);
    return pts;
  }

  private addStaticBox(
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

  private addPBRBox(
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
    const spanU = Math.max(w, d) / tileScale;
    const spanV = Math.max(h, Math.min(w, d)) / tileScale;
    const mat = this.mats.getPBR(tex, Math.max(0.5, spanU), Math.max(0.5, spanV), opts);
    return this.addStaticBox(
      x,
      y,
      z,
      w,
      h,
      d,
      mat,
      surface,
      opts?.withCollider ?? true,
      opts?.castShadow ?? true
    );
  }

  /**
   * Builds a true architectural wall with real cutouts for doors & windows (zero solid wall blocking windows!).
   */
  private buildWallWithOpenings(
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    height: number,
    thickness: number,
    axis: 'x' | 'z',
    tex: TextureSetKey,
    openings: WallOpening[],
    idPrefix: string
  ): void {
    const sorted = [...openings].sort((a, b) => a.offset - b.offset);
    let cursor = -length * 0.5;
    const end = length * 0.5;
    const surface = tex === 'brick' || tex === 'concrete' ? 'concrete' : 'plaster';

    const placeSegment = (segStart: number, segEnd: number, yLow: number, yHigh: number) => {
      const segLen = segEnd - segStart;
      const segH = yHigh - yLow;
      if (segLen <= 0.05 || segH <= 0.05) return;
      const midAlong = (segStart + segEnd) * 0.5;
      const sx = axis === 'x' ? cx + midAlong : cx;
      const sz = axis === 'z' ? cz + midAlong : cz;
      const w = axis === 'x' ? segLen : thickness;
      const d = axis === 'z' ? segLen : thickness;
      this.addPBRBox(sx, baseY + yLow + segH * 0.5, sz, w, segH, d, tex, 3.0, surface);
    };

    sorted.forEach((op, idx) => {
      const opStart = op.offset - op.width * 0.5;
      const opEnd = op.offset + op.width * 0.5;

      // Solid pillar before opening
      placeSegment(cursor, opStart, 0, height);
      // Sill below window
      if (op.bottom > 0.04) {
        placeSegment(opStart, opEnd, 0, op.bottom);
      }
      // Lintel above door/window
      if (op.bottom + op.height < height - 0.04) {
        placeSegment(opStart, opEnd, op.bottom + op.height, height);
      }

      // Opening world center
      const ox = axis === 'x' ? cx + op.offset : cx;
      const oz = axis === 'z' ? cz + op.offset : cz;

      // Trim frame around opening (visual depth)
      const frameMat = this.mats.special.darkFurniture;
      const ft = 0.08;
      if (axis === 'x') {
        this.addStaticBox(ox - op.width * 0.5, baseY + op.bottom + op.height * 0.5, oz, ft, op.height, thickness + 0.06, frameMat, 'wood', false);
        this.addStaticBox(ox + op.width * 0.5, baseY + op.bottom + op.height * 0.5, oz, ft, op.height, thickness + 0.06, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height, oz, op.width + ft, ft, thickness + 0.06, frameMat, 'wood', false);
      } else {
        this.addStaticBox(ox, baseY + op.bottom + op.height * 0.5, oz - op.width * 0.5, thickness + 0.06, op.height, ft, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height * 0.5, oz + op.width * 0.5, thickness + 0.06, op.height, ft, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height, oz, thickness + 0.06, ft, op.width + ft, frameMat, 'wood', false);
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
        this.destruction.addBarricade(
          `${idPrefix}_bar_${idx}`,
          ox,
          baseY + op.bottom,
          oz,
          op.width - 0.06,
          op.height - 0.06,
          axis,
          op.isGarage ?? false,
          op.portalId
        );
      }

      cursor = opEnd;
    });

    // Final solid wall pillar
    placeSegment(cursor, end, 0, height);
  }

  private buildExteriorPerimeter(): void {
    // Exterior Ground slabs around the house (leaving clean cutout for the Basement Ramp on North side: X[-6.2, -0.2], Z[-20.5, -10.0])
    // South courtyard (Z: +10 to +35)
    this.addPBRBox(0, -0.2, 22.5, 74, 0.4, 25, 'asphalt', 5.0, 'asphalt', { roughness: 0.72, castShadow: false });
    // West yard (X: -37 to -13, Z: -10 to +10)
    this.addPBRBox(-25, -0.2, 0, 24, 0.4, 20, 'asphalt', 5.0, 'asphalt', { roughness: 0.72, castShadow: false });
    // East yard (X: +13 to +37, Z: -10 to +10)
    this.addPBRBox(25, -0.2, 0, 24, 0.4, 20, 'asphalt', 5.0, 'asphalt', { roughness: 0.72, castShadow: false });
    // North yard split around Basement Ramp cutout (X ∈ [-6.0, -0.4], Z ∈ [-20.2, -10.0])
    this.addPBRBox(-21.5, -0.2, -15.1, 31, 0.4, 10.2, 'asphalt', 5.0, 'asphalt', { castShadow: false });
    this.addPBRBox(18.3, -0.2, -15.1, 37.4, 0.4, 10.2, 'asphalt', 5.0, 'asphalt', { castShadow: false });
    this.addPBRBox(0, -0.2, -27.6, 74, 0.4, 14.8, 'asphalt', 5.0, 'asphalt', { castShadow: false });

    // Concrete retaining walls bordering the North Garage Ramp trench
    this.addPBRBox(-6.2, -1.9, -15.1, 0.4, 3.8, 10.4, 'concrete', 3.0, 'concrete');
    this.addPBRBox(-0.2, -1.9, -15.1, 0.4, 3.8, 10.4, 'concrete', 3.0, 'concrete');

    // Perimeter compound walls (keeps everyone in the arena)
    this.addPBRBox(0, 2.2, 34, 70, 4.4, 0.8, 'concrete', 4.0, 'concrete');
    this.addPBRBox(0, 2.2, -34, 70, 4.4, 0.8, 'concrete', 4.0, 'concrete');
    this.addPBRBox(-34, 2.2, 0, 0.8, 4.4, 68, 'concrete', 4.0, 'concrete');
    this.addPBRBox(34, 2.2, 0, 0.8, 4.4, 68, 'concrete', 4.0, 'concrete');

    // Front Porch concrete pad
    this.addPBRBox(0, -0.04, 11.8, 6.2, 0.24, 3.2, 'concrete', 2.5, 'concrete');

    // Tactical Courtyard Floodlights (2 optimized lights for rich dusk atmosphere + high FPS)
    const addFloodTower = (x: number, z: number, targetX: number, targetZ: number, withLight: boolean) => {
      this.addStaticBox(x, 3.2, z, 0.22, 6.4, 0.22, this.mats.getPBR('metal'), 'metal');
      const head = this.addStaticBox(x, 6.4, z, 0.9, 0.35, 0.4, this.mats.special.lampEmissiveOn, 'metal', false, false);
      head.lookAt(targetX, 2.0, targetZ);
      if (withLight) {
        const spot = new THREE.PointLight(0x9ec5ff, 8, 28, 1.6);
        spot.position.set(x, 6.1, z);
        this.root.add(spot);
      }
    };
    addFloodTower(-16, 18, -4, 10, true);
    addFloodTower(16, 18, 4, 10, false);
    addFloodTower(-14, -22, -3, -10, true);
    addFloodTower(16, -20, 4, -10, false);

    // Front Porch Architectural Columns & Awning Overhang
    this.addPBRBox(-2.8, 1.7, 13.0, 0.36, 3.4, 0.36, 'brick', 2.0, 'concrete');
    this.addPBRBox(2.8, 1.7, 13.0, 0.36, 3.4, 0.36, 'brick', 2.0, 'concrete');
    this.addPBRBox(0, 3.48, 11.8, 6.4, 0.28, 3.3, 'roof', 2.5, 'concrete');
  }

  private buildBasementFloor(): void {
    const baseY = -3.8;
    const wallH = 3.8;

    // Basement concrete floor slab
    this.addPBRBox(0, baseY - 0.15, 0, 26.6, 0.3, 20.6, 'concrete', 3.5, 'concrete', { castShadow: false });

    // Exterior Basement walls
    // South wall (solid subterranean concrete)
    this.addPBRBox(0, baseY + wallH * 0.5, 10, 26, wallH, 0.6, 'concrete', 3.2, 'concrete');
    // West & East walls
    this.addPBRBox(-13, baseY + wallH * 0.5, 0, 0.6, wallH, 20, 'concrete', 3.2, 'concrete');
    this.addPBRBox(13, baseY + wallH * 0.5, 0, 0.6, wallH, 20, 'concrete', 3.2, 'concrete');
    // North wall with HUGE breachable Armored Garage Door opening to the North Ramp! (X: -5.4 to -1.0 -> offset -3.2, width 4.4)
    this.buildWallWithOpenings(
      0,
      baseY,
      -10,
      26,
      wallH,
      0.6,
      'x',
      'concrete',
      [{ offset: -3.2, width: 4.4, bottom: 0, height: 3.1, barricade: true, isGarage: true, portalId: 'p_garage_door' }],
      'bsmt_north'
    );

    // Interior Basement Soft Wall dividing Garage (Zone A, X < 1.0) & Storage/Stairs (X > 1.0)
    // Doorway at Z ∈ [4.2, 6.4] (open), Soft walls on Z ∈ [-9.5, -1.5] and Z ∈ [-1.5, 4.0]
    this.destruction.addSoftWall('sw_bsmt_1', 1.2, baseY, -5.0, 5.6, 3.65, 0.24, 'z', 'p_bsmt_sw1');
    this.destruction.addSoftWall('sw_bsmt_2', 1.2, baseY, 1.4, 5.2, 3.65, 0.24, 'z', 'p_bsmt_sw2');
    // Barricaded interior basement door (Z: 5.5)
    this.destruction.addBarricade('bar_bsmt_int', 1.2, baseY, 5.8, 2.2, 2.7, 'z', false, 'p_bsmt_door');
    // Solid pillars framing basement door
    this.addPBRBox(1.2, baseY + wallH * 0.5, 8.3, 0.35, wallH, 2.8, 'concrete', 2.5, 'concrete');
    this.addPBRBox(1.2, baseY + wallH * 0.5, -8.8, 0.35, wallH, 1.9, 'concrete', 2.5, 'concrete');

    // Destructible Basement Fluorescent Lights
    this.destruction.addDestructibleLight('lt_bsmt_a', -5.5, baseY + 3.55, 1.5, 0xd4e8ff, 9.5, 16, 1.8);
    this.destruction.addDestructibleLight('lt_bsmt_b', -5.5, baseY + 3.55, -5.0, 0xd4e8ff, 8.0, 15, 1.8);
    this.destruction.addDestructibleLight('lt_bsmt_c', 6.0, baseY + 3.55, 2.0, 0xffe0b2, 8.5, 15, 1.4);
    this.destruction.addDestructibleLight('lt_bsmt_d', 6.0, baseY + 3.55, -4.5, 0xffe0b2, 7.5, 14, 1.4);
  }

  private buildGroundFloor(): void {
    const baseY = 0.0;
    const wallH = 3.8;

    // Ground Floor Slab with TWO clean architectural cutouts:
    // 1. East Basement Stairwell cutout: X ∈ [9.1, 12.6], Z ∈ [-6.0, 2.2]
    // 2. Kitchen Floor Hatch cutout (drops to Basement): X ∈ [2.4, 4.6], Z ∈ [-3.6, -1.4]
    // West Wing (Living Room parquet, X ∈ [-13, 0], Z ∈ [-10, 10])
    this.addPBRBox(-6.5, -0.15, 0, 13.0, 0.3, 20.0, 'parquet', 3.0, 'wood', { castShadow: false });
    // East Wing South (Hall & Dining tile, X ∈ [0, 13], Z ∈ [2.2, 10])
    this.addPBRBox(6.5, -0.15, 6.1, 13.0, 0.3, 7.8, 'tile', 2.6, 'concrete', { castShadow: false });
    // East Wing North strip (X ∈ [0, 13], Z ∈ [-10, -6.0])
    this.addPBRBox(6.5, -0.15, -8.0, 13.0, 0.3, 4.0, 'tile', 2.6, 'concrete', { castShadow: false });
    // Kitchen middle band X ∈ [0, 9.1], Z ∈ [-6.0, 2.2] split around Hatch (X[2.4..4.6], Z[-3.6..-1.4])
    this.addPBRBox(1.2, -0.15, -1.9, 2.4, 0.3, 8.2, 'tile', 2.6, 'concrete', { castShadow: false });
    this.addPBRBox(6.85, -0.15, -1.9, 4.5, 0.3, 8.2, 'tile', 2.6, 'concrete', { castShadow: false });
    this.addPBRBox(3.5, -0.15, -4.8, 2.2, 0.3, 2.4, 'tile', 2.6, 'concrete', { castShadow: false });
    this.addPBRBox(3.5, -0.15, 0.4, 2.2, 0.3, 3.6, 'tile', 2.6, 'concrete', { castShadow: false });

    // Destructible Floor Hatch in Kitchen -> Basement!
    this.destruction.addFloorHatch('hatch_kitchen', 3.5, -0.15, -2.5, 2.15, 2.15, 'p_hatch_kitchen');

    // Ground Floor Exterior Brick Walls with REAL Window & Door Cutouts!
    // South Facade (Z = +10): Main Front Door (offset 0, w=2.8) + Living Window (-6.5) + Dining Window (+6.0)
    this.buildWallWithOpenings(
      0,
      baseY,
      10,
      26,
      wallH,
      0.55,
      'x',
      'brick',
      [
        { offset: -6.5, width: 2.6, bottom: 1.0, height: 1.9, glass: true, barricade: true },
        { offset: 0, width: 2.8, bottom: 0, height: 2.75, barricade: true, portalId: 'p_front_door' },
        { offset: 6.0, width: 2.4, bottom: 1.0, height: 1.9, glass: true, barricade: true }
      ],
      'gf_south'
    );

    // North Facade (Z = -10): Back Patio Door (+4.5) + Living Rear Window (-6.5)
    this.buildWallWithOpenings(
      0,
      baseY,
      -10,
      26,
      wallH,
      0.55,
      'x',
      'brick',
      [
        { offset: -6.5, width: 2.6, bottom: 1.0, height: 1.9, glass: true, barricade: true },
        { offset: 4.5, width: 2.6, bottom: 0, height: 2.75, barricade: true, portalId: 'p_north_door' }
      ],
      'gf_north'
    );

    // West Facade (X = -13): Side Entry Door (offset -5.5) + Window (+2.0)
    this.buildWallWithOpenings(
      -13,
      baseY,
      0,
      20,
      wallH,
      0.55,
      'z',
      'brick',
      [
        { offset: -5.5, width: 2.4, bottom: 0, height: 2.7, barricade: true, portalId: 'p_west_door' },
        { offset: 2.5, width: 2.4, bottom: 1.0, height: 1.9, glass: true, barricade: true }
      ],
      'gf_west'
    );

    // East Facade (X = +13): Back Service Door (offset -7.5) + Side Window (+4.5)
    this.buildWallWithOpenings(
      13,
      baseY,
      0,
      20,
      wallH,
      0.55,
      'z',
      'brick',
      [
        { offset: -7.5, width: 2.2, bottom: 0, height: 2.7, barricade: true, portalId: 'p_east_door' },
        { offset: 4.5, width: 2.4, bottom: 1.0, height: 1.9, glass: true, barricade: true }
      ],
      'gf_east'
    );

    // Interior Ground Floor MICRO-DESTRUCTIBLE Soft Walls!
    // Central spine dividing Living (Zone B) and Kitchen/Hall (open archway Z ∈ [-1.2, +1.6])
    this.destruction.addSoftWall('sw_gf_north', 0.2, baseY, -5.6, 6.8, 3.65, 0.22, 'z', 'p_gf_sw_north');
    this.destruction.addSoftWall('sw_gf_south', 0.2, baseY, 5.6, 6.4, 3.65, 0.22, 'z', 'p_gf_sw_south');
    // Horizontal soft wall partitioning North Study from Living Room
    this.destruction.addSoftWall('sw_gf_west_cross', -4.2, baseY, -4.6, 6.2, 3.65, 0.22, 'x', 'p_gf_sw_cross');

    // Ground Floor Destructible Ceiling Lights
    this.destruction.addDestructibleLight('lt_gf_living', -5.0, baseY + 3.55, 1.5, 0xffe2b8, 11.0, 18, 1.4);
    this.destruction.addDestructibleLight('lt_gf_study', -5.5, baseY + 3.55, -7.0, 0xd8ecff, 8.5, 15, 1.2);
    this.destruction.addDestructibleLight('lt_gf_kitchen', 4.8, baseY + 3.55, -4.5, 0xf2f7ff, 10.5, 17, 1.6);
    this.destruction.addDestructibleLight('lt_gf_hall', 5.2, baseY + 3.55, 5.5, 0xffdfb0, 10.0, 17, 1.4);
  }

  private buildFirstFloor(): void {
    const baseY = 3.8;
    const wallH = 3.8;

    // 1st Floor Slab (Y = 3.65) with THREE clean architectural cutouts:
    // 1. West Stairwell cutout: X ∈ [-12.6, -9.1], Z ∈ [-2.6, 5.5]
    // 2. East Upper Stairwell cutout: X ∈ [9.1, 12.6], Z ∈ [1.8, 9.4]
    // 3. Master Bedroom Floor Hatch cutout (drops onto Zone B Living Room!): X ∈ [-4.6, -2.4], Z ∈ [-3.6, -1.4]

    // West stairwell north & south strips (X ∈ [-13, -9.1])
    this.addPBRBox(-11.05, baseY - 0.15, -6.3, 3.9, 0.3, 7.4, 'parquet', 3.0, 'wood', { castShadow: false });
    this.addPBRBox(-11.05, baseY - 0.15, 7.75, 3.9, 0.3, 4.5, 'parquet', 3.0, 'wood', { castShadow: false });

    // Central-West strip (X ∈ [-9.1, 0]) split around Hatch (-4.6..-2.4, -3.6..-1.4)
    this.addPBRBox(-6.85, baseY - 0.15, 0, 4.5, 0.3, 20.0, 'parquet', 3.0, 'wood', { castShadow: false });
    this.addPBRBox(-1.2, baseY - 0.15, 0, 2.4, 0.3, 20.0, 'parquet', 3.0, 'wood', { castShadow: false });
    this.addPBRBox(-3.5, baseY - 0.15, -6.8, 2.2, 0.3, 6.4, 'parquet', 3.0, 'wood', { castShadow: false });
    this.addPBRBox(-3.5, baseY - 0.15, 4.3, 2.2, 0.3, 11.4, 'parquet', 3.0, 'wood', { castShadow: false });

    // Destructible 1F Floor Hatch -> Drops onto Zone B!
    this.destruction.addFloorHatch('hatch_master', -3.5, baseY - 0.15, -2.5, 2.15, 2.15, 'p_hatch_master');

    // East Wing (Ops Room / Zone C, X ∈ [0, 9.1], Z ∈ [-10, 10])
    this.addPBRBox(4.55, baseY - 0.15, 0, 9.1, 0.3, 20.0, 'parquet', 3.0, 'wood', { castShadow: false });
    // Far-East strip North of upper stairs (X ∈ [9.1, 13], Z ∈ [-10, 1.8]) + tiny South edge
    this.addPBRBox(11.05, baseY - 0.15, -4.1, 3.9, 0.3, 11.8, 'parquet', 3.0, 'wood', { castShadow: false });
    this.addPBRBox(11.05, baseY - 0.15, 9.7, 3.9, 0.3, 0.6, 'parquet', 3.0, 'wood', { castShadow: false });

    // 1st Floor Exterior Brick Walls with REAL Window Openings (breachable via Rappel!)
    this.buildWallWithOpenings(
      0,
      baseY,
      10,
      26,
      wallH,
      0.55,
      'x',
      'brick',
      [
        { offset: -5.5, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true },
        { offset: 4.5, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true }
      ],
      'f1_south'
    );
    this.buildWallWithOpenings(
      0,
      baseY,
      -10,
      26,
      wallH,
      0.55,
      'x',
      'brick',
      [
        { offset: -5.5, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true },
        { offset: 4.2, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true }
      ],
      'f1_north'
    );
    this.buildWallWithOpenings(
      -13,
      baseY,
      0,
      20,
      wallH,
      0.55,
      'z',
      'brick',
      [{ offset: -5.5, width: 2.4, bottom: 0.9, height: 2.1, glass: true, barricade: true }],
      'f1_west'
    );
    this.buildWallWithOpenings(
      13,
      baseY,
      0,
      20,
      wallH,
      0.55,
      'z',
      'brick',
      [{ offset: -3.5, width: 2.4, bottom: 0.9, height: 2.1, glass: true, barricade: true }],
      'f1_east'
    );

    // Interior 1st Floor Micro-Destructible Soft Walls around Zone C (Ops Room)!
    this.destruction.addSoftWall('sw_f1_mid_n', 0.0, baseY, -5.6, 6.8, 3.65, 0.22, 'z', 'p_f1_sw_n');
    this.destruction.addSoftWall('sw_f1_mid_s', 0.0, baseY, 5.4, 6.4, 3.65, 0.22, 'z', 'p_f1_sw_s');
    this.destruction.addSoftWall('sw_f1_ops_s', 4.5, baseY, 2.2, 6.6, 3.65, 0.22, 'x', 'p_f1_sw_ops');

    // Stairwell safety railings
    this.addStaticBox(-9.1, baseY + 0.55, 1.5, 0.14, 1.1, 7.6, this.mats.special.darkFurniture, 'wood');
    this.addStaticBox(9.1, baseY + 0.55, 5.5, 0.14, 1.1, 7.2, this.mats.special.darkFurniture, 'wood');

    // 1st Floor Destructible Ceiling Lights
    this.destruction.addDestructibleLight('lt_f1_master', -5.2, baseY + 3.55, 2.5, 0xffe2be, 10.5, 17, 1.4);
    this.destruction.addDestructibleLight('lt_f1_west_n', -5.2, baseY + 3.55, -5.5, 0xd8ecff, 9.0, 16, 1.4);
    this.destruction.addDestructibleLight('lt_f1_ops', 4.5, baseY + 3.55, -3.5, 0xcbe8ff, 12.0, 18, 1.8);
    this.destruction.addDestructibleLight('lt_f1_south', 4.5, baseY + 3.55, 6.0, 0xffe4c4, 9.5, 16, 1.4);
  }

  private buildRoof(): void {
    const roofY = 7.6;
    this.addPBRBox(0, roofY + 0.2, 0, 27.6, 0.4, 21.6, 'roof', 4.0, 'concrete');
    // Architectural parapet walls + tactical HVAC rooftop units
    this.addPBRBox(0, roofY + 0.85, 10.4, 27.2, 0.9, 0.5, 'concrete', 3.0, 'concrete');
    this.addPBRBox(0, roofY + 0.85, -10.4, 27.2, 0.9, 0.5, 'concrete', 3.0, 'concrete');
    this.addPBRBox(-13.4, roofY + 0.85, 0, 0.5, 0.9, 21.2, 'concrete', 3.0, 'concrete');
    this.addPBRBox(13.4, roofY + 0.85, 0, 0.5, 0.9, 21.2, 'concrete', 3.0, 'concrete');
    this.addPBRBox(-4, roofY + 1.1, -2, 3.2, 1.4, 2.6, 'metal', 2.0, 'metal');
    this.addPBRBox(5, roofY + 0.95, 3, 2.2, 1.1, 2.2, 'metal', 2.0, 'metal');
  }

  private buildStaircasesAndRamp(): void {
    const buildStairs = (
      x: number,
      yStart: number,
      zStart: number,
      width: number,
      rise: number,
      zEnd: number,
      steps: number,
      tex: TextureSetKey
    ) => {
      const stepH = rise / steps;
      const stepD = Math.abs(zEnd - zStart) / steps;
      const dir = Math.sign(zEnd - zStart);
      for (let i = 0; i < steps; i++) {
        const sy = yStart + (i + 0.5) * stepH;
        const sz = zStart + (i + 0.5) * stepD * dir;
        this.addPBRBox(x, sy, sz, width, stepH, stepD + 0.04, tex, 2.0, tex === 'wood' ? 'wood' : 'concrete');
      }
    };

    // 1. West Main Stairs (Ground Y=0 -> 1F Y=3.8): X = -10.85, Z = +5.2 -> -2.2
    buildStairs(-10.85, 0.0, 5.2, 3.0, 3.8, -2.2, 16, 'wood');

    // 2. East Lower Stairs (Basement Y=-3.8 -> Ground Y=0): X = +10.85, Z = -5.6 -> +1.8
    buildStairs(10.85, -3.8, -5.6, 3.0, 3.8, 1.8, 16, 'concrete');

    // 3. East Upper Stairs (Ground Y=0 -> 1F Y=3.8): X = +10.85, Z = +9.0 -> +2.2
    buildStairs(10.85, 0.0, 9.0, 3.0, 3.8, 2.2, 16, 'wood');

    // 4. Exterior North Garage Driveway Ramp (Basement Y=-3.8 at Z=-10 -> Ground Y=0.0 at Z=-20.0)
    buildStairs(-3.2, -3.8, -10.2, 5.4, 3.8, -20.0, 22, 'concrete');
  }

  private buildFurnitureAndCover(): void {
    const sofa = this.mats.special.sofaFabric;
    const dark = this.mats.special.darkFurniture;
    const white = this.mats.special.whiteCounter;
    const crate = this.mats.special.tacticalCrate;

    // --- EXTERIOR TACTICAL COVER ---
    // SWAT Armored Van (South Courtyard cover)
    this.addPBRBox(-11.5, 1.15, 19.5, 2.6, 2.3, 5.8, 'metal', 2.5, 'metal', { color: 0x1a2230, metalness: 0.65, roughness: 0.35 });
    // Red/Blue flashing strobe bar on SWAT van roof
    this.addStaticBox(-11.5, 2.42, 17.8, 1.6, 0.16, 0.35, this.mats.special.visorGlowAlpha, 'metal', false, false);
    const vanLight = new THREE.PointLight(0x38bdf8, 5, 12);
    vanLight.position.set(-11.5, 2.8, 17.8);
    this.root.add(vanLight);

    // Concrete Jersey Barriers (South, North, West, East)
    const barriers: [number, number, number, number][] = [
      [3.5, 17.5, 3.4, 0.7],
      [9.5, 20.0, 3.2, 0.7],
      [-5.5, 21.5, 3.4, 0.7],
      [5.0, -18.5, 3.6, 0.7],
      [-11.5, -18.0, 3.4, 0.7],
      [-21.0, 4.0, 0.7, 3.8],
      [-20.5, -6.5, 0.7, 3.6],
      [21.0, 3.5, 0.7, 3.8],
      [20.5, -6.0, 0.7, 3.6]
    ];
    for (const [bx, bz, bw, bd] of barriers) {
      this.addPBRBox(bx, 0.55, bz, bw, 1.1, bd, 'concrete', 2.2, 'concrete');
    }

    // Military Supply Crates outdoors
    this.addStaticBox(13.5, 0.7, 15.5, 2.0, 1.4, 1.6, crate, 'metal');
    this.addStaticBox(-17.5, 0.7, -14.5, 2.0, 1.4, 1.8, crate, 'metal');
    this.addStaticBox(15.5, 0.7, -15.5, 2.2, 1.4, 1.6, crate, 'metal');

    // --- BASEMENT / GARAGE (ZONE A) ---
    // Armored SUV / Workbench & Tactical Crates
    this.addPBRBox(-9.5, -3.8 + 0.9, -4.5, 2.4, 1.8, 4.8, 'metal', 2.5, 'metal', { color: 0x262c36, metalness: 0.65 });
    this.addStaticBox(-8.5, -3.8 + 0.55, 5.5, 3.6, 1.1, 1.2, dark, 'wood'); // Workbench
    this.addStaticBox(-2.2, -3.8 + 0.6, 6.2, 1.8, 1.2, 1.8, crate, 'metal');
    this.addStaticBox(5.5, -3.8 + 0.65, -1.0, 2.2, 1.3, 1.5, crate, 'metal');
    // Structural Concrete Pillars in Basement
    this.addPBRBox(-5.5, -1.9, -1.0, 0.65, 3.8, 0.65, 'concrete', 2.0, 'concrete');

    // --- GROUND FLOOR / LIVING & KITCHEN (ZONE B) ---
    // Living room L-shaped tactical sofa + coffee table + TV console
    this.addStaticBox(-7.2, 0.48, 2.5, 1.1, 0.96, 3.6, sofa, 'wood');
    this.addStaticBox(-4.8, 0.32, 2.5, 1.5, 0.64, 1.2, dark, 'wood');
    this.addStaticBox(-5.5, 0.55, -7.8, 3.2, 1.1, 0.9, dark, 'wood');
    // Kitchen Marble Island + Counters
    this.addStaticBox(4.8, 0.54, -6.2, 3.4, 1.08, 1.4, white, 'concrete');
    this.addStaticBox(7.2, 0.54, 4.8, 2.8, 1.08, 1.3, dark, 'wood'); // Dining table

    // --- FIRST FLOOR / MASTER & OPS ROOM (ZONE C) ---
    // Master Bed & Wardrobe
    this.addStaticBox(-6.4, 3.8 + 0.42, 5.5, 2.6, 0.84, 3.0, sofa, 'wood');
    this.addStaticBox(-6.5, 3.8 + 0.55, -6.8, 2.8, 1.1, 1.0, dark, 'wood');
    // Ops Room Tactical Briefing Desk + Server Racks + Glowing Tactical Screens (Zone C)
    this.addStaticBox(4.2, 3.8 + 0.52, -6.4, 3.4, 1.04, 1.4, dark, 'wood');
    this.addStaticBox(4.2, 3.8 + 1.38, -6.7, 2.2, 0.62, 0.08, this.mats.special.screenGlow, 'metal', false, false);
    this.addPBRBox(8.2, 3.8 + 1.05, -7.8, 1.2, 2.1, 1.0, 'metal', 2.0, 'metal', { color: 0x161c24 });
    this.addStaticBox(6.2, 3.8 + 0.55, 6.2, 2.2, 1.1, 1.1, crate, 'metal');

    // Architectural Ceiling Beams on Ground & 1st Floor (adds depth & shadows!)
    for (const zBeam of [-6.0, 0.0, 6.0]) {
      this.addStaticBox(-6.0, 3.38, zBeam, 12.2, 0.24, 0.28, dark, 'wood', false, false);
      this.addStaticBox(4.5, 3.38, zBeam, 8.8, 0.24, 0.28, dark, 'wood', false, false);
      this.addStaticBox(-6.0, 7.18, zBeam, 12.2, 0.24, 0.28, dark, 'wood', false, false);
      this.addStaticBox(4.5, 7.18, zBeam, 8.8, 0.24, 0.28, dark, 'wood', false, false);
    }
  }

  private buildDominationZones(): void {
    const specs: { id: 'A' | 'B' | 'C'; name: string; floorLabel: string; pos: THREE.Vector3; radius: number }[] = [
      { id: 'A', name: 'GARAGE', floorLabel: 'SOUS-SOL', pos: new THREE.Vector3(-4.2, -3.76, 1.8), radius: 3.6 },
      { id: 'B', name: 'SALON ATRIUM', floorLabel: 'RDC', pos: new THREE.Vector3(-3.4, 0.04, 0.4), radius: 3.8 },
      { id: 'C', name: 'BUREAU OPS', floorLabel: '1ER ÉTAGE', pos: new THREE.Vector3(4.2, 3.84, -3.2), radius: 3.6 }
    ];

    for (const s of specs) {
      // Glowing holographic floor ring
      const ringGeo = new THREE.RingGeometry(s.radius - 0.16, s.radius, 48);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.copy(s.pos);
      this.root.add(ringMesh);

      // Subtle vertical holographic capture column
      const colGeo = new THREE.CylinderGeometry(s.radius, s.radius, 2.3, 32, 1, true);
      const colMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.08,
        depthWrite: false
      });
      const beaconMesh = new THREE.Mesh(colGeo, colMat);
      beaconMesh.position.set(s.pos.x, s.pos.y + 1.15, s.pos.z);
      this.root.add(beaconMesh);

      const light = new THREE.PointLight(0xe2e8f0, 3.2, 9);
      light.position.set(s.pos.x, s.pos.y + 1.2, s.pos.z);
      this.root.add(light);

      this.domZones.push({
        id: s.id,
        name: s.name,
        floorLabel: s.floorLabel,
        position: s.pos.clone(),
        radius: s.radius,
        owner: 'neutral',
        capturingTeam: null,
        progress: 0,
        contested: false,
        ringMesh,
        beaconMesh,
        light
      });
    }
  }

  private buildRappelAnchors(): void {
    const anchors: RappelAnchor[] = [
      {
        id: 'rappel_south_master',
        label: 'FENÊTRE CHAMBRE (1ER ÉTAGE)',
        bottomPos: new THREE.Vector3(-5.5, 0.0, 10.95),
        topPos: new THREE.Vector3(-5.5, 4.95, 10.95),
        wallNormal: new THREE.Vector3(0, 0, 1),
        entryPos: new THREE.Vector3(-5.5, 3.9, 8.6)
      },
      {
        id: 'rappel_south_ops',
        label: 'FENÊTRE BUREAU SUD (1ER ÉTAGE)',
        bottomPos: new THREE.Vector3(4.5, 0.0, 10.95),
        topPos: new THREE.Vector3(4.5, 4.95, 10.95),
        wallNormal: new THREE.Vector3(0, 0, 1),
        entryPos: new THREE.Vector3(4.5, 3.9, 8.6)
      },
      {
        id: 'rappel_north_ops',
        label: 'FENÊTRE ZONE C OPS (1ER ÉTAGE)',
        bottomPos: new THREE.Vector3(4.2, 0.0, -10.95),
        topPos: new THREE.Vector3(4.2, 4.95, -10.95),
        wallNormal: new THREE.Vector3(0, 0, -1),
        entryPos: new THREE.Vector3(4.2, 3.9, -8.6)
      },
      {
        id: 'rappel_west_master',
        label: 'FENÊTRE OUEST (1ER ÉTAGE)',
        bottomPos: new THREE.Vector3(-13.95, 0.0, -5.5),
        topPos: new THREE.Vector3(-13.95, 4.95, -5.5),
        wallNormal: new THREE.Vector3(-1, 0, 0),
        entryPos: new THREE.Vector3(-11.4, 3.9, -5.5)
      }
    ];

    // Visual yellow tactical rappel rope hooks mounted on facade
    for (const a of anchors) {
      const rope = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.02, 5.2, 6),
        this.mats.special.barricadeTape
      );
      rope.position.set(
        a.bottomPos.x - a.wallNormal.x * 0.55,
        2.6,
        a.bottomPos.z - a.wallNormal.z * 0.55
      );
      this.root.add(rope);
    }

    this.rappelAnchors = anchors;
  }

  private buildSpawns(): void {
    // Task Force Alpha spawns South Courtyard (behind SWAT van & barriers)
    this.spawns.alpha = [
      new THREE.Vector3(-3.0, 0.1, 24.5),
      new THREE.Vector3(3.5, 0.1, 24.5),
      new THREE.Vector3(-9.0, 0.1, 25.0),
      new THREE.Vector3(10.0, 0.1, 23.5),
      new THREE.Vector3(0.0, 0.1, 27.0)
    ];

    // OPFOR Bravo spawns North Courtyard / Alley (behind North barriers & Garage approach)
    this.spawns.bravo = [
      new THREE.Vector3(5.0, 0.1, -24.5),
      new THREE.Vector3(-8.5, 0.1, -24.5),
      new THREE.Vector3(12.5, 0.1, -23.0),
      new THREE.Vector3(-14.5, 0.1, -22.5),
      new THREE.Vector3(1.5, 0.1, -27.0)
    ];
  }

  private buildNavigationGraph(): void {
    const n = this.nav;

    // Exterior ring
    n.addNode('ext_s', 0, 0, 15.5, 'ext');
    n.addNode('ext_sw', -16.5, 0, 14.0, 'ext');
    n.addNode('ext_se', 16.5, 0, 14.0, 'ext');
    n.addNode('ext_w_s', -17.5, 0, 2.0, 'ext');
    n.addNode('ext_w_n', -17.0, 0, -6.0, 'ext');
    n.addNode('ext_e_s', 17.5, 0, 4.0, 'ext');
    n.addNode('ext_e_n', 17.0, 0, -7.5, 'ext');
    n.addNode('ext_nw', -12.0, 0, -16.0, 'ext');
    n.addNode('ext_n_ramp_top', -3.2, 0, -21.0, 'ext');
    n.addNode('ext_ne', 5.0, 0, -15.5, 'ext');

    n.connect('ext_s', 'ext_sw');
    n.connect('ext_s', 'ext_se');
    n.connect('ext_sw', 'ext_w_s');
    n.connect('ext_w_s', 'ext_w_n');
    n.connect('ext_w_n', 'ext_nw');
    n.connect('ext_nw', 'ext_n_ramp_top');
    n.connect('ext_n_ramp_top', 'ext_ne');
    n.connect('ext_ne', 'ext_e_n');
    n.connect('ext_e_n', 'ext_e_s');
    n.connect('ext_e_s', 'ext_se');

    // Ground Floor interior (Y=0)
    n.addNode('gf_entry', 0.0, 0, 7.6, 'ground');
    n.addNode('gf_living', -3.4, 0, 0.4, 'ground', 'B');
    n.addNode('gf_west_door', -10.5, 0, -5.5, 'ground');
    n.addNode('gf_study', -5.0, 0, -7.0, 'ground');
    n.addNode('gf_arch', 0.2, 0, 0.2, 'ground');
    n.addNode('gf_kitchen', 4.5, 0, -4.5, 'ground');
    n.addNode('gf_hall', 4.8, 0, 5.2, 'ground');
    n.addNode('gf_east_door', 10.5, 0, -7.5, 'ground');
    n.addNode('gf_w_stair_bot', -10.85, 0, 6.2, 'ground');
    n.addNode('gf_e_stair_mid', 10.85, 0, 2.8, 'ground');
    n.addNode('gf_e_stair_up_bot', 10.85, 0, 9.2, 'ground');

    // Exterior <-> Ground Floor entries (open or barricade-portal — AI can also breach doors!)
    n.connect('ext_s', 'gf_entry'); // Main entrance (AI can shoot through/push front door)
    n.connect('ext_w_n', 'gf_west_door');
    n.connect('ext_ne', 'gf_kitchen');
    n.connect('ext_e_n', 'gf_east_door');

    // Ground Floor connections
    n.connect('gf_entry', 'gf_hall');
    n.connect('gf_entry', 'gf_living');
    n.connect('gf_living', 'gf_arch');
    n.connect('gf_living', 'gf_w_stair_bot');
    n.connect('gf_arch', 'gf_kitchen');
    n.connect('gf_arch', 'gf_hall');
    n.connect('gf_kitchen', 'gf_east_door');
    n.connect('gf_kitchen', 'gf_study', 'p_gf_sw_north'); // Dynamic breach route!
    n.connect('gf_living', 'gf_study', 'p_gf_sw_cross'); // Dynamic breach route!
    n.connect('gf_west_door', 'gf_study');
    n.connect('gf_west_door', 'gf_living');
    n.connect('gf_hall', 'gf_e_stair_mid');
    n.connect('gf_hall', 'gf_e_stair_up_bot');

    // Basement (Y = -3.8)
    n.addNode('bsmt_ramp_bot', -3.2, -3.8, -8.2, 'basement');
    n.addNode('bsmt_garage', -4.2, -3.8, 1.8, 'basement', 'A');
    n.addNode('bsmt_storage', 5.2, -3.8, 3.0, 'basement');
    n.addNode('bsmt_stair_bot', 10.85, -3.8, -6.5, 'basement');

    n.connect('ext_n_ramp_top', 'bsmt_ramp_bot');
    n.connect('bsmt_ramp_bot', 'bsmt_garage');
    n.connect('bsmt_garage', 'bsmt_storage'); // via interior door or breached soft walls
    n.connect('bsmt_storage', 'bsmt_stair_bot');
    n.connect('bsmt_stair_bot', 'gf_e_stair_mid'); // East lower staircase!

    // First Floor (Y = +3.8)
    n.addNode('f1_w_stair_top', -10.85, 3.8, -3.6, 'first');
    n.addNode('f1_master', -5.0, 3.8, 1.8, 'first');
    n.addNode('f1_arch', 0.0, 3.8, 0.0, 'first');
    n.addNode('f1_ops', 4.2, 3.8, -3.2, 'first', 'C');
    n.addNode('f1_south_hall', 4.8, 3.8, 5.8, 'first');
    n.addNode('f1_e_stair_top', 10.85, 3.8, 0.8, 'first');

    n.connect('gf_w_stair_bot', 'f1_w_stair_top'); // West Main Stairs!
    n.connect('gf_e_stair_up_bot', 'f1_e_stair_top'); // East Upper Stairs!
    n.connect('f1_w_stair_top', 'f1_master');
    n.connect('f1_master', 'f1_arch');
    n.connect('f1_arch', 'f1_ops');
    n.connect('f1_ops', 'f1_e_stair_top');
    n.connect('f1_e_stair_top', 'f1_south_hall');
    n.connect('f1_south_hall', 'f1_arch');
    n.connect('f1_ops', 'f1_south_hall', 'p_f1_sw_ops'); // Dynamic breach route!

    // Vertical hatch drop one-way portals (unlocked when hatch broken!)
    n.connect('f1_master', 'gf_living', 'p_hatch_master', true);
    n.connect('gf_kitchen', 'bsmt_storage', 'p_hatch_kitchen', true);
  }
}
