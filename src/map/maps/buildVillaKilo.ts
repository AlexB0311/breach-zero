import * as THREE from 'three';
import { MapContext } from '../MapProps';
import { NavGraph } from '../NavGraph';
import { RappelAnchor, Team } from '../../types';

export interface MapBuildOutput {
  rappelAnchors: RappelAnchor[];
  spawns: Record<Team, THREE.Vector3[]>;
  bombDefenseSpawns: THREE.Vector3[];
  flybyRadius: number;
  flybyHeight: number;
}

export function buildVillaKilo(ctx: MapContext, nav: NavGraph): MapBuildOutput {
  ctx.radarRects = [{ x: -13, z: -10, w: 26, d: 20 }];

  // --- 1. EXTERIOR COURTYARD & PERIMETER ---
  ctx.addPBRBox(0, -0.2, 22.5, 74, 0.4, 25, 'asphalt', 4.8, 'asphalt', { roughness: 0.48, castShadow: false });
  ctx.addPBRBox(-25, -0.2, 0, 24, 0.4, 20, 'asphalt', 4.8, 'asphalt', { roughness: 0.48, castShadow: false });
  ctx.addPBRBox(25, -0.2, 0, 24, 0.4, 20, 'asphalt', 4.8, 'asphalt', { roughness: 0.48, castShadow: false });
  ctx.addPBRBox(-21.5, -0.2, -15.1, 31, 0.4, 10.2, 'asphalt', 4.8, 'asphalt', { roughness: 0.48, castShadow: false });
  ctx.addPBRBox(18.3, -0.2, -15.1, 37.4, 0.4, 10.2, 'asphalt', 4.8, 'asphalt', { roughness: 0.48, castShadow: false });
  ctx.addPBRBox(0, -0.2, -27.6, 74, 0.4, 14.8, 'asphalt', 4.8, 'asphalt', { roughness: 0.48, castShadow: false });

  // Garage ramp trench walls
  ctx.addPBRBox(-6.2, -1.9, -15.1, 0.4, 3.8, 10.4, 'concrete', 3.0, 'concrete');
  ctx.addPBRBox(-0.2, -1.9, -15.1, 0.4, 3.8, 10.4, 'concrete', 3.0, 'concrete');

  // Perimeter stone/concrete walls + top coping trim
  ctx.addPBRBox(0, 2.2, 34, 70, 4.4, 0.8, 'stone_tile', 4.0, 'concrete');
  ctx.addPBRBox(0, 2.2, -34, 70, 4.4, 0.8, 'stone_tile', 4.0, 'concrete');
  ctx.addPBRBox(-34, 2.2, 0, 0.8, 4.4, 68, 'stone_tile', 4.0, 'concrete');
  ctx.addPBRBox(34, 2.2, 0, 0.8, 4.4, 68, 'stone_tile', 4.0, 'concrete');

  // Front Porch with Columns & Overhang
  ctx.addPBRBox(0, -0.04, 11.8, 6.4, 0.24, 3.4, 'stone_tile', 2.4, 'concrete');
  ctx.addPBRBox(-2.8, 1.7, 13.1, 0.38, 3.4, 0.38, 'brick', 2.0, 'concrete');
  ctx.addPBRBox(2.8, 1.7, 13.1, 0.38, 3.4, 0.38, 'brick', 2.0, 'concrete');
  ctx.addPBRBox(0, 3.48, 11.8, 6.6, 0.28, 3.5, 'roof', 2.5, 'concrete');

  // Volumetric Floodlight Towers
  ctx.addFloodlightTower(-16, 18, -4, 10, 7.2, true, false);
  ctx.addFloodlightTower(16, 18, 4, 10, 7.2, false, false);
  ctx.addFloodlightTower(-14, -22, -3, -10, 7.2, true, true);
  ctx.addFloodlightTower(16, -20, 4, -10, 7.2, false, false);

  // --- 2. BASEMENT / GARAGE (Y = -3.8) ---
  const bY = -3.8;
  ctx.addPBRBox(0, bY - 0.15, 0, 26.6, 0.3, 20.6, 'concrete', 3.5, 'concrete', { castShadow: false });
  ctx.addPBRBox(0, bY + 1.9, 10, 26, 3.8, 0.6, 'concrete', 3.2, 'concrete');
  ctx.addPBRBox(-13, bY + 1.9, 0, 0.6, 3.8, 20, 'concrete', 3.2, 'concrete');
  ctx.addPBRBox(13, bY + 1.9, 0, 0.6, 3.8, 20, 'concrete', 3.2, 'concrete');
  ctx.buildWallWithOpenings(
    0,
    bY,
    -10,
    26,
    3.8,
    0.6,
    'x',
    'concrete',
    [{ offset: -3.2, width: 4.4, bottom: 0, height: 3.1, barricade: true, isGarage: true, portalId: 'p_garage_door' }],
    'bsmt_north'
  );

  ctx.destruction.addSoftWall('sw_bsmt_1', 1.2, bY, -5.0, 5.6, 3.65, 0.24, 'z', 'p_bsmt_sw1');
  ctx.destruction.addSoftWall('sw_bsmt_2', 1.2, bY, 1.4, 5.2, 3.65, 0.24, 'z', 'p_bsmt_sw2');
  ctx.destruction.addBarricade('bar_bsmt_int', 1.2, bY, 5.8, 2.2, 2.7, 'z', false, 'p_bsmt_door');
  ctx.addPBRBox(1.2, bY + 1.9, 8.3, 0.35, 3.8, 2.8, 'concrete', 2.5, 'concrete');
  ctx.addPBRBox(1.2, bY + 1.9, -8.8, 0.35, 3.8, 1.9, 'concrete', 2.5, 'concrete');

  ctx.destruction.addDestructibleLight('lt_bsmt_a', -5.5, bY + 3.55, 1.5, 0xcce4ff, 9.5, 15, 1.8);
  ctx.destruction.addDestructibleLight('lt_bsmt_b', -5.5, bY + 3.55, -5.0, 0xcce4ff, 8.0, 14, 1.8);
  ctx.destruction.addDestructibleLight('lt_bsmt_c', 6.0, bY + 3.55, 2.0, 0xffe0b2, 8.5, 14, 1.4);
  ctx.destruction.addDestructibleLight('lt_bsmt_d', 6.0, bY + 3.55, -4.5, 0xffe0b2, 7.5, 14, 1.4);

  // --- 3. GROUND FLOOR (Y = 0.0) ---
  ctx.addPBRBox(-6.5, -0.15, 0, 13.0, 0.3, 20.0, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(6.5, -0.15, 6.1, 13.0, 0.3, 7.8, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(6.5, -0.15, -8.0, 13.0, 0.3, 4.0, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(1.2, -0.15, -1.9, 2.4, 0.3, 8.2, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(6.85, -0.15, -1.9, 4.5, 0.3, 8.2, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(3.5, -0.15, -4.8, 2.2, 0.3, 2.4, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(3.5, -0.15, 0.4, 2.2, 0.3, 3.6, 'tile', 2.6, 'concrete', { castShadow: false });

  // Living room cozy Persian/modern carpet rug
  ctx.addPBRBox(-5.2, 0.015, 1.5, 5.4, 0.02, 5.2, 'carpet', 2.5, 'wood', { color: 0x4b3f39, withCollider: false, castShadow: false });

  ctx.destruction.addFloorHatch('hatch_kitchen', 3.5, -0.15, -2.5, 2.15, 2.15, 'p_hatch_kitchen');

  ctx.buildWallWithOpenings(0, 0, 10, 26, 3.8, 0.55, 'x', 'brick', [
    { offset: -6.5, width: 2.6, bottom: 1.0, height: 1.9, glass: true, barricade: true },
    { offset: 0, width: 2.8, bottom: 0, height: 2.75, barricade: true, portalId: 'p_front_door' },
    { offset: 6.0, width: 2.4, bottom: 1.0, height: 1.9, glass: true, barricade: true }
  ], 'gf_south');
  ctx.buildWallWithOpenings(0, 0, -10, 26, 3.8, 0.55, 'x', 'brick', [
    { offset: -6.5, width: 2.6, bottom: 1.0, height: 1.9, glass: true, barricade: true },
    { offset: 4.5, width: 2.6, bottom: 0, height: 2.75, barricade: true, portalId: 'p_north_door' }
  ], 'gf_north');
  ctx.buildWallWithOpenings(-13, 0, 0, 20, 3.8, 0.55, 'z', 'brick', [
    { offset: -5.5, width: 2.4, bottom: 0, height: 2.7, barricade: true, portalId: 'p_west_door' },
    { offset: 2.5, width: 2.4, bottom: 1.0, height: 1.9, glass: true, barricade: true }
  ], 'gf_west');
  ctx.buildWallWithOpenings(13, 0, 0, 20, 3.8, 0.55, 'z', 'brick', [
    { offset: -7.5, width: 2.2, bottom: 0, height: 2.7, barricade: true, portalId: 'p_east_door' },
    { offset: 4.5, width: 2.4, bottom: 1.0, height: 1.9, glass: true, barricade: true }
  ], 'gf_east');

  ctx.destruction.addSoftWall('sw_gf_north', 0.2, 0, -5.6, 6.8, 3.65, 0.22, 'z', 'p_gf_sw_north');
  ctx.destruction.addSoftWall('sw_gf_south', 0.2, 0, 5.6, 6.4, 3.65, 0.22, 'z', 'p_gf_sw_south');
  ctx.destruction.addSoftWall('sw_gf_west_cross', -4.2, 0, -4.6, 6.2, 3.65, 0.22, 'x', 'p_gf_sw_cross');

  ctx.destruction.addDestructibleLight('lt_gf_living', -5.0, 3.55, 1.5, 0xffe2b8, 10.0, 17, 1.4);
  ctx.destruction.addDestructibleLight('lt_gf_study', -5.5, 3.55, -7.0, 0xd8ecff, 8.5, 15, 1.2);
  ctx.destruction.addDestructibleLight('lt_gf_kitchen', 4.8, 3.55, -4.5, 0xf2f7ff, 10.0, 16, 1.6);
  ctx.destruction.addDestructibleLight('lt_gf_hall', 5.2, 3.55, 5.5, 0xffdfb0, 9.5, 16, 1.4);

  // --- 4. FIRST FLOOR (Y = 3.8) ---
  const f1 = 3.8;
  ctx.addPBRBox(-11.05, f1 - 0.15, -6.3, 3.9, 0.3, 7.4, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(-11.05, f1 - 0.15, 7.75, 3.9, 0.3, 4.5, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(-6.85, f1 - 0.15, 0, 4.5, 0.3, 20.0, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(-1.2, f1 - 0.15, 0, 2.4, 0.3, 20.0, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(-3.5, f1 - 0.15, -6.8, 2.2, 0.3, 6.4, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(-3.5, f1 - 0.15, 4.3, 2.2, 0.3, 11.4, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(4.55, f1 - 0.15, 0, 9.1, 0.3, 20.0, 'carpet', 3.0, 'wood', { color: 0x3b414c, castShadow: false });
  ctx.addPBRBox(11.05, f1 - 0.15, -4.1, 3.9, 0.3, 11.8, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(11.05, f1 - 0.15, 9.7, 3.9, 0.3, 0.6, 'parquet', 3.0, 'wood', { castShadow: false });

  ctx.destruction.addFloorHatch('hatch_master', -3.5, f1 - 0.15, -2.5, 2.15, 2.15, 'p_hatch_master');

  ctx.buildWallWithOpenings(0, f1, 10, 26, 3.8, 0.55, 'x', 'brick', [
    { offset: -5.5, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true },
    { offset: 4.5, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true }
  ], 'f1_south');
  ctx.buildWallWithOpenings(0, f1, -10, 26, 3.8, 0.55, 'x', 'brick', [
    { offset: -5.5, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true },
    { offset: 4.2, width: 2.6, bottom: 0.9, height: 2.1, glass: true, barricade: true }
  ], 'f1_north');
  ctx.buildWallWithOpenings(-13, f1, 0, 20, 3.8, 0.55, 'z', 'brick', [
    { offset: -5.5, width: 2.4, bottom: 0.9, height: 2.1, glass: true, barricade: true }
  ], 'f1_west');
  ctx.buildWallWithOpenings(13, f1, 0, 20, 3.8, 0.55, 'z', 'brick', [
    { offset: -3.5, width: 2.4, bottom: 0.9, height: 2.1, glass: true, barricade: true }
  ], 'f1_east');

  ctx.destruction.addSoftWall('sw_f1_mid_n', 0.0, f1, -5.6, 6.8, 3.65, 0.22, 'z', 'p_f1_sw_n');
  ctx.destruction.addSoftWall('sw_f1_mid_s', 0.0, f1, 5.4, 6.4, 3.65, 0.22, 'z', 'p_f1_sw_s');
  ctx.destruction.addSoftWall('sw_f1_ops_s', 4.5, f1, 2.2, 6.6, 3.65, 0.22, 'x', 'p_f1_sw_ops');

  ctx.addStaticBox(-9.1, f1 + 0.55, 1.5, 0.14, 1.1, 7.6, ctx.mats.special.darkFurniture, 'wood');
  ctx.addStaticBox(9.1, f1 + 0.55, 5.5, 0.14, 1.1, 7.2, ctx.mats.special.darkFurniture, 'wood');

  ctx.destruction.addDestructibleLight('lt_f1_master', -5.2, f1 + 3.55, 2.5, 0xffe2be, 10.0, 16, 1.4);
  ctx.destruction.addDestructibleLight('lt_f1_west_n', -5.2, f1 + 3.55, -5.5, 0xd8ecff, 8.5, 15, 1.4);
  ctx.destruction.addDestructibleLight('lt_f1_ops', 4.5, f1 + 3.55, -3.5, 0xcbe8ff, 11.0, 17, 1.8);
  ctx.destruction.addDestructibleLight('lt_f1_south', 4.5, f1 + 3.55, 6.0, 0xffe4c4, 9.0, 15, 1.4);

  // --- 5. ROOF & ARCHITECTURAL BEAMS ---
  ctx.addPBRBox(0, 7.8, 0, 27.6, 0.4, 21.6, 'roof', 4.0, 'concrete');
  ctx.addPBRBox(0, 8.45, 10.4, 27.2, 0.9, 0.5, 'concrete', 3.0, 'concrete');
  ctx.addPBRBox(0, 8.45, -10.4, 27.2, 0.9, 0.5, 'concrete', 3.0, 'concrete');
  ctx.addPBRBox(-13.4, 8.45, 0, 0.5, 0.9, 21.2, 'concrete', 3.0, 'concrete');
  ctx.addPBRBox(13.4, 8.45, 0, 0.5, 0.9, 21.2, 'concrete', 3.0, 'concrete');
  ctx.addPBRBox(-4, 8.7, -2, 3.2, 1.4, 2.6, 'metal', 2.0, 'metal');
  ctx.addPBRBox(5, 8.55, 3, 2.2, 1.1, 2.2, 'metal', 2.0, 'metal');

  for (const zBeam of [-6.0, 0.0, 6.0]) {
    ctx.addStaticBox(-6.0, 3.38, zBeam, 12.2, 0.24, 0.28, ctx.mats.special.darkFurniture, 'wood', false, false);
    ctx.addStaticBox(4.5, 3.38, zBeam, 8.8, 0.24, 0.28, ctx.mats.special.darkFurniture, 'wood', false, false);
    ctx.addStaticBox(-6.0, 7.18, zBeam, 12.2, 0.24, 0.28, ctx.mats.special.darkFurniture, 'wood', false, false);
    ctx.addStaticBox(4.5, 7.18, zBeam, 8.8, 0.24, 0.28, ctx.mats.special.darkFurniture, 'wood', false, false);
  }

  // --- 6. STAIRCASES & GARAGE RAMP ---
  ctx.addStaircase(-10.85, 0.0, 5.2, 3.0, 3.8, -2.2, 16, 'wood');
  ctx.addStaircase(10.85, -3.8, -5.6, 3.0, 3.8, 1.8, 16, 'concrete');
  ctx.addStaircase(10.85, 0.0, 9.0, 3.0, 3.8, 2.2, 16, 'wood');
  ctx.addStaircase(-3.2, -3.8, -10.2, 5.4, 3.8, -20.0, 22, 'concrete');

  // --- 7. DETAILED PROPS & COVER ---
  ctx.addArmoredVan(-11.5, 0, 19.5, 0.15);
  ctx.addArmoredVan(11.5, 0, -21.0, Math.PI - 0.12);

  const barriers: [number, number, number, number][] = [
    [3.5, 17.5, 3.4, 0.7],
    [9.5, 20.0, 3.2, 0.7],
    [-5.5, 21.5, 3.4, 0.7],
    [4.5, -18.5, 3.6, 0.7],
    [-11.5, -18.0, 3.4, 0.7],
    [-21.0, 4.0, 0.7, 3.8],
    [-20.5, -6.5, 0.7, 3.6],
    [21.0, 3.5, 0.7, 3.8],
    [20.5, -6.0, 0.7, 3.6]
  ];
  for (const [bx, bz, bw, bd] of barriers) {
    ctx.addPBRBox(bx, 0.55, bz, bw, 1.1, bd, 'concrete', 2.2, 'concrete');
  }

  ctx.addStaticBox(13.5, 0.7, 15.5, 2.0, 1.4, 1.6, ctx.mats.special.tacticalCrate, 'metal');
  ctx.addStaticBox(-17.5, 0.7, -14.5, 2.0, 1.4, 1.8, ctx.mats.special.tacticalCrate, 'metal');

  // Basement props
  ctx.addArmoredVan(-9.2, bY, -4.2, 0);
  ctx.addStaticBox(-8.5, bY + 0.55, 5.5, 3.6, 1.1, 1.2, ctx.mats.special.darkFurniture, 'wood');
  ctx.addStaticBox(-2.2, bY + 0.6, 6.2, 1.8, 1.2, 1.8, ctx.mats.special.tacticalCrate, 'metal');
  ctx.addStaticBox(5.5, bY + 0.65, -1.0, 2.2, 1.3, 1.5, ctx.mats.special.tacticalCrate, 'metal');
  ctx.addPBRBox(-5.5, -1.9, -1.0, 0.65, 3.8, 0.65, 'concrete', 2.0, 'concrete');

  // Living Room & Kitchen props
  ctx.addSofa(-7.2, 0, 2.2, 0);
  ctx.addStaticBox(-4.8, 0.32, 2.2, 1.4, 0.6, 1.1, ctx.mats.special.darkFurniture, 'wood');
  ctx.addStaticBox(-5.5, 0.55, -7.8, 3.2, 1.1, 0.9, ctx.mats.special.darkFurniture, 'wood');
  ctx.addStaticBox(-5.5, 1.6, -8.1, 2.0, 1.1, 0.1, ctx.mats.special.screenGlow, 'metal', false, false);
  ctx.addStaticBox(4.8, 0.54, -6.2, 3.4, 1.08, 1.4, ctx.mats.special.whiteCounter, 'concrete');
  ctx.addStaticBox(7.2, 0.54, 4.8, 2.8, 1.08, 1.3, ctx.mats.special.darkFurniture, 'wood');

  // 1st Floor Master & Ops Room props
  ctx.addSofa(-6.6, f1, 5.4, Math.PI * 0.5);
  ctx.addStaticBox(-6.5, f1 + 0.55, -6.8, 2.8, 1.1, 1.0, ctx.mats.special.darkFurniture, 'wood');
  ctx.addTacticalDeskWithMonitors(4.2, f1, -6.4, 0);
  ctx.addPBRBox(8.2, f1 + 1.05, -7.8, 1.2, 2.1, 1.0, 'metal', 2.0, 'metal', { color: 0x161c24 });
  ctx.addStaticBox(6.2, f1 + 0.55, 6.2, 2.2, 1.1, 1.1, ctx.mats.special.tacticalCrate, 'metal');

  // Surrounding Pines + Distant Skyline + Vertical Rain Streaks!
  ctx.addSurroundingBackdrop('suburbs');
  ctx.addRainStreaks(950, 68, 68, { minX: -13.6, maxX: 13.6, minZ: -10.6, maxZ: 10.6 });

  // --- 8. OBJECTIVES: DOMINATION / BOMB R6 / CTF ---
  ctx.registerDominationZone('A', 'GARAGE', 'SOUS-SOL', new THREE.Vector3(-4.2, -3.76, 1.8), 3.6);
  ctx.registerDominationZone('B', 'SALON ATRIUM', 'RDC', new THREE.Vector3(-3.4, 0.04, 0.4), 3.8);
  ctx.registerDominationZone('C', 'BUREAU OPS', '1ER ÉTAGE', new THREE.Vector3(4.2, 3.84, -3.2), 3.6);

  ctx.registerBombSite('A', 'GARAGE SOUS-SOL', 'SOUS-SOL', new THREE.Vector3(-4.2, -3.8, 2.2), 3.8);
  ctx.registerBombSite('B', 'BUREAU OPS', '1ER ÉTAGE', new THREE.Vector3(4.2, 3.8, -3.0), 3.8);

  ctx.registerCtfFlag('alpha', 'DRAPEAU ALPHA (COUR SUD)', new THREE.Vector3(0.0, 0.0, 21.5));
  ctx.registerCtfFlag('bravo', 'DRAPEAU BRAVO (COUR NORD)', new THREE.Vector3(3.5, 0.0, -21.5));

  ctx.registerHardpointSpot('hp_1', 'SALON ATRIUM', 'RDC', new THREE.Vector3(-3.4, 0.04, 0.4), 4.0);
  ctx.registerHardpointSpot('hp_2', 'BUREAU OPS', '1ER ÉTAGE', new THREE.Vector3(4.2, 3.84, -3.2), 3.8);
  ctx.registerHardpointSpot('hp_3', 'GARAGE SOUS-SOL', 'SOUS-SOL', new THREE.Vector3(-4.2, -3.76, 1.8), 4.0);
  ctx.registerHardpointSpot('hp_4', 'CUISINE NORD', 'RDC', new THREE.Vector3(4.8, 0.04, -4.8), 3.6);

  // --- 9. RAPPEL ANCHORS ---
  const rappelAnchors: RappelAnchor[] = [
    {
      id: 'rappel_s_m',
      label: 'FENÊTRE CHAMBRE (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(-5.5, 0.0, 10.95),
      topPos: new THREE.Vector3(-5.5, 4.95, 10.95),
      wallNormal: new THREE.Vector3(0, 0, 1),
      entryPos: new THREE.Vector3(-5.5, 3.9, 8.6)
    },
    {
      id: 'rappel_s_o',
      label: 'FENÊTRE BUREAU SUD (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(4.5, 0.0, 10.95),
      topPos: new THREE.Vector3(4.5, 4.95, 10.95),
      wallNormal: new THREE.Vector3(0, 0, 1),
      entryPos: new THREE.Vector3(4.5, 3.9, 8.6)
    },
    {
      id: 'rappel_n_o',
      label: 'FENÊTRE ZONE C OPS (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(4.2, 0.0, -10.95),
      topPos: new THREE.Vector3(4.2, 4.95, -10.95),
      wallNormal: new THREE.Vector3(0, 0, -1),
      entryPos: new THREE.Vector3(4.2, 3.9, -8.6)
    },
    {
      id: 'rappel_w_m',
      label: 'FENÊTRE OUEST (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(-13.95, 0.0, -5.5),
      topPos: new THREE.Vector3(-13.95, 4.95, -5.5),
      wallNormal: new THREE.Vector3(-1, 0, 0),
      entryPos: new THREE.Vector3(-11.4, 3.9, -5.5)
    }
  ];

  for (const a of rappelAnchors) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.2, 6), ctx.mats.special.barricadeTape);
    rope.position.set(a.bottomPos.x - a.wallNormal.x * 0.55, 2.6, a.bottomPos.z - a.wallNormal.z * 0.55);
    ctx.root.add(rope);
  }

  // --- 10. NAVGRAPH ---
  nav.addNode('ext_s', 0, 0, 15.5, 'ext');
  nav.addNode('ext_sw', -16.5, 0, 14.0, 'ext');
  nav.addNode('ext_se', 16.5, 0, 14.0, 'ext');
  nav.addNode('ext_w_s', -17.5, 0, 2.0, 'ext');
  nav.addNode('ext_w_n', -17.0, 0, -6.0, 'ext');
  nav.addNode('ext_e_s', 17.5, 0, 4.0, 'ext');
  nav.addNode('ext_e_n', 17.0, 0, -7.5, 'ext');
  nav.addNode('ext_nw', -12.0, 0, -16.0, 'ext');
  nav.addNode('ext_n_ramp', -3.2, 0, -21.0, 'ext');
  nav.addNode('ext_ne', 5.0, 0, -15.5, 'ext');

  nav.connect('ext_s', 'ext_sw');
  nav.connect('ext_s', 'ext_se');
  nav.connect('ext_sw', 'ext_w_s');
  nav.connect('ext_w_s', 'ext_w_n');
  nav.connect('ext_w_n', 'ext_nw');
  nav.connect('ext_nw', 'ext_n_ramp');
  nav.connect('ext_n_ramp', 'ext_ne');
  nav.connect('ext_ne', 'ext_e_n');
  nav.connect('ext_e_n', 'ext_e_s');
  nav.connect('ext_e_s', 'ext_se');

  nav.addNode('gf_entry', 0.0, 0, 7.6, 'ground');
  nav.addNode('gf_living', -3.4, 0, 0.4, 'ground', 'B');
  nav.addNode('gf_w_door', -10.5, 0, -5.5, 'ground');
  nav.addNode('gf_study', -5.0, 0, -7.0, 'ground');
  nav.addNode('gf_arch', 0.2, 0, 0.2, 'ground');
  nav.addNode('gf_kitchen', 4.5, 0, -4.5, 'ground');
  nav.addNode('gf_hall', 4.8, 0, 5.2, 'ground');
  nav.addNode('gf_e_door', 10.5, 0, -7.5, 'ground');
  nav.addNode('gf_w_st_bot', -10.85, 0, 6.2, 'ground');
  nav.addNode('gf_e_st_mid', 10.85, 0, 2.8, 'ground');
  nav.addNode('gf_e_st_up', 10.85, 0, 9.2, 'ground');

  nav.connect('ext_s', 'gf_entry');
  nav.connect('ext_w_n', 'gf_w_door');
  nav.connect('ext_ne', 'gf_kitchen');
  nav.connect('ext_e_n', 'gf_e_door');
  nav.connect('gf_entry', 'gf_hall');
  nav.connect('gf_entry', 'gf_living');
  nav.connect('gf_living', 'gf_arch');
  nav.connect('gf_living', 'gf_w_st_bot');
  nav.connect('gf_arch', 'gf_kitchen');
  nav.connect('gf_arch', 'gf_hall');
  nav.connect('gf_kitchen', 'gf_e_door');
  nav.connect('gf_kitchen', 'gf_study', 'p_gf_sw_north');
  nav.connect('gf_living', 'gf_study', 'p_gf_sw_cross');
  nav.connect('gf_w_door', 'gf_study');
  nav.connect('gf_w_door', 'gf_living');
  nav.connect('gf_hall', 'gf_e_st_mid');
  nav.connect('gf_hall', 'gf_e_st_up');

  nav.addNode('bsmt_ramp', -3.2, -3.8, -8.2, 'basement');
  nav.addNode('bsmt_garage', -4.2, -3.8, 1.8, 'basement', 'A');
  nav.addNode('bsmt_store', 5.2, -3.8, 3.0, 'basement');
  nav.addNode('bsmt_st_bot', 10.85, -3.8, -6.5, 'basement');

  nav.connect('ext_n_ramp', 'bsmt_ramp');
  nav.connect('bsmt_ramp', 'bsmt_garage');
  nav.connect('bsmt_garage', 'bsmt_store');
  nav.connect('bsmt_store', 'bsmt_st_bot');
  nav.connect('bsmt_st_bot', 'gf_e_st_mid');

  nav.addNode('f1_w_st_top', -10.85, 3.8, -3.6, 'first');
  nav.addNode('f1_master', -5.0, 3.8, 1.8, 'first');
  nav.addNode('f1_arch', 0.0, 3.8, 0.0, 'first');
  nav.addNode('f1_ops', 4.2, 3.8, -3.2, 'first', 'C');
  nav.addNode('f1_s_hall', 4.8, 3.8, 5.8, 'first');
  nav.addNode('f1_e_st_top', 10.85, 3.8, 0.8, 'first');

  nav.connect('gf_w_st_bot', 'f1_w_st_top');
  nav.connect('gf_e_st_up', 'f1_e_st_top');
  nav.connect('f1_w_st_top', 'f1_master');
  nav.connect('f1_master', 'f1_arch');
  nav.connect('f1_arch', 'f1_ops');
  nav.connect('f1_ops', 'f1_e_st_top');
  nav.connect('f1_e_st_top', 'f1_s_hall');
  nav.connect('f1_s_hall', 'f1_arch');
  nav.connect('f1_ops', 'f1_s_hall', 'p_f1_sw_ops');
  nav.connect('f1_master', 'gf_living', 'p_hatch_master', true);
  nav.connect('gf_kitchen', 'bsmt_store', 'p_hatch_kitchen', true);

  return {
    rappelAnchors,
    spawns: {
      alpha: [
        new THREE.Vector3(-3.0, 0.1, 25.0),
        new THREE.Vector3(3.5, 0.1, 25.0),
        new THREE.Vector3(-9.0, 0.1, 25.5),
        new THREE.Vector3(10.0, 0.1, 24.0),
        new THREE.Vector3(0.0, 0.1, 27.5)
      ],
      bravo: [
        new THREE.Vector3(5.0, 0.1, -25.0),
        new THREE.Vector3(-8.5, 0.1, -25.0),
        new THREE.Vector3(12.5, 0.1, -23.5),
        new THREE.Vector3(-14.5, 0.1, -23.0),
        new THREE.Vector3(1.5, 0.1, -27.5)
      ]
    },
    bombDefenseSpawns: [
      new THREE.Vector3(-4.0, -3.7, 3.2),
      new THREE.Vector3(4.5, -3.7, 2.5),
      new THREE.Vector3(-3.5, 0.1, 0.8),
      new THREE.Vector3(4.2, 3.9, -2.5),
      new THREE.Vector3(-4.5, 3.9, 2.0)
    ],
    flybyRadius: 28,
    flybyHeight: 10
  };
}
