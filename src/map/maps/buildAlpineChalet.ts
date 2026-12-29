import * as THREE from 'three';
import { MapContext, MapBuildOutput } from '../MapProps';
import { NavGraph } from '../NavGraph';
import { RappelAnchor } from '../../types';

/**
 * ALPINE CHALET — 3-Floor Snowy Mountain Lodge (R6 Chalet-inspired!)
 * - Snow-covered Alpine Courtyard, Mountain Horizon & Drifting Snowfall
 * - Basement (Y = -3.8): Snowmobile Garage (breachable door + ramp) & Wine Cellar
 * - Ground Floor (Y = 0.0): Great Room with Glowing Stone Fireplace, Bar & Kitchen + Hatch
 * - First Floor (Y = 4.0): Master Suite, Library Mezzanine & Shattering Glass Overlook + Rappel Windows
 */
export function buildAlpineChalet(ctx: MapContext, nav: NavGraph): MapBuildOutput {
  ctx.radarRects = [{ x: -14, z: -11, w: 28, d: 22 }];

  // --- 1. SNOWY ALPINE GROUNDS & DRIVEWAY ---
  ctx.addPBRBox(0, -0.2, 23.5, 76, 0.4, 25, 'snow', 4.5, 'concrete', { roughness: 0.78, castShadow: false });
  ctx.addPBRBox(-26, -0.2, 0, 24, 0.4, 22, 'snow', 4.5, 'concrete', { roughness: 0.78, castShadow: false });
  ctx.addPBRBox(26, -0.2, 0, 24, 0.4, 22, 'snow', 4.5, 'concrete', { roughness: 0.78, castShadow: false });
  // North snowy ground split around garage ramp trench (X ∈ [-7.2, -0.8], Z ∈ [-20.8, -11.0])
  ctx.addPBRBox(-22.6, -0.2, -16.0, 30.8, 0.4, 10.0, 'asphalt_snow', 4.2, 'asphalt', { castShadow: false });
  ctx.addPBRBox(18.6, -0.2, -16.0, 38.8, 0.4, 10.0, 'asphalt_snow', 4.2, 'asphalt', { castShadow: false });
  ctx.addPBRBox(0, -0.2, -28.5, 76, 0.4, 15.0, 'snow', 4.5, 'concrete', { roughness: 0.78, castShadow: false });

  // Garage ramp trench concrete walls
  ctx.addPBRBox(-7.4, -1.9, -16.0, 0.4, 3.8, 10.2, 'stone_tile', 3.0, 'concrete');
  ctx.addPBRBox(-0.6, -1.9, -16.0, 0.4, 3.8, 10.2, 'stone_tile', 3.0, 'concrete');

  // Alpine stone + timber perimeter walls
  ctx.addPBRBox(0, 2.0, 35, 74, 4.0, 0.8, 'stone_tile', 4.0, 'concrete');
  ctx.addPBRBox(0, 2.0, -35, 74, 4.0, 0.8, 'stone_tile', 4.0, 'concrete');
  ctx.addPBRBox(-36, 2.0, 0, 0.8, 4.0, 70, 'stone_tile', 4.0, 'concrete');
  ctx.addPBRBox(36, 2.0, 0, 0.8, 4.0, 70, 'stone_tile', 4.0, 'concrete');

  // South Chalet Front Timber Terrace & Cylindrical Rustic Log Columns
  ctx.addPBRBox(0, -0.04, 13.0, 9.6, 0.24, 4.0, 'wood', 2.4, 'wood');
  for (const cx of [-4.2, -1.8, 1.8, 4.2]) {
    ctx.addColumn(cx, 0.0, 14.5, 0.22, 3.85, 'bark', 'wood');
  }
  ctx.addPBRBox(0, 3.92, 13.0, 10.4, 0.34, 4.5, 'snow', 2.5, 'concrete');

  // Warm Alpine Floodlights + Sculpted Snowy SWAT Patrol Vehicles
  ctx.addFloodlightTower(-17, 19, -3, 11, 7.6, true, true);
  ctx.addFloodlightTower(17, 19, 3, 11, 7.6, false, true);
  ctx.addFloodlightTower(-14, -22, -4, -11, 7.6, true, false);
  ctx.addFloodlightTower(16, -21, 4, -11, 7.6, false, true);

  ctx.addArmoredVan(-12.5, 0, 21.0, 0.2);
  ctx.addArmoredVan(13.0, 0, -21.5, Math.PI - 0.16);

  // Exterior Cylindrical Stacked Firewood Piles & Sculpted Snow-Capped Boulders!
  for (const [bx, bz, len, axis] of [
    [-4.5, 19.0, 3.6, 'x'],
    [5.5, 19.5, 3.6, 'x'],
    [0.5, 24.0, 4.2, 'x'],
    [5.0, -19.5, 3.8, 'x'],
    [-12.5, -18.5, 3.6, 'x'],
    [-21.5, 4.0, 4.0, 'z'],
    [-21.0, -6.0, 3.6, 'z'],
    [21.5, 3.5, 4.0, 'z'],
    [21.0, -6.0, 3.6, 'z']
  ] as [number, number, number, 'x' | 'z'][]) {
    ctx.addLogPile(bx, 0, bz, len, axis);
  }
  ctx.addOrganicBoulder(-26.5, 0, 16.0, 2.0, true);
  ctx.addOrganicBoulder(26.0, 0, 14.5, 1.8, true);
  ctx.addOrganicBoulder(24.5, 0, -18.0, 2.2, true);
  ctx.addOrganicBoulder(-25.5, 0, -14.0, 1.7, true);

  // --- 2. BASEMENT — SNOWMOBILE GARAGE & WINE CELLAR (Y = -3.8) ---
  const bY = -3.8;
  ctx.addPBRBox(0, bY - 0.15, 0, 28.6, 0.3, 22.6, 'concrete', 3.4, 'concrete', { castShadow: false });
  ctx.addPBRBox(0, bY + 1.9, 11, 28, 3.8, 0.6, 'stone_tile', 3.0, 'concrete');
  ctx.addPBRBox(-14, bY + 1.9, 0, 0.6, 3.8, 22, 'stone_tile', 3.0, 'concrete');
  ctx.addPBRBox(14, bY + 1.9, 0, 0.6, 3.8, 22, 'stone_tile', 3.0, 'concrete');
  ctx.buildWallWithOpenings(
    0,
    bY,
    -11,
    28,
    3.8,
    0.6,
    'x',
    'stone_tile',
    [{ offset: -4.0, width: 4.8, bottom: 0, height: 3.1, barricade: true, isGarage: true, portalId: 'ch_garage_door' }],
    'ch_bsmt_n'
  );

  // Micro-destructible Cellar <-> Garage Soft Walls!
  ctx.destruction.addSoftWall('ch_bsmt_sw1', 0.8, bY, -5.5, 6.2, 3.65, 0.24, 'z', 'p_ch_bsmt_sw1');
  ctx.destruction.addSoftWall('ch_bsmt_sw2', 0.8, bY, 2.0, 5.8, 3.65, 0.24, 'z', 'p_ch_bsmt_sw2');
  ctx.destruction.addBarricade('ch_bsmt_bar', 0.8, bY, 6.8, 2.4, 2.7, 'z', false, 'p_ch_bsmt_door');
  ctx.addPBRBox(0.8, bY + 1.9, 9.5, 0.35, 3.8, 3.0, 'stone_tile', 2.4, 'concrete');
  ctx.addPBRBox(0.8, bY + 1.9, -9.8, 0.35, 3.8, 2.2, 'stone_tile', 2.4, 'concrete');

  // Wine Rack Crates & Snowmobile Cover
  ctx.addArmoredVan(-8.8, bY, -3.5, 0);
  ctx.addPBRBox(6.2, bY + 0.75, -5.5, 3.4, 1.5, 1.3, 'wood', 1.8, 'wood');
  ctx.addPBRBox(6.2, bY + 0.75, 4.8, 3.4, 1.5, 1.3, 'wood', 1.8, 'wood');
  ctx.addTacticalCrate(-3.5, bY, 6.2, 2.2, 1.2, 1.6);

  ctx.destruction.addDestructibleLight('lt_ch_b1', -6.5, bY + 3.55, 2.0, 0xcbe8ff, 9.5, 16, 1.8);
  ctx.destruction.addDestructibleLight('lt_ch_b2', -6.5, bY + 3.55, -5.5, 0xcbe8ff, 8.5, 15, 1.8);
  ctx.destruction.addDestructibleLight('lt_ch_b3', 6.5, bY + 3.55, 1.5, 0xffd194, 9.5, 16, 1.6);
  ctx.destruction.addDestructibleLight('lt_ch_b4', 6.5, bY + 3.55, -5.5, 0xffd194, 8.5, 15, 1.6);

  // --- 3. GROUND FLOOR — GREAT ROOM FIREPLACE, BAR & KITCHEN (Y = 0.0) ---
  // Slabs leaving cutouts for:
  // 1. East Basement Stairwell: X ∈ [10.0, 13.8], Z ∈ [-7.2, 1.8]
  // 2. Kitchen Floor Hatch: X ∈ [3.9, 6.1], Z ∈ [-5.1, -2.9]
  ctx.addPBRBox(-6.5, -0.15, 0, 15.0, 0.3, 22.0, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(7.5, -0.15, 6.4, 13.0, 0.3, 9.2, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(7.5, -0.15, -9.1, 13.0, 0.3, 3.8, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(2.45, -0.15, -2.7, 2.9, 0.3, 9.0, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(8.05, -0.15, -2.7, 3.9, 0.3, 9.0, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(5.0, -0.15, -6.15, 2.2, 0.3, 2.1, 'tile', 2.6, 'concrete', { castShadow: false });
  ctx.addPBRBox(5.0, -0.15, -0.55, 2.2, 0.3, 4.7, 'tile', 2.6, 'concrete', { castShadow: false });

  ctx.destruction.addFloorHatch('hatch_ch_kitchen', 5.0, -0.15, -4.0, 2.15, 2.15, 'p_ch_hatch_k');

  // Chalet Timber + Stone Ground Exterior Walls
  ctx.buildWallWithOpenings(0, 0, 11, 28, 4.0, 0.55, 'x', 'wood', [
    { offset: -7.0, width: 3.0, bottom: 0.9, height: 2.2, glass: true, barricade: true },
    { offset: 0, width: 3.0, bottom: 0, height: 2.85, barricade: true, portalId: 'ch_front_door' },
    { offset: 7.0, width: 3.0, bottom: 0.9, height: 2.2, glass: true, barricade: true }
  ], 'ch_gf_s');
  ctx.buildWallWithOpenings(0, 0, -11, 28, 4.0, 0.55, 'x', 'wood', [
    { offset: -7.5, width: 2.8, bottom: 0.9, height: 2.2, glass: true, barricade: true },
    { offset: 5.0, width: 2.8, bottom: 0, height: 2.85, barricade: true, portalId: 'ch_north_door' }
  ], 'ch_gf_n');
  ctx.buildWallWithOpenings(-14, 0, 0, 22, 4.0, 0.55, 'z', 'wood', [
    { offset: -5.5, width: 2.6, bottom: 0, height: 2.8, barricade: true, portalId: 'ch_west_door' },
    { offset: 3.5, width: 2.8, bottom: 0.9, height: 2.2, glass: true, barricade: true }
  ], 'ch_gf_w');
  ctx.buildWallWithOpenings(14, 0, 0, 22, 4.0, 0.55, 'z', 'wood', [
    { offset: -7.5, width: 2.4, bottom: 0, height: 2.8, barricade: true, portalId: 'ch_east_door' },
    { offset: 5.0, width: 2.8, bottom: 0.9, height: 2.2, glass: true, barricade: true }
  ], 'ch_gf_e');

  // Iconic Central Stone Hearth Fireplace warming the Great Room!
  ctx.addFireplace(0, 0, -1.8, 0);

  // Micro-destructible Chalet Interior Partitions
  ctx.destruction.addSoftWall('ch_gf_sw_bar', 4.5, 0, 2.0, 6.2, 3.85, 0.22, 'x', 'p_ch_gf_sw1', 0xc8b59b);
  ctx.destruction.addSoftWall('ch_gf_sw_west', -4.8, 0, -5.2, 6.2, 3.85, 0.22, 'x', 'p_ch_gf_sw2', 0xc8b59b);

  // Great Room Sofas, Lodge Rug, Timber Bar Counter
  ctx.addPBRBox(0, 0.015, 3.8, 6.2, 0.02, 4.6, 'carpet', 2.4, 'wood', { color: 0x6b2c25, withCollider: false, castShadow: false });
  ctx.addSofa(-5.5, 0, 3.8, 0);
  ctx.addSofa(0, 0, 6.4, Math.PI * 0.5);
  ctx.addStaticBox(6.8, 0.54, 5.5, 3.8, 1.08, 1.3, ctx.mats.special.darkFurniture, 'wood');
  ctx.addStaticBox(5.5, 0.54, -7.8, 3.6, 1.08, 1.2, ctx.mats.special.whiteCounter, 'concrete');

  ctx.destruction.addDestructibleLight('lt_ch_gf1', -5.5, 3.75, 2.5, 0xffd7a0, 10.5, 17, 1.6);
  ctx.destruction.addDestructibleLight('lt_ch_gf2', 6.0, 3.75, 4.8, 0xffd7a0, 10.0, 16, 1.6);
  ctx.destruction.addDestructibleLight('lt_ch_gf3', 5.5, 3.75, -5.5, 0xe8f3ff, 10.0, 16, 1.6);
  ctx.destruction.addDestructibleLight('lt_ch_gf4', -6.0, 3.75, -7.2, 0xffe2be, 9.0, 15, 1.4);

  // --- 4. FIRST FLOOR — MASTER SUITE & LIBRARY MEZZANINE (Y = 4.0) ---
  const f1 = 4.0;
  // Cutouts: West Stairs (X ∈ [-14.0, -10.0], Z ∈ [-2.0, 6.8]) + Master Hatch (-5.0, -4.0) + Fireplace Atrium (X[-3..+3], Z[0..5.2])
  // Fixed V4: sealed missing north-central slab behind fireplace (X[0..3], Z[-11..0]) & eliminated Z-fighting at X=-10!
  ctx.addPBRBox(-12.0, f1 - 0.15, -6.5, 4.0, 0.3, 9.0, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(-12.0, f1 - 0.15, 8.9, 4.0, 0.3, 4.2, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(-6.5, f1 - 0.15, 5.5, 7.0, 0.3, 11.0, 'carpet', 2.8, 'wood', { color: 0x3b444f, castShadow: false });
  ctx.addPBRBox(-8.05, f1 - 0.15, -5.5, 3.9, 0.3, 11.0, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(-0.45, f1 - 0.15, -5.5, 6.9, 0.3, 11.0, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(-5.0, f1 - 0.15, -8.05, 2.2, 0.3, 5.9, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(-5.0, f1 - 0.15, -1.45, 2.2, 0.3, 2.9, 'parquet', 2.8, 'wood', { castShadow: false });
  // East Wing full floor + South Balcony Bridge across Atrium
  ctx.addPBRBox(8.5, f1 - 0.15, 0, 11.0, 0.3, 22.0, 'parquet', 2.8, 'wood', { castShadow: false });
  ctx.addPBRBox(0.0, f1 - 0.15, 8.1, 6.0, 0.3, 5.8, 'parquet', 2.8, 'wood', { castShadow: false });

  ctx.destruction.addFloorHatch('hatch_ch_master', -5.0, f1 - 0.15, -4.0, 2.15, 2.15, 'p_ch_hatch_m');

  // Shattering Glass Atrium Balcony Railings overlooking Fireplace!
  ctx.destruction.addGlassPane('ch_bal_s', 0, f1, 5.2, 5.8, 1.12, 'x');
  ctx.destruction.addGlassPane('ch_bal_w', -3.0, f1, 2.6, 5.0, 1.12, 'z');
  ctx.destruction.addGlassPane('ch_bal_e', 3.0, f1, 2.6, 5.0, 1.12, 'z');

  // 1st Floor Timber Walls + Rappellable Alpine Panoramic Windows
  ctx.buildWallWithOpenings(0, f1, 11, 28, 3.9, 0.55, 'x', 'wood', [
    { offset: -6.5, width: 3.0, bottom: 0.85, height: 2.2, glass: true, barricade: true },
    { offset: 6.5, width: 3.0, bottom: 0.85, height: 2.2, glass: true, barricade: true }
  ], 'ch_f1_s');
  ctx.buildWallWithOpenings(0, f1, -11, 28, 3.9, 0.55, 'x', 'wood', [
    { offset: -6.5, width: 3.0, bottom: 0.85, height: 2.2, glass: true, barricade: true },
    { offset: 6.5, width: 3.0, bottom: 0.85, height: 2.2, glass: true, barricade: true }
  ], 'ch_f1_n');
  ctx.buildWallWithOpenings(-14, f1, 0, 22, 3.9, 0.55, 'z', 'wood', [
    { offset: -5.5, width: 2.8, bottom: 0.85, height: 2.2, glass: true, barricade: true }
  ], 'ch_f1_w');
  ctx.buildWallWithOpenings(14, f1, 0, 22, 3.9, 0.55, 'z', 'wood', [
    { offset: -4.0, width: 2.8, bottom: 0.85, height: 2.2, glass: true, barricade: true }
  ], 'ch_f1_e');

  // Micro-destructible 1st floor walls
  ctx.destruction.addSoftWall('ch_f1_sw_lib', 3.2, f1, -5.8, 7.6, 3.75, 0.22, 'z', 'p_ch_f1_sw1', 0xc8b59b);
  ctx.destruction.addSoftWall('ch_f1_sw_east', 8.5, f1, 2.2, 6.8, 3.75, 0.22, 'x', 'p_ch_f1_sw2', 0xc8b59b);

  ctx.addTacticalDeskWithMonitors(8.2, f1, -7.2, 0);
  ctx.addSofa(-7.0, f1, 5.8, Math.PI * 0.5);
  ctx.addStaticBox(8.5, f1 + 0.55, 6.5, 2.8, 1.1, 1.2, ctx.mats.special.darkFurniture, 'wood');

  ctx.destruction.addDestructibleLight('lt_ch_f1_m', -6.5, f1 + 3.65, 3.5, 0xffe2be, 10.5, 16, 1.6);
  ctx.destruction.addDestructibleLight('lt_ch_f1_l', 8.0, f1 + 3.65, -4.5, 0xcbe8ff, 11.0, 17, 1.8);
  ctx.destruction.addDestructibleLight('lt_ch_f1_s', 7.5, f1 + 3.65, 6.0, 0xffe0b2, 9.5, 16, 1.6);

  // --- 5. TRUE PITCHED SNOW-CAPPED ALPINE A-FRAME CHALET ROOF, CHIMNEY & EXPOSED TIMBER BEAMS ---
  ctx.addPitchedChaletRoof(f1 + 3.95, 32.0, 25.8, 5.5, -1.8);
  for (const zb of [-6.0, 0.0, 6.0]) {
    ctx.addStaticBox(0, 3.72, zb, 27.2, 0.24, 0.3, ctx.mats.special.darkFurniture, 'wood', false, false);
    ctx.addStaticBox(0, f1 + 3.72, zb, 27.2, 0.24, 0.3, ctx.mats.special.darkFurniture, 'wood', false, false);
  }

  // --- 6. STAIRCASES & WATERTIGHT SNOWY GARAGE RAMP ---
  ctx.addStaircase(-12.0, 0.0, 6.8, 3.6, 4.0, -2.0, 18, 'wood');
  ctx.addStaircase(11.9, -3.8, -7.2, 3.6, 3.8, 1.8, 18, 'concrete');
  ctx.addStaircase(-4.0, -3.8, -11.0, 6.4, 3.8, -21.0, 22, 'asphalt_snow');

  // Alpine Snowy Mountain Backdrop + Drifting Snowfall!
  ctx.addSurroundingBackdrop('alpine');
  ctx.addSnowfall(1300, 74, 74, { minX: -14.5, maxX: 14.5, minZ: -11.5, maxZ: 11.5 });

  // --- 7. OBJECTIVES: DOMINATION / BOMB / CTF / HARDPOINT ---
  ctx.registerDominationZone('A', 'CAVE À VIN', 'SOUS-SOL', new THREE.Vector3(6.0, -3.76, -1.0), 3.8);
  ctx.registerDominationZone('B', 'GRAND SALON CHEMINÉE', 'RDC', new THREE.Vector3(0.0, 0.04, 3.2), 4.0);
  ctx.registerDominationZone('C', 'BIBLIOTHÈQUE', '1ER ÉTAGE', new THREE.Vector3(7.5, 4.04, -4.5), 3.8);

  ctx.registerBombSite('A', 'GARAGE MOTONEIGE', 'SOUS-SOL', new THREE.Vector3(-4.5, -3.8, 2.0), 3.8);
  ctx.registerBombSite('B', 'BIBLIOTHÈQUE', '1ER ÉTAGE', new THREE.Vector3(7.5, 4.0, -4.5), 3.8);

  ctx.registerCtfFlag('alpha', 'DRAPEAU ALPHA (TERRASSE SUD)', new THREE.Vector3(0, 0, 22.0));
  ctx.registerCtfFlag('bravo', 'DRAPEAU BRAVO (ALLÉE NORD)', new THREE.Vector3(4.5, 0, -22.5));

  ctx.registerHardpointSpot('hp_1', 'GRAND SALON CHEMINÉE', 'RDC', new THREE.Vector3(0.0, 0.04, 3.2), 4.2);
  ctx.registerHardpointSpot('hp_2', 'BIBLIOTHÈQUE', '1ER ÉTAGE', new THREE.Vector3(7.5, 4.04, -4.5), 4.0);
  ctx.registerHardpointSpot('hp_3', 'CAVE À VIN', 'SOUS-SOL', new THREE.Vector3(6.0, -3.76, -1.0), 4.0);
  ctx.registerHardpointSpot('hp_4', 'BAR ALPIN', 'RDC', new THREE.Vector3(6.5, 0.04, 4.5), 3.8);

  // --- 8. RAPPEL ANCHORS ---
  const rappelAnchors: RappelAnchor[] = [
    {
      id: 'ch_rap_sw',
      label: 'BAIE MASTER SUD (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(-6.5, 0.0, 11.95),
      topPos: new THREE.Vector3(-6.5, 5.1, 11.95),
      wallNormal: new THREE.Vector3(0, 0, 1),
      entryPos: new THREE.Vector3(-6.5, 4.1, 9.2)
    },
    {
      id: 'ch_rap_se',
      label: 'BAIE BALCON EST (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(6.5, 0.0, 11.95),
      topPos: new THREE.Vector3(6.5, 5.1, 11.95),
      wallNormal: new THREE.Vector3(0, 0, 1),
      entryPos: new THREE.Vector3(6.5, 4.1, 9.2)
    },
    {
      id: 'ch_rap_ne',
      label: 'BAIE BIBLIOTHÈQUE (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(6.5, 0.0, -11.95),
      topPos: new THREE.Vector3(6.5, 5.1, -11.95),
      wallNormal: new THREE.Vector3(0, 0, -1),
      entryPos: new THREE.Vector3(6.5, 4.1, -9.2)
    },
    {
      id: 'ch_rap_w',
      label: 'FENÊTRE OUEST (1ER ÉTAGE)',
      bottomPos: new THREE.Vector3(-14.95, 0.0, -5.5),
      topPos: new THREE.Vector3(-14.95, 5.1, -5.5),
      wallNormal: new THREE.Vector3(-1, 0, 0),
      entryPos: new THREE.Vector3(-12.2, 4.1, -5.5)
    }
  ];
  for (const a of rappelAnchors) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.4, 6), ctx.mats.special.barricadeTape);
    rope.position.set(a.bottomPos.x - a.wallNormal.x * 0.55, 2.7, a.bottomPos.z - a.wallNormal.z * 0.55);
    ctx.root.add(rope);
  }

  // --- 9. NAVGRAPH ---
  nav.addNode('ext_s', 0, 0, 17, 'ext');
  nav.addNode('ext_sw', -18, 0, 15, 'ext');
  nav.addNode('ext_se', 18, 0, 15, 'ext');
  nav.addNode('ext_w', -18, 0, -5.5, 'ext');
  nav.addNode('ext_e', 18, 0, -7.5, 'ext');
  nav.addNode('ext_n_ramp', -4.0, 0, -21.5, 'ext');
  nav.addNode('ext_ne', 5.0, 0, -17, 'ext');
  nav.addNode('ext_nw', -16, 0, -16, 'ext');

  nav.connect('ext_s', 'ext_sw');
  nav.connect('ext_s', 'ext_se');
  nav.connect('ext_sw', 'ext_w');
  nav.connect('ext_w', 'ext_nw');
  nav.connect('ext_nw', 'ext_n_ramp');
  nav.connect('ext_n_ramp', 'ext_ne');
  nav.connect('ext_ne', 'ext_e');
  nav.connect('ext_e', 'ext_se');

  nav.addNode('gf_entry', 0, 0, 8.5, 'ground');
  nav.addNode('gf_fire', 0, 0, 3.2, 'ground', 'B');
  nav.addNode('gf_bar', 6.5, 0, 4.5, 'ground');
  nav.addNode('gf_kitchen', 5.0, 0, -5.0, 'ground');
  nav.addNode('gf_west', -9.5, 0, -5.5, 'ground');
  nav.addNode('gf_w_st', -11.8, 0, 7.2, 'ground');
  nav.addNode('gf_e_st', 11.8, 0, 2.5, 'ground');

  nav.connect('ext_s', 'gf_entry');
  nav.connect('ext_w', 'gf_west');
  nav.connect('ext_ne', 'gf_kitchen');
  nav.connect('ext_e', 'gf_kitchen');
  nav.connect('gf_entry', 'gf_fire');
  nav.connect('gf_entry', 'gf_bar');
  nav.connect('gf_fire', 'gf_bar');
  nav.connect('gf_fire', 'gf_w_st');
  nav.connect('gf_fire', 'gf_west');
  nav.connect('gf_bar', 'gf_e_st');
  nav.connect('gf_bar', 'gf_kitchen', 'p_ch_gf_sw1');
  nav.connect('gf_west', 'gf_kitchen');
  nav.connect('gf_kitchen', 'gf_e_st');

  nav.addNode('b_ramp', -4.0, -3.8, -8.5, 'basement');
  nav.addNode('b_garage', -4.5, -3.8, 2.0, 'basement');
  nav.addNode('b_wine', 6.0, -3.8, -1.0, 'basement', 'A');
  nav.addNode('b_st', 11.8, -3.8, -7.5, 'basement');

  nav.connect('ext_n_ramp', 'b_ramp');
  nav.connect('b_ramp', 'b_garage');
  nav.connect('b_garage', 'b_wine');
  nav.connect('b_wine', 'b_st');
  nav.connect('b_st', 'gf_e_st');

  nav.addNode('f1_st', -11.8, 4.0, -2.8, 'first');
  nav.addNode('f1_master', -6.5, 4.0, 4.5, 'first');
  nav.addNode('f1_bridge', 0.0, 4.0, 8.1, 'first');
  nav.addNode('f1_east', 8.0, 4.0, 5.0, 'first');
  nav.addNode('f1_lib', 7.5, 4.0, -4.5, 'first', 'C');

  nav.connect('gf_w_st', 'f1_st');
  nav.connect('f1_st', 'f1_master');
  nav.connect('f1_master', 'f1_bridge');
  nav.connect('f1_bridge', 'f1_east');
  nav.connect('f1_east', 'f1_lib', 'p_ch_f1_sw2');
  nav.connect('f1_st', 'f1_lib', 'p_ch_f1_sw1');
  nav.connect('f1_master', 'gf_west', 'p_ch_hatch_m', true);
  nav.connect('gf_kitchen', 'b_wine', 'p_ch_hatch_k', true);

  // --- v5.3 Atmospheric polish: soft cabin hearth volumetric glow, contact shadows & drifting ember dust ---
  ctx.addVolumetricShaft(-1.5, 1.9, 1.6, 0.7, 3.2, 3.8, 0xffb26b, 0.15);
  ctx.addVolumetricShaft(0.0, 5.6, 5.5, 1.1, 3.2, 3.6, 0xc8e4ff, 0.11);
  ctx.addContactShadow(-1.5, 0.0, 3.0, 4.2, 2.4, 0.48);
  ctx.addContactShadow(6.0, 0.0, 3.8, 3.6, 2.0, 0.44);
  ctx.addAmbientMotes(55, 26, 22, 0.5, 5.8, 0xffe4bc, 0.16, 0.34);
  ctx.addGroundDetails({
    areaX: 30,
    areaZ: 28,
    seed: 202,
    snowy: true,
    hazardStrips: [[0.0, 0.0, 11.4, 3.8, 1.0]]
  });

  return {
    rappelAnchors,
    spawns: {
      alpha: [
        new THREE.Vector3(-4.0, 0.1, 26.5),
        new THREE.Vector3(4.0, 0.1, 26.5),
        new THREE.Vector3(-11.0, 0.1, 25.5),
        new THREE.Vector3(11.0, 0.1, 25.5),
        new THREE.Vector3(0.0, 0.1, 29.0)
      ],
      bravo: [
        new THREE.Vector3(5.0, 0.1, -26.5),
        new THREE.Vector3(-9.5, 0.1, -26.5),
        new THREE.Vector3(13.0, 0.1, -25.0),
        new THREE.Vector3(-15.0, 0.1, -24.5),
        new THREE.Vector3(1.0, 0.1, -29.0)
      ]
    },
    bombDefenseSpawns: [
      new THREE.Vector3(-4.5, -3.7, 3.0),
      new THREE.Vector3(6.0, -3.7, -1.0),
      new THREE.Vector3(0.0, 0.1, 3.5),
      new THREE.Vector3(7.5, 4.1, -4.0),
      new THREE.Vector3(-6.0, 4.1, 4.0)
    ],
    flybyRadius: 31,
    flybyHeight: 11.5
  };
}
