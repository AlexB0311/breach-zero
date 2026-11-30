import * as THREE from 'three';
import { MapContext } from '../MapProps';
import { NavGraph } from '../NavGraph';
import { MapBuildOutput } from './buildVillaKilo';
import { RappelAnchor } from '../../types';

/**
 * CITADEL BANK — Elaborate R6 Siege Bank-inspired compound!
 * - Grand Marble Atrium (RDC Y=0) with columns, teller glass counters, monumental staircase
 * - Executive Mezzanine & CEO Offices (1F Y=4.2) overlooking the lobby + 2 Floor Hatches + Rappel balconies
 * - Subterranean Armored Vault Wing (Basement Y=-3.8) with circular steel vault portal & gold bullion pallets!
 */
export function buildCitadelBank(ctx: MapContext, nav: NavGraph): MapBuildOutput {
  ctx.radarRects = [{ x: -16, z: -12, w: 32, d: 24 }];

  // --- 1. URBAN PLAZA & PERIMETER ---
  ctx.addPBRBox(0, -0.2, 24.5, 80, 0.4, 25, 'stone_tile', 4.0, 'concrete', { castShadow: false });
  ctx.addPBRBox(0, -0.2, -24.5, 80, 0.4, 25, 'asphalt', 4.5, 'asphalt', { roughness: 0.48, castShadow: false });
  ctx.addPBRBox(-28, -0.2, 0, 24, 0.4, 24, 'asphalt', 4.5, 'asphalt', { roughness: 0.48, castShadow: false });
  ctx.addPBRBox(28, -0.2, 0, 24, 0.4, 24, 'asphalt', 4.5, 'asphalt', { roughness: 0.48, castShadow: false });

  // Perimeter stone security walls
  ctx.addPBRBox(0, 2.3, 36, 78, 4.6, 0.8, 'concrete', 4.0, 'concrete');
  ctx.addPBRBox(0, 2.3, -36, 78, 4.6, 0.8, 'concrete', 4.0, 'concrete');
  ctx.addPBRBox(-38, 2.3, 0, 0.8, 4.6, 72, 'concrete', 4.0, 'concrete');
  ctx.addPBRBox(38, 2.3, 0, 0.8, 4.6, 72, 'concrete', 4.0, 'concrete');

  // Grand Neoclassical Bank Entrance Steps & Cylindrical Marble Portico Columns (South Facade Z = +12)
  ctx.addPBRBox(0, -0.05, 13.8, 12.0, 0.22, 3.6, 'marble', 3.0, 'concrete');
  for (const cx of [-4.8, -2.0, 2.0, 4.8]) {
    ctx.addColumn(cx, 0.0, 15.0, 0.36, 4.25, 'marble', 'concrete');
  }
  ctx.addPBRBox(0, 4.35, 13.8, 12.6, 0.45, 3.8, 'stone_tile', 3.0, 'concrete');

  // Plaza Jersey barriers & sculpted SWAT armored vehicles
  ctx.addArmoredVan(-13.0, 0, 22.0, 0.25);
  ctx.addArmoredVan(14.5, 0, -22.5, Math.PI - 0.18);
  for (const [bx, bz, len, axis] of [
    [-4.5, 20.0, 3.6, 'x'],
    [5.5, 19.5, 3.6, 'x'],
    [0.0, 24.5, 4.0, 'x'],
    [-6.0, -19.5, 3.8, 'x'],
    [6.0, -19.5, 3.8, 'x'],
    [-22.0, 0.0, 4.4, 'z'],
    [22.0, 0.0, 4.4, 'z']
  ] as [number, number, number, 'x' | 'z'][]) {
    ctx.addJerseyBarrier(bx, 0, bz, len, axis);
  }

  ctx.addFloodlightTower(-18, 20, 0, 12, 8.2, true, false);
  ctx.addFloodlightTower(18, 20, 0, 12, 8.2, false, false);
  ctx.addFloodlightTower(0, -24, 0, -12, 8.2, true, true);

  // --- 2. BASEMENT VAULT WING (Y = -3.8) ---
  const bY = -3.8;
  ctx.addPBRBox(0, bY - 0.15, 0, 32.6, 0.3, 24.6, 'concrete', 3.5, 'concrete', { castShadow: false });
  ctx.addPBRBox(0, bY + 1.9, 12, 32, 3.8, 0.65, 'concrete', 3.2, 'concrete');
  ctx.addPBRBox(0, bY + 1.9, -12, 32, 3.8, 0.65, 'concrete', 3.2, 'concrete');
  ctx.addPBRBox(-16, bY + 1.9, 0, 0.65, 3.8, 24, 'concrete', 3.2, 'concrete');
  ctx.addPBRBox(16, bY + 1.9, 0, 0.65, 3.8, 24, 'concrete', 3.2, 'concrete');

  // Massive Armored Bank Vault Wall separating Vault Room (West X < 0) & Server/Security Archive (East X > 0)
  ctx.addPBRBox(0, bY + 1.9, -7.8, 0.7, 3.8, 8.4, 'metal', 2.5, 'metal', { color: 0x2c333d });
  ctx.addPBRBox(0, bY + 1.9, 7.8, 0.7, 3.8, 8.4, 'metal', 2.5, 'metal', { color: 0x2c333d });
  // Circular open vault door + 6-spoke brushed steel locking wheel on hinge!
  const vaultDoorGrp = new THREE.Group();
  vaultDoorGrp.position.set(1.5, bY + 1.75, 2.2);
  vaultDoorGrp.rotation.y = 0.55;
  const vaultDoor = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.55, 0.44, 28),
    ctx.mats.getPBR('metal', 1.5, 1.5, { color: 0x566270, metalness: 0.88, roughness: 0.26 })
  );
  vaultDoor.rotation.z = Math.PI / 2;
  vaultDoorGrp.add(vaultDoor);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.055, 10, 24), ctx.mats.special.gunChrome);
  wheelRim.rotation.y = Math.PI / 2;
  wheelRim.position.x = 0.34;
  vaultDoorGrp.add(wheelRim);
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.12, 8), ctx.mats.special.gunChrome);
    sp.rotation.x = (i / 6) * Math.PI;
    sp.position.x = 0.34;
    vaultDoorGrp.add(sp);
  }
  ctx.root.add(vaultDoorGrp);
  ctx.physics.addStaticBox(1.5, bY + 1.75, 2.2, 1.2, 3.2, 2.4);

  // Micro-destructible Vault Security Soft Walls!
  ctx.destruction.addSoftWall('bank_bsmt_sw1', -7.0, bY, 3.2, 6.2, 3.65, 0.24, 'x', 'p_bank_vault_sw');
  ctx.destruction.addSoftWall('bank_bsmt_sw2', 7.2, bY, -2.5, 6.0, 3.65, 0.24, 'x', 'p_bank_arch_sw');

  // Gleaming Gold Bullion Pallets inside Vault!
  for (const [gx, gz] of [
    [-8.5, -4.5],
    [-4.5, -6.5],
    [-11.0, 0.5],
    [-6.0, 7.2]
  ]) {
    ctx.addPBRBox(gx, bY + 0.14, gz, 1.8, 0.28, 1.4, 'wood', 1.5, 'wood');
    ctx.addStaticBox(gx, bY + 0.56, gz, 1.5, 0.56, 1.1, ctx.mats.special.goldBullion, 'metal');
  }

  // Vault Emergency Red & Cold Security Lights
  ctx.destruction.addDestructibleLight('lt_bk_v1', -7.5, bY + 3.55, -2.0, 0xffd788, 9.5, 16, 1.8);
  ctx.destruction.addDestructibleLight('lt_bk_v2', -7.5, bY + 3.55, 6.5, 0xff6b52, 8.5, 15, 1.4);
  ctx.destruction.addDestructibleLight('lt_bk_s1', 8.0, bY + 3.55, 3.5, 0xc2e2ff, 9.5, 16, 1.8);
  ctx.destruction.addDestructibleLight('lt_bk_s2', 8.0, bY + 3.55, -6.5, 0xc2e2ff, 8.5, 15, 1.8);

  // --- 3. GROUND FLOOR — GRAND MARBLE ATRIUM & TELLERS (Y = 0.0) ---
  // Slabs leaving cutouts for:
  // 1. East Basement Stairwell: X ∈ [12.0, 15.5], Z ∈ [-8.0, 0.5]
  // 2. Vault Ceiling Hatch: X ∈ [-8.6, -6.4], Z ∈ [-3.6, -1.4]
  ctx.addPBRBox(0, -0.15, 6.25, 32.0, 0.3, 11.5, 'marble', 3.2, 'concrete', { castShadow: false });
  ctx.addPBRBox(6.0, -0.15, -5.75, 12.0, 0.3, 12.5, 'marble', 3.2, 'concrete', { castShadow: false });
  ctx.addPBRBox(14.0, -0.15, -10.0, 4.0, 0.3, 4.0, 'marble', 3.2, 'concrete', { castShadow: false });
  // West North half around Vault Hatch (-8.6..-6.4, -3.6..-1.4)
  ctx.addPBRBox(-12.3, -0.15, -5.75, 7.4, 0.3, 12.5, 'marble', 3.2, 'concrete', { castShadow: false });
  ctx.addPBRBox(-3.2, -0.15, -5.75, 6.4, 0.3, 12.5, 'marble', 3.2, 'concrete', { castShadow: false });
  ctx.addPBRBox(-7.5, -0.15, -7.8, 2.2, 0.3, 8.4, 'marble', 3.2, 'concrete', { castShadow: false });
  ctx.addPBRBox(-7.5, -0.15, -0.45, 2.2, 0.3, 1.9, 'marble', 3.2, 'concrete', { castShadow: false });

  ctx.destruction.addFloorHatch('hatch_bank_vault', -7.5, -0.15, -2.5, 2.15, 2.15, 'p_bank_hatch_vault');

  // Ground Floor Exterior Stone Walls with Wide Lobby Doors & Tall Bank Windows!
  ctx.buildWallWithOpenings(0, 0, 12, 32, 4.2, 0.6, 'x', 'stone_tile', [
    { offset: -9.5, width: 3.4, bottom: 0.9, height: 2.4, glass: true, barricade: true },
    { offset: 0, width: 3.6, bottom: 0, height: 3.0, barricade: true, portalId: 'p_bank_main' },
    { offset: 9.5, width: 3.4, bottom: 0.9, height: 2.4, glass: true, barricade: true }
  ], 'bk_gf_s');
  ctx.buildWallWithOpenings(0, 0, -12, 32, 4.2, 0.6, 'x', 'stone_tile', [
    { offset: -9.0, width: 3.0, bottom: 0.9, height: 2.4, glass: true, barricade: true },
    { offset: 4.5, width: 2.8, bottom: 0, height: 2.9, barricade: true, portalId: 'p_bank_back' }
  ], 'bk_gf_n');
  ctx.buildWallWithOpenings(-16, 0, 0, 24, 4.2, 0.6, 'z', 'stone_tile', [
    { offset: -5.0, width: 2.6, bottom: 0, height: 2.8, barricade: true, portalId: 'p_bank_west' },
    { offset: 4.5, width: 3.2, bottom: 0.9, height: 2.4, glass: true, barricade: true }
  ], 'bk_gf_w');
  ctx.buildWallWithOpenings(16, 0, 0, 24, 4.2, 0.6, 'z', 'stone_tile', [
    { offset: 5.5, width: 2.6, bottom: 0, height: 2.8, barricade: true, portalId: 'p_bank_east' },
    { offset: -4.5, width: 3.2, bottom: 0.9, height: 2.4, glass: true, barricade: true }
  ], 'bk_gf_e');

  // Iconic Grand Lobby Cylindrical Marble Columns + Teller Counters with Shattering Glass!
  for (const [px, pz] of [
    [-6.5, 4.8],
    [6.5, 4.8],
    [-6.5, -5.0],
    [6.5, -5.0]
  ]) {
    ctx.addColumn(px, 0.0, pz, 0.44, 4.2, 'marble', 'concrete');
  }

  // Teller desk line (West Lobby) with breakable glass security shields!
  ctx.addPBRBox(-11.2, 0.56, 2.0, 1.4, 1.12, 9.2, 'marble', 2.2, 'concrete');
  ctx.destruction.addGlassPane('teller_g1', -10.6, 1.12, 0.0, 4.2, 1.3, 'z');
  ctx.destruction.addGlassPane('teller_g2', -10.6, 1.12, 4.5, 4.0, 1.3, 'z');

  // Ground floor micro-destructible teller office partitions
  ctx.destruction.addSoftWall('bank_gf_sw1', 8.5, 0, -5.5, 6.4, 4.0, 0.24, 'z', 'p_bank_gf_sw1', 0xc9cfd6);
  ctx.destruction.addSoftWall('bank_gf_sw2', -1.5, 0, -6.2, 6.2, 4.0, 0.24, 'x', 'p_bank_gf_sw2', 0xc9cfd6);

  ctx.destruction.addDestructibleLight('lt_bk_lob1', 0, 3.95, 5.5, 0xfff0d4, 11.0, 18, 2.2);
  ctx.destruction.addDestructibleLight('lt_bk_lob2', -9.0, 3.95, -2.0, 0xd8ecff, 10.0, 17, 1.8);
  ctx.destruction.addDestructibleLight('lt_bk_lob3', 9.0, 3.95, 2.0, 0xffe4bc, 10.0, 17, 1.8);

  // --- 4. FIRST FLOOR — EXECUTIVE MEZZANINE & CEO SUITE (Y = 4.2) ---
  const f1 = 4.2;
  // Open Atrium overlook center (X ∈ [-5.0, +5.0], Z ∈ [0.5, +8.5]) so Mezzanine looks right down into Zone B!
  // North Executive Wing (Z ∈ [-12, +0.5], X ∈ [-16, +16]) with exact flush cutout for CEO Hatch at (7.5, -5.5)!
  // Fixed V4: X ∈ [-16, +6.4] (no longer overlapping/Z-fighting CEO hatch!)
  ctx.addPBRBox(-4.8, f1 - 0.15, -5.75, 22.4, 0.3, 12.5, 'carpet', 3.0, 'wood', { color: 0x3b3532, castShadow: false });
  ctx.addPBRBox(12.3, f1 - 0.15, -5.75, 7.4, 0.3, 12.5, 'carpet', 3.0, 'wood', { color: 0x3b3532, castShadow: false });
  ctx.addPBRBox(7.5, f1 - 0.15, -9.3, 2.2, 0.3, 5.4, 'carpet', 3.0, 'wood', { color: 0x3b3532, castShadow: false });
  ctx.addPBRBox(7.5, f1 - 0.15, -1.95, 2.2, 0.3, 4.9, 'carpet', 3.0, 'wood', { color: 0x3b3532, castShadow: false });

  ctx.destruction.addFloorHatch('hatch_bank_ceo', 7.5, f1 - 0.15, -5.5, 2.15, 2.15, 'p_bank_hatch_ceo');

  // West & East Mezzanine walkways + South balcony bridge (leaving stair cutout at West X[-15.5..-12.0], Z[1.0..9.2])
  ctx.addPBRBox(-8.5, f1 - 0.15, 6.25, 7.0, 0.3, 11.5, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(10.5, f1 - 0.15, 6.25, 11.0, 0.3, 11.5, 'parquet', 3.0, 'wood', { castShadow: false });
  ctx.addPBRBox(0.0, f1 - 0.15, 10.25, 10.0, 0.3, 3.5, 'parquet', 3.0, 'wood', { castShadow: false });

  // Shattering Glass Mezzanine Balustrades overlooking the Grand Lobby!!
  ctx.destruction.addGlassPane('mezz_g_n', 0, f1, 0.55, 9.8, 1.15, 'x');
  ctx.destruction.addGlassPane('mezz_g_w', -5.0, f1, 4.5, 7.8, 1.15, 'z');
  ctx.destruction.addGlassPane('mezz_g_e', 5.0, f1, 4.5, 7.8, 1.15, 'z');

  // 1st Floor Exterior Walls with Tall Rappellable Windows
  ctx.buildWallWithOpenings(0, f1, 12, 32, 4.0, 0.6, 'x', 'stone_tile', [
    { offset: -8.0, width: 3.2, bottom: 0.85, height: 2.3, glass: true, barricade: true },
    { offset: 8.0, width: 3.2, bottom: 0.85, height: 2.3, glass: true, barricade: true }
  ], 'bk_f1_s');
  ctx.buildWallWithOpenings(0, f1, -12, 32, 4.0, 0.6, 'x', 'stone_tile', [
    { offset: -7.5, width: 3.2, bottom: 0.85, height: 2.3, glass: true, barricade: true },
    { offset: 6.5, width: 3.2, bottom: 0.85, height: 2.3, glass: true, barricade: true }
  ], 'bk_f1_n');
  ctx.buildWallWithOpenings(-16, f1, 0, 24, 4.0, 0.6, 'z', 'stone_tile', [
    { offset: -5.5, width: 3.0, bottom: 0.85, height: 2.3, glass: true, barricade: true }
  ], 'bk_f1_w');
  ctx.buildWallWithOpenings(16, f1, 0, 24, 4.0, 0.6, 'z', 'stone_tile', [
    { offset: -4.5, width: 3.0, bottom: 0.85, height: 2.3, glass: true, barricade: true }
  ], 'bk_f1_e');

  // CEO Suite & Conference Room Micro-Destructible Soft Walls!
  ctx.destruction.addSoftWall('bank_f1_sw_ceo', 0.0, f1, -6.5, 8.2, 3.85, 0.24, 'z', 'p_bank_ceo_sw', 0xd9d2c5);
  ctx.destruction.addSoftWall('bank_f1_sw_hall', -8.0, f1, -1.2, 6.4, 3.85, 0.24, 'x', 'p_bank_hall_sw', 0xd9d2c5);

  // Executive Furniture (CEO Desk + Triple Tactical Screens + Conference Sofa)
  ctx.addTacticalDeskWithMonitors(7.5, f1, -8.5, 0);
  ctx.addSofa(-9.5, f1, -6.5, 0);
  ctx.addStaticBox(9.5, f1 + 0.55, 5.5, 3.4, 1.1, 1.4, ctx.mats.special.darkFurniture, 'wood');

  ctx.destruction.addDestructibleLight('lt_bk_ceo', 7.5, f1 + 3.75, -5.5, 0xffdfb2, 11.0, 17, 1.8);
  ctx.destruction.addDestructibleLight('lt_bk_conf', -8.0, f1 + 3.75, -6.0, 0xd8ecff, 10.5, 17, 1.8);
  ctx.destruction.addDestructibleLight('lt_bk_mezz', 0, f1 + 3.75, 4.5, 0xc8e4ff, 11.0, 18, 2.4);

  // --- 5. ROOF & ATRIUM SKYLIGHT VOLUMETRIC BEAM ---
  ctx.addPBRBox(0, 8.4, 0, 33.4, 0.4, 25.4, 'roof', 4.5, 'concrete');
  const skyBeam = new THREE.Mesh(
    new THREE.ConeGeometry(5.6, 8.4, 20, 1, true),
    ctx.mats.special.volumetricBeamBlue
  );
  skyBeam.position.set(0, 4.2, 4.5);
  ctx.root.add(skyBeam);

  // --- 6. STAIRCASES ---
  // East Basement <-> Lobby Stairs (X=13.9, Z=-8.0 -> +0.5)
  ctx.addStaircase(13.9, -3.8, -8.0, 3.6, 3.8, 0.5, 18, 'concrete');
  // West Grand Lobby <-> 1F Mezzanine Stairs (X=-13.9, Z=+9.2 -> +0.5 — sealed flush against 1F slab!)
  ctx.addStaircase(-13.9, 0.0, 9.2, 3.6, 4.2, 0.5, 19, 'marble');

  // Surrounding Urban Skyscrapers
  ctx.addSurroundingBackdrop('urban');

  // --- 7. OBJECTIVES: DOMINATION / BOMB R6 / CTF ---
  ctx.registerDominationZone('A', 'SALLE DES COFFRES', 'SOUS-SOL', new THREE.Vector3(-7.5, -3.76, -1.5), 4.0);
  ctx.registerDominationZone('B', 'GRAND ATRIUM', 'RDC', new THREE.Vector3(0.0, 0.04, 4.5), 4.2);
  ctx.registerDominationZone('C', 'BUREAU PDG', '1ER ÉTAGE', new THREE.Vector3(6.5, 4.24, -5.5), 4.0);

  ctx.registerBombSite('A', 'COFFRE-FORT OR', 'SOUS-SOL', new THREE.Vector3(-7.5, -3.8, -1.5), 4.0);
  ctx.registerBombSite('B', 'SUITE EXÉCUTIVE', '1ER ÉTAGE', new THREE.Vector3(6.5, 4.2, -5.5), 4.0);

  ctx.registerCtfFlag('alpha', 'DRAPEAU ALPHA (PARVIS SUD)', new THREE.Vector3(0, 0, 23.0));
  ctx.registerCtfFlag('bravo', 'DRAPEAU BRAVO (ALLÉE NORD)', new THREE.Vector3(0, 0, -23.0));

  ctx.registerHardpointSpot('hp_1', 'GRAND ATRIUM', 'RDC', new THREE.Vector3(0.0, 0.04, 4.5), 4.4);
  ctx.registerHardpointSpot('hp_2', 'SUITE PDG', '1ER ÉTAGE', new THREE.Vector3(6.5, 4.24, -5.5), 4.0);
  ctx.registerHardpointSpot('hp_3', 'COFFRE-FORT OR', 'SOUS-SOL', new THREE.Vector3(-7.5, -3.76, -1.5), 4.2);
  ctx.registerHardpointSpot('hp_4', 'SALLE CONFÉRENCE', '1ER ÉTAGE', new THREE.Vector3(-8.0, 4.24, -5.5), 4.0);

  // --- 8. RAPPEL ANCHORS ---
  const rappelAnchors: RappelAnchor[] = [
    {
      id: 'bk_rap_sw',
      label: 'FENÊTRE MEZZANINE OUEST (1ER)',
      bottomPos: new THREE.Vector3(-8.0, 0.0, 12.95),
      topPos: new THREE.Vector3(-8.0, 5.2, 12.95),
      wallNormal: new THREE.Vector3(0, 0, 1),
      entryPos: new THREE.Vector3(-8.0, 4.3, 10.4)
    },
    {
      id: 'bk_rap_se',
      label: 'FENÊTRE MEZZANINE EST (1ER)',
      bottomPos: new THREE.Vector3(8.0, 0.0, 12.95),
      topPos: new THREE.Vector3(8.0, 5.2, 12.95),
      wallNormal: new THREE.Vector3(0, 0, 1),
      entryPos: new THREE.Vector3(8.0, 4.3, 10.4)
    },
    {
      id: 'bk_rap_ne',
      label: 'FENÊTRE BUREAU PDG (1ER)',
      bottomPos: new THREE.Vector3(6.5, 0.0, -12.95),
      topPos: new THREE.Vector3(6.5, 5.2, -12.95),
      wallNormal: new THREE.Vector3(0, 0, -1),
      entryPos: new THREE.Vector3(6.5, 4.3, -10.2)
    }
  ];
  for (const a of rappelAnchors) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.6, 6), ctx.mats.special.barricadeTape);
    rope.position.set(a.bottomPos.x - a.wallNormal.x * 0.55, 2.8, a.bottomPos.z - a.wallNormal.z * 0.55);
    ctx.root.add(rope);
  }

  // --- 9. NAVGRAPH ---
  nav.addNode('ext_s', 0, 0, 17.5, 'ext');
  nav.addNode('ext_sw', -20, 0, 14, 'ext');
  nav.addNode('ext_se', 20, 0, 14, 'ext');
  nav.addNode('ext_w', -20, 0, -5, 'ext');
  nav.addNode('ext_e', 20, 0, 5, 'ext');
  nav.addNode('ext_n', 4.5, 0, -17.5, 'ext');
  nav.addNode('ext_nw', -19, 0, -16, 'ext');
  nav.addNode('ext_ne', 19, 0, -16, 'ext');

  nav.connect('ext_s', 'ext_sw');
  nav.connect('ext_s', 'ext_se');
  nav.connect('ext_sw', 'ext_w');
  nav.connect('ext_w', 'ext_nw');
  nav.connect('ext_nw', 'ext_n');
  nav.connect('ext_n', 'ext_ne');
  nav.connect('ext_ne', 'ext_e');
  nav.connect('ext_e', 'ext_se');

  nav.addNode('lob_s', 0, 0, 9.0, 'ground');
  nav.addNode('lob_mid', 0, 0, 4.5, 'ground', 'B');
  nav.addNode('lob_w', -13.5, 0, -4.5, 'ground');
  nav.addNode('lob_e', 13.0, 0, 5.5, 'ground');
  nav.addNode('lob_n', 4.5, 0, -8.5, 'ground');
  nav.addNode('lob_w_st', -13.75, 0, 9.8, 'ground');
  nav.addNode('lob_e_st', 13.75, 0, 1.4, 'ground');

  nav.connect('ext_s', 'lob_s');
  nav.connect('ext_w', 'lob_w');
  nav.connect('ext_e', 'lob_e');
  nav.connect('ext_n', 'lob_n');
  nav.connect('lob_s', 'lob_mid');
  nav.connect('lob_s', 'lob_w_st');
  nav.connect('lob_s', 'lob_e');
  nav.connect('lob_mid', 'lob_w');
  nav.connect('lob_mid', 'lob_e_st');
  nav.connect('lob_mid', 'lob_n');
  nav.connect('lob_e', 'lob_e_st');
  nav.connect('lob_w', 'lob_n');

  nav.addNode('v_st_bot', 13.75, -3.8, -8.8, 'basement');
  nav.addNode('v_arch', 6.5, -3.8, 0.0, 'basement');
  nav.addNode('v_door', 0.0, -3.8, 0.0, 'basement');
  nav.addNode('v_gold', -7.5, -3.8, -1.5, 'basement', 'A');
  nav.connect('lob_e_st', 'v_st_bot');
  nav.connect('v_st_bot', 'v_arch');
  nav.connect('v_arch', 'v_door');
  nav.connect('v_door', 'v_gold');

  nav.addNode('f1_st_top', -13.75, 4.2, 0.0, 'first');
  nav.addNode('f1_conf', -8.0, 4.2, -5.5, 'first');
  nav.addNode('f1_bridge', 0.0, 4.2, 10.2, 'first');
  nav.addNode('f1_mezz_e', 10.0, 4.2, 4.5, 'first');
  nav.addNode('f1_ceo', 6.5, 4.2, -5.5, 'first', 'C');

  nav.connect('lob_w_st', 'f1_st_top');
  nav.connect('f1_st_top', 'f1_conf');
  nav.connect('f1_st_top', 'f1_bridge');
  nav.connect('f1_bridge', 'f1_mezz_e');
  nav.connect('f1_mezz_e', 'f1_ceo');
  nav.connect('f1_conf', 'f1_ceo', 'p_bank_ceo_sw');
  nav.connect('f1_ceo', 'lob_n', 'p_bank_hatch_ceo', true);
  nav.connect('lob_w', 'v_gold', 'p_bank_hatch_vault', true);

  return {
    rappelAnchors,
    spawns: {
      alpha: [
        new THREE.Vector3(-4.0, 0.1, 28.0),
        new THREE.Vector3(4.0, 0.1, 28.0),
        new THREE.Vector3(-11.0, 0.1, 27.5),
        new THREE.Vector3(11.0, 0.1, 27.5),
        new THREE.Vector3(0.0, 0.1, 30.0)
      ],
      bravo: [
        new THREE.Vector3(-4.5, 0.1, -28.0),
        new THREE.Vector3(4.5, 0.1, -28.0),
        new THREE.Vector3(-12.0, 0.1, -27.5),
        new THREE.Vector3(12.0, 0.1, -27.5),
        new THREE.Vector3(0.0, 0.1, -30.0)
      ]
    },
    bombDefenseSpawns: [
      new THREE.Vector3(-7.0, -3.7, 1.5),
      new THREE.Vector3(6.5, -3.7, -1.5),
      new THREE.Vector3(0.0, 0.1, 4.0),
      new THREE.Vector3(6.5, 4.3, -4.5),
      new THREE.Vector3(-7.5, 4.3, -4.5)
    ],
    flybyRadius: 34,
    flybyHeight: 12.5
  };
}
