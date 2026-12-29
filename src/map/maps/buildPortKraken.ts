import * as THREE from 'three';
import { MapContext, MapBuildOutput } from '../MapProps';
import { NavGraph } from '../NavGraph';
import { RappelAnchor } from '../../types';

/**
 * PORT KRAKEN — Industrial Harbor Cargo Yard × Two-Story Tactical Warehouse!
 * - Central Open Cargo Bay with colorful PBR shipping containers (some open walk-through tunnels!)
 * - Two-Story Steel Dispatch Warehouse (West wing) with soft walls, glass control windows, hatch & catwalks
 * - East Loading Dock Shed + Elevated Steel Catwalk Bridge spanning the entire yard!
 * - High-intensity COD x R6 verticality for CTF, Domination, TDM & Bomb!
 */
export function buildPortKraken(ctx: MapContext, nav: NavGraph): MapBuildOutput {
  ctx.radarRects = [
    { x: -20, z: -12, w: 12, d: 24 },
    { x: 10, z: -10, w: 10, d: 20 }
  ];

  // --- 1. INDUSTRIAL ASPHALT DOCKYARD ---
  ctx.addPBRBox(0, -0.2, 0, 76, 0.4, 72, 'asphalt', 5.0, 'asphalt', { roughness: 0.46, castShadow: false });

  // Perimeter corrugated industrial dock walls
  ctx.addPBRBox(0, 2.5, 34, 74, 5.0, 0.8, 'concrete', 4.0, 'concrete');
  ctx.addPBRBox(0, 2.5, -34, 74, 5.0, 0.8, 'concrete', 4.0, 'concrete');
  ctx.addPBRBox(-36, 2.5, 0, 0.8, 5.0, 68, 'concrete', 4.0, 'concrete');
  ctx.addPBRBox(36, 2.5, 0, 0.8, 5.0, 68, 'concrete', 4.0, 'concrete');

  // --- 2. CENTRAL CARGO BAY — MULTI-COLORED SHIPPING CONTAINERS ---
  // Walk-through central blue container creating an insane CQB choke on Zone B!
  ctx.addShippingContainer(0, 0, 0, 8.2, 'z', 0x3b82b8, true);
  // Flanking solid cover containers (angled / stacked!)
  ctx.addShippingContainer(-4.8, 0, 9.5, 7.2, 'x', 0xc94a32, false);
  ctx.addShippingContainer(5.2, 0, -9.5, 7.2, 'x', 0xd99b26, false);
  ctx.addShippingContainer(5.4, 0, 8.2, 6.8, 'z', 0x46895a, true);
  ctx.addShippingContainer(-5.2, 0, -8.8, 6.8, 'z', 0x5c728a, true);
  // Stacked 2nd-level container creating sniper sightline break
  ctx.addShippingContainer(-4.8, 2.75, 9.5, 6.5, 'x', 0x2d6d9e, false);
  ctx.addShippingContainer(5.2, 2.75, -9.5, 6.5, 'x', 0xb03c2a, false);

  // --- 3. WEST TWO-STORY DISPATCH WAREHOUSE (X ∈ [-20, -8], Z ∈ [-12, +12]) ---
  ctx.addPBRBox(-14, -0.04, 0, 12.2, 0.16, 24.2, 'concrete', 3.0, 'concrete', { castShadow: false });
  // Ground walls with wide loading doors
  ctx.buildWallWithOpenings(-8, 0, 0, 24, 3.8, 0.45, 'z', 'concrete', [
    { offset: -6.0, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'pk_wh_e1' },
    { offset: 6.0, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'pk_wh_e2' }
  ], 'pk_wh_e');
  ctx.buildWallWithOpenings(-20, 0, 0, 24, 3.8, 0.45, 'z', 'concrete', [
    { offset: 0, width: 3.2, bottom: 0, height: 2.9, barricade: true, isGarage: true, portalId: 'pk_wh_w' }
  ], 'pk_wh_w');
  ctx.buildWallWithOpenings(-14, 0, 12, 12, 3.8, 0.45, 'x', 'concrete', [
    { offset: 0, width: 2.8, bottom: 0, height: 2.8, barricade: true, portalId: 'pk_wh_s' }
  ], 'pk_wh_s');
  ctx.buildWallWithOpenings(-14, 0, -12, 12, 3.8, 0.45, 'x', 'concrete', [
    { offset: 0, width: 2.8, bottom: 0, height: 2.8, barricade: true, portalId: 'pk_wh_n' }
  ], 'pk_wh_n');

  // Interior Warehouse micro-destructible soft wall!
  ctx.destruction.addSoftWall('pk_wh_sw1', -14, 0, 0, 8.8, 3.65, 0.24, 'x', 'pk_sw_mid');
  ctx.destruction.addDestructibleLight('lt_pk_wh1', -14, 3.55, -5.5, 0xffd796, 10.5, 16, 1.8);
  ctx.destruction.addDestructibleLight('lt_pk_wh2', -14, 3.55, 5.5, 0xcbe8ff, 10.5, 16, 1.8);

  // 2nd Floor Dispatch Control Room (Y = 3.8) — Fixed V4: flush Hatch (-13.5, -5.5) cutout, 0 Z-fighting, flush stair landing!
  const f1 = 3.8;
  ctx.addPBRBox(-12.0, f1 - 0.15, 6.0, 8.0, 0.3, 12.0, 'metal', 2.5, 'metal', { castShadow: false });
  ctx.addPBRBox(-18.0, f1 - 0.15, 1.45, 4.0, 0.3, 2.9, 'metal', 2.5, 'metal', { castShadow: false });
  ctx.addPBRBox(-17.3, f1 - 0.15, -6.0, 5.4, 0.3, 12.0, 'metal', 2.5, 'metal', { castShadow: false });
  ctx.addPBRBox(-10.2, f1 - 0.15, -6.0, 4.4, 0.3, 12.0, 'metal', 2.5, 'metal', { castShadow: false });
  ctx.addPBRBox(-13.5, f1 - 0.15, -9.3, 2.2, 0.3, 5.4, 'metal', 2.5, 'metal', { castShadow: false });
  ctx.addPBRBox(-13.5, f1 - 0.15, -2.2, 2.2, 0.3, 4.4, 'metal', 2.5, 'metal', { castShadow: false });
  ctx.destruction.addFloorHatch('hatch_pk_ctrl', -13.5, f1 - 0.15, -5.5, 2.15, 2.15, 'pk_hatch');

  // Control Room walls with panoramic shattering glass overlooking the whole Cargo Yard!
  ctx.buildWallWithOpenings(-8, f1, 0, 24, 3.6, 0.4, 'z', 'metal', [
    { offset: -5.5, width: 4.8, bottom: 0.9, height: 2.0, glass: true },
    { offset: 0.0, width: 2.4, bottom: 0, height: 2.7 }, // Open doorway onto Skybridge Catwalk!
    { offset: 6.0, width: 4.6, bottom: 0.9, height: 2.0, glass: true }
  ], 'pk_ctrl_e');
  ctx.addPBRBox(-20, f1 + 1.8, 0, 0.45, 3.6, 24, 'metal', 3.0, 'metal');
  ctx.addPBRBox(-14, f1 + 1.8, 12, 12, 3.6, 0.45, 'metal', 3.0, 'metal');
  ctx.addPBRBox(-14, f1 + 1.8, -12, 12, 3.6, 0.45, 'metal', 3.0, 'metal');
  ctx.addPBRBox(-14, f1 + 3.7, 0, 12.8, 0.35, 24.8, 'roof', 4.0, 'metal');

  ctx.destruction.addSoftWall('pk_ctrl_sw', -13.5, f1, 1.5, 7.6, 3.45, 0.22, 'x', 'pk_ctrl_sw_p', 0xbcc4cc);
  ctx.addTacticalDeskWithMonitors(-11.2, f1, -6.5, -Math.PI * 0.5);
  ctx.destruction.addDestructibleLight('lt_pk_ctrl', -13.0, f1 + 3.35, -4.5, 0x8ad8ff, 11.0, 17, 1.8);

  // Warehouse interior stairs up to Dispatch Control
  ctx.addStaircase(-17.8, 0.0, 10.2, 3.0, 3.8, 2.8, 16, 'metal');

  // --- 4. ELEVATED STEEL SKYBRIDGE CATWALK SPANNING CARGO BAY (Y = 3.8, X ∈ [-8, +10]) ---
  ctx.addPBRBox(1.0, f1 - 0.12, 0, 18.0, 0.24, 3.0, 'rust_metal', 2.4, 'metal');
  // Waist-high protective catwalk railings
  ctx.addPBRBox(1.0, f1 + 0.52, -1.42, 18.0, 1.04, 0.14, 'metal', 2.5, 'metal');
  ctx.addPBRBox(1.0, f1 + 0.52, 1.42, 18.0, 1.04, 0.14, 'metal', 2.5, 'metal');

  // --- 5. EAST CARGO HANGAR & CATWALK STAIRS (X ∈ [10, 20], Z ∈ [-10, +10]) ---
  ctx.addPBRBox(15, -0.04, 0, 10.2, 0.16, 20.2, 'concrete', 3.0, 'concrete', { castShadow: false });
  ctx.buildWallWithOpenings(10, 0, 0, 20, 3.8, 0.4, 'z', 'concrete', [
    { offset: -5.0, width: 3.2, bottom: 0, height: 2.9, barricade: true, portalId: 'pk_eh_w1' },
    { offset: 5.0, width: 3.2, bottom: 0, height: 2.9, barricade: true, portalId: 'pk_eh_w2' }
  ], 'pk_eh_w');
  ctx.buildWallWithOpenings(20, 0, 0, 20, 3.8, 0.4, 'z', 'concrete', [
    { offset: 0, width: 3.4, bottom: 0, height: 2.9, barricade: true, portalId: 'pk_eh_e' }
  ], 'pk_eh_e');
  ctx.addPBRBox(15, 1.9, 10, 10, 3.8, 0.4, 'concrete', 3.0, 'concrete');
  ctx.addPBRBox(15, 1.9, -10, 10, 3.8, 0.4, 'concrete', 3.0, 'concrete');

  // East Shed Roof Deck (walkable upper deck connected to Skybridge!)
  ctx.addPBRBox(15, f1 - 0.15, -5.0, 10.0, 0.3, 10.0, 'rust_metal', 3.0, 'metal', { castShadow: false });
  ctx.addPBRBox(12.8, f1 - 0.15, 5.0, 5.6, 0.3, 10.0, 'rust_metal', 3.0, 'metal', { castShadow: false });
  // East Stairs climbing onto Skybridge Deck
  ctx.addStaircase(17.5, 0.0, 8.8, 3.2, 3.8, 1.0, 16, 'metal');

  ctx.destruction.addSoftWall('pk_eh_sw', 15, 0, 0, 8.6, 3.65, 0.24, 'x', 'pk_eh_sw_p');
  ctx.destruction.addDestructibleLight('lt_pk_eh1', 15, 3.55, -4.5, 0xffe0aa, 10.0, 16, 1.6);
  ctx.destruction.addDestructibleLight('lt_pk_eh2', 15, 3.55, 4.5, 0xffe0aa, 10.0, 16, 1.6);

  // Armored Vehicles, Cargo Crates & Tall Industrial Floodlights
  ctx.addArmoredVan(-10.5, 0, 22.0, 0.35);
  ctx.addArmoredVan(11.0, 0, -22.5, Math.PI + 0.3);
  ctx.addFloodlightTower(-22, 18, 0, 0, 9.5, true, false);
  ctx.addFloodlightTower(22, -18, 0, 0, 9.5, true, true);
  ctx.addFloodlightTower(22, 18, 0, 0, 9.5, false, false);
  ctx.addFloodlightTower(-22, -18, 0, 0, 9.5, false, true);

  for (const [cx, cz] of [
    [-2.5, 19.0],
    [4.5, 20.5],
    [-4.0, -19.5],
    [3.5, -20.0],
    [14.5, -5.0],
    [-14.0, 5.5]
  ]) {
    ctx.addTacticalCrate(cx, 0, cz, 2.2, 1.3, 1.6);
  }

  // Harbor Cranes & Rain Streaks!
  ctx.addSurroundingBackdrop('harbor');
  ctx.addRainStreaks(1050, 72, 72, { minX: -20.2, maxX: -7.8, minZ: -12.2, maxZ: 12.2 });

  // --- 6. OBJECTIVES: DOMINATION / BOMB R6 / CTF ---
  ctx.registerDominationZone('A', 'HANGAR OUEST', 'RDC', new THREE.Vector3(-13.5, 0.04, -5.0), 3.8);
  ctx.registerDominationZone('B', 'CONTENEUR CENTRAL', 'COUR CARGO', new THREE.Vector3(0.0, 0.04, 0.0), 4.0);
  ctx.registerDominationZone('C', 'TOUR DISPATCH', '1ER ÉTAGE', new THREE.Vector3(-12.5, 3.84, -5.0), 3.6);

  ctx.registerBombSite('A', 'HANGAR EST', 'RDC', new THREE.Vector3(14.5, 0.0, -4.5), 3.8);
  ctx.registerBombSite('B', 'TOUR DISPATCH', '1ER ÉTAGE', new THREE.Vector3(-12.5, 3.8, -5.0), 3.8);

  ctx.registerCtfFlag('alpha', 'DRAPEAU ALPHA (QUAI SUD)', new THREE.Vector3(0, 0, 24.5));
  ctx.registerCtfFlag('bravo', 'DRAPEAU BRAVO (QUAI NORD)', new THREE.Vector3(0, 0, -24.5));

  ctx.registerHardpointSpot('hp_1', 'CONTENEUR CENTRAL', 'COUR CARGO', new THREE.Vector3(0.0, 0.04, 0.0), 4.2);
  ctx.registerHardpointSpot('hp_2', 'TOUR DISPATCH', '1ER ÉTAGE', new THREE.Vector3(-12.5, 3.84, -5.0), 3.8);
  ctx.registerHardpointSpot('hp_3', 'HANGAR EST', 'RDC', new THREE.Vector3(14.5, 0.04, -4.5), 4.0);
  ctx.registerHardpointSpot('hp_4', 'HANGAR OUEST', 'RDC', new THREE.Vector3(-13.5, 0.04, 5.0), 4.0);

  const rappelAnchors: RappelAnchor[] = [
    {
      id: 'pk_rap_1',
      label: 'BAIE CONTRÔLE DISPATCH (1ER)',
      bottomPos: new THREE.Vector3(-7.0, 0.0, -5.5),
      topPos: new THREE.Vector3(-7.0, 4.9, -5.5),
      wallNormal: new THREE.Vector3(1, 0, 0),
      entryPos: new THREE.Vector3(-9.8, 3.9, -5.5)
    },
    {
      id: 'pk_rap_2',
      label: 'BAIE CONTRÔLE SUD (1ER)',
      bottomPos: new THREE.Vector3(-7.0, 0.0, 6.0),
      topPos: new THREE.Vector3(-7.0, 4.9, 6.0),
      wallNormal: new THREE.Vector3(1, 0, 0),
      entryPos: new THREE.Vector3(-9.8, 3.9, 6.0)
    }
  ];
  for (const a of rappelAnchors) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.2, 6), ctx.mats.special.barricadeTape);
    rope.position.set(a.bottomPos.x - a.wallNormal.x * 0.55, 2.6, a.bottomPos.z);
    ctx.root.add(rope);
  }

  // --- 7. NAVGRAPH ---
  nav.addNode('s_spawn', 0, 0, 22, 'ext');
  nav.addNode('n_spawn', 0, 0, -22, 'ext');
  nav.addNode('yard_s', 0, 0, 12, 'ext');
  nav.addNode('yard_n', 0, 0, -12, 'ext');
  nav.addNode('yard_c', 0, 0, 0, 'ext', 'B');
  nav.addNode('yard_sw', -6, 0, 15, 'ext');
  nav.addNode('yard_se', 6, 0, 15, 'ext');
  nav.addNode('yard_nw', -6, 0, -15, 'ext');
  nav.addNode('yard_ne', 6, 0, -15, 'ext');
  nav.addNode('wh_n', -13.5, 0, -5.5, 'ground', 'A');
  nav.addNode('wh_s', -13.5, 0, 5.5, 'ground');
  nav.addNode('wh_st_bot', -17.8, 0, 10.5, 'ground');
  nav.addNode('ctrl_s', -12.5, 3.8, 5.5, 'first');
  nav.addNode('ctrl_n', -12.5, 3.8, -5.0, 'first', 'C');
  nav.addNode('bridge_mid', 1.0, 3.8, 0, 'first');
  nav.addNode('eh_deck', 13.0, 3.8, 0, 'first');
  nav.addNode('eh_st_bot', 17.5, 0, 9.0, 'ground');
  nav.addNode('eh_s', 14.5, 0, 5.0, 'ground');
  nav.addNode('eh_n', 14.5, 0, -5.0, 'ground');

  nav.connect('s_spawn', 'yard_sw');
  nav.connect('s_spawn', 'yard_se');
  nav.connect('s_spawn', 'yard_s');
  nav.connect('n_spawn', 'yard_nw');
  nav.connect('n_spawn', 'yard_ne');
  nav.connect('n_spawn', 'yard_n');
  nav.connect('yard_s', 'yard_c');
  nav.connect('yard_n', 'yard_c');
  nav.connect('yard_sw', 'wh_s');
  nav.connect('yard_nw', 'wh_n');
  nav.connect('yard_c', 'wh_s');
  nav.connect('yard_c', 'wh_n');
  nav.connect('yard_c', 'eh_s');
  nav.connect('yard_c', 'eh_n');
  nav.connect('yard_se', 'eh_s');
  nav.connect('yard_ne', 'eh_n');
  nav.connect('wh_s', 'wh_st_bot');
  nav.connect('wh_s', 'wh_n', 'pk_sw_mid');
  nav.connect('wh_st_bot', 'ctrl_s');
  nav.connect('ctrl_s', 'ctrl_n');
  nav.connect('ctrl_s', 'bridge_mid');
  nav.connect('ctrl_n', 'bridge_mid');
  nav.connect('bridge_mid', 'eh_deck');
  nav.connect('eh_deck', 'eh_st_bot');
  nav.connect('eh_st_bot', 'eh_s');
  nav.connect('eh_s', 'eh_n', 'pk_eh_sw_p');
  nav.connect('ctrl_n', 'wh_n', 'pk_hatch', true);

  // --- v5.3 Atmospheric polish: organic harbor rain puddles, subtle downlight shafts & instanced bollards ---
  ctx.addWetPuddle(0.0, 0.0, 12.0, 4.6, 2.9);
  ctx.addWetPuddle(1.5, 0.0, -4.5, 4.0, 2.5);
  ctx.addWetPuddle(-6.0, 0.0, -14.0, 3.8, 2.7);
  ctx.addWetPuddle(10.0, 0.0, 8.5, 3.2, 2.4);
  ctx.addVolumetricShaft(-13.0, 3.6, -5.0, 1.0, 4.2, 7.2, 0x7dd3fc, 0.14);
  ctx.addVolumetricShaft(14.0, 3.6, 2.0, 1.1, 4.4, 7.2, 0xffa857, 0.13);
  ctx.addGroundDetails({
    areaX: 28,
    areaZ: 26,
    seed: 404,
    snowy: false,
    hazardStrips: [
      [-12.5, 0.0, 12.0, 4.6, 1.2],
      [12.5, 0.0, 12.0, 4.6, 1.2]
    ]
  });
  ctx.addInstancedBoxes(
    [
      { pos: [-18, 0.5, 16], scale: [0.36, 1.0, 0.36] },
      { pos: [-14, 0.5, 16], scale: [0.36, 1.0, 0.36] },
      { pos: [14, 0.5, 16], scale: [0.36, 1.0, 0.36] },
      { pos: [18, 0.5, 16], scale: [0.36, 1.0, 0.36] },
      { pos: [-18, 0.5, -16], scale: [0.36, 1.0, 0.36] },
      { pos: [18, 0.5, -16], scale: [0.36, 1.0, 0.36] }
    ],
    ctx.mats.getPBR('rust_metal', 1, 1),
    true
  );

  return {
    rappelAnchors,
    spawns: {
      alpha: [
        new THREE.Vector3(-4.0, 0.1, 27.0),
        new THREE.Vector3(4.0, 0.1, 27.0),
        new THREE.Vector3(-12.0, 0.1, 26.0),
        new THREE.Vector3(12.0, 0.1, 26.0),
        new THREE.Vector3(0.0, 0.1, 29.0)
      ],
      bravo: [
        new THREE.Vector3(-4.0, 0.1, -27.0),
        new THREE.Vector3(4.0, 0.1, -27.0),
        new THREE.Vector3(-12.0, 0.1, -26.0),
        new THREE.Vector3(12.0, 0.1, -26.0),
        new THREE.Vector3(0.0, 0.1, -29.0)
      ]
    },
    bombDefenseSpawns: [
      new THREE.Vector3(-12.5, 3.9, -4.0),
      new THREE.Vector3(-13.0, 0.1, -5.0),
      new THREE.Vector3(14.5, 0.1, -4.0),
      new THREE.Vector3(14.0, 0.1, 4.0),
      new THREE.Vector3(1.0, 3.9, 0.0)
    ],
    flybyRadius: 36,
    flybyHeight: 13.5
  };
}
