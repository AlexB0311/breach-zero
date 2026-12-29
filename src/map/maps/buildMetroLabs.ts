import * as THREE from 'three';
import { MapContext, MapBuildOutput } from '../MapProps';
import { NavGraph } from '../NavGraph';
import { RappelAnchor } from '../../types';

/**
 * METRO // LABS — Underground Transit Terminal × High-Tech Bio-Containment Wing!
 * - Lower Level (Y = 0.0):
 *   * Central Subway Tracks with TWO Walk-Through Subway Train Cars & shattering windows!
 *   * West Terrazzo Boarding Platform & Ticket Gates
 *   * East Cleanroom Bio-Lab with White Lab Tiles, 4 Glowing Cyan Bio-Tanks & Destructible Cleanroom Walls
 * - Upper Level (Y = 4.2):
 *   * Glazed Overhead Ticket Concourse & Control Room spanning directly above both trains + 2 Floor Hatches!
 */
export function buildMetroLabs(ctx: MapContext, nav: NavGraph): MapBuildOutput {
  ctx.radarRects = [{ x: -20, z: -22, w: 40, d: 44 }];

  // --- 1. SUBTERRANEAN TERMINAL FLOOR & TUNNEL WALLS ---
  // Track bed (center X ∈ [-8, +8])
  ctx.addPBRBox(0, -0.2, 0, 16.0, 0.4, 58.0, 'painted_concrete', 4.5, 'concrete', { color: 0x262c34, castShadow: false });
  // West Terrazzo Platform (X ∈ [-20, -8])
  ctx.addPBRBox(-14.0, -0.15, 0, 12.0, 0.3, 58.0, 'terrazzo', 3.4, 'concrete', { castShadow: false });
  // East Bio-Lab White Tile Wing (X ∈ [+8, +20])
  ctx.addPBRBox(14.0, -0.15, 0, 12.0, 0.3, 58.0, 'lab_tile', 2.8, 'concrete', { castShadow: false });

  // Yellow safety strips along platform edges
  ctx.addStaticBox(-8.2, 0.015, 0, 0.35, 0.02, 54.0, ctx.mats.special.barricadeTape, 'concrete', false, false);
  ctx.addStaticBox(8.2, 0.015, 0, 0.35, 0.02, 54.0, ctx.mats.special.barricadeTape, 'concrete', false, false);

  // Steel rails under trains
  for (const rx of [-4.6, -3.0, 3.0, 4.6]) {
    ctx.addStaticBox(rx, 0.03, 0, 0.14, 0.08, 56.0, ctx.mats.special.gunMetal, 'metal', false, false);
  }

  // Enclosing Subterranean Concrete Terminal Walls & Vaulted Ceiling (Y = 8.8)
  ctx.addPBRBox(0, 4.4, 29, 41, 9.0, 0.8, 'painted_concrete', 4.0, 'concrete');
  ctx.addPBRBox(0, 4.4, -29, 41, 9.0, 0.8, 'painted_concrete', 4.0, 'concrete');
  ctx.addPBRBox(-20.2, 4.4, 0, 0.8, 9.0, 58, 'painted_concrete', 4.0, 'concrete');
  ctx.addPBRBox(20.2, 4.4, 0, 0.8, 9.0, 58, 'lab_tile', 3.5, 'concrete');
  ctx.addPBRBox(0, 8.95, 0, 41.2, 0.5, 58.4, 'concrete', 5.0, 'concrete', { color: 0x1b222c, castShadow: false });

  // Curved Vaulted Concrete Subway Tunnel Arch Ribs overhead (replaces flat rectangular beams!)
  for (const za of [-20, -10, 0, 10, 20]) {
    ctx.addTunnelArchRib(za, 40.0, 4.7);
  }

  // --- 2. TWIN WALK-THROUGH SUBWAY TRAIN CARS ON CENTRAL TRACKS ---
  ctx.addSubwayCar(-3.8, 0.0, -1.0, 17.5, 0x0ea5e9, 'mt_tr_w');
  ctx.addSubwayCar(3.8, 0.0, 1.5, 17.5, 0xf97316, 'mt_tr_e');

  // --- 3. EAST BIO-CONTAINMENT LAB WING (X ∈ [8.5, 20], Z ∈ [-15, +15]) ---
  ctx.buildWallWithOpenings(8.6, 0, 0, 30, 4.2, 0.45, 'z', 'lab_tile', [
    { offset: -9.5, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'mt_lab_n' },
    { offset: 0.0, width: 4.8, bottom: 0.9, height: 2.2, glass: true },
    { offset: 9.5, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'mt_lab_s' }
  ], 'mt_lab_wall');

  // Micro-destructible Bio-Lab Cleanroom Soft Partitions
  ctx.destruction.addSoftWall('mt_lab_sw1', 14.2, 0, -4.5, 8.2, 4.0, 0.24, 'x', 'p_mt_lab_sw1', 0xd6e2ec);
  ctx.destruction.addSoftWall('mt_lab_sw2', 14.2, 0, 4.5, 8.2, 4.0, 0.24, 'x', 'p_mt_lab_sw2', 0xd6e2ec);

  // 4 Glowing Cyan Bio-Containment Cylinders + Lab Monitoring Station!
  ctx.addBioTank(11.8, 0, -1.8, 3.4);
  ctx.addBioTank(11.8, 0, 1.8, 3.4);
  ctx.addBioTank(17.2, 0, -9.5, 3.4);
  ctx.addBioTank(17.2, 0, 9.5, 3.4);
  ctx.addTacticalDeskWithMonitors(16.6, 0, 0, -Math.PI * 0.5);

  // --- 4. WEST BOARDING PLATFORM & TICKET KIOSKS (X ∈ [-20, -8.5]) ---
  ctx.destruction.addSoftWall('mt_plat_sw1', -14.0, 0, -6.5, 7.6, 4.0, 0.24, 'x', 'p_mt_plat_sw1', 0x9aa6b2);
  ctx.destruction.addSoftWall('mt_plat_sw2', -14.0, 0, 6.5, 7.6, 4.0, 0.24, 'x', 'p_mt_plat_sw2', 0x9aa6b2);

  // Cylindrical Platform Columns & Sloped Jersey Concrete Barriers
  for (const zp of [-14, -4, 4, 14]) {
    ctx.addColumn(-10.5, 0.0, zp, 0.38, 4.2, 'painted_concrete', 'concrete');
  }
  ctx.addSofa(-14.2, 0, 0.0, 0);
  for (const [bx, bz, len, axis] of [
    [-12.5, 16.5, 3.6, 'x'],
    [12.5, 16.5, 3.6, 'x'],
    [-12.5, -16.5, 3.6, 'x'],
    [12.5, -16.5, 3.6, 'x'],
    [0.0, 15.5, 4.4, 'x'],
    [0.0, -15.5, 4.4, 'x']
  ] as [number, number, number, 'x' | 'z'][]) {
    ctx.addJerseyBarrier(bx, 0, bz, len, axis);
  }

  // --- 5. UPPER LEVEL — OVERHEAD TICKET CONCOURSE & CONTROL DECK (Y = 4.2) ---
  const f1 = 4.2;
  // Wide central bridge spanning over BOTH subway trains (Z ∈ [-6.5, +6.5], X ∈ [-20, +20])
  // Cutouts:
  // 1. West Stairs: X ∈ [-19.4, -15.4], Z ∈ [5.5, 14.5]
  // 2. East Stairs: X ∈ [15.4, 19.4], Z ∈ [-14.5, -5.5]
  // 3. West Hatch: (-12.5, 0) & East Bio-Lab Hatch: (13.5, 0)
  ctx.addPBRBox(0.0, f1 - 0.15, 0.0, 21.0, 0.3, 13.0, 'terrazzo', 3.4, 'concrete', { castShadow: false });
  // West wing around West Hatch (-13.6..-11.4, -1.1..+1.1)
  ctx.addPBRBox(-16.8, f1 - 0.15, 0.0, 6.4, 0.3, 13.0, 'terrazzo', 3.4, 'concrete', { castShadow: false });
  ctx.addPBRBox(-12.5, f1 - 0.15, -3.8, 2.2, 0.3, 5.4, 'terrazzo', 3.4, 'concrete', { castShadow: false });
  ctx.addPBRBox(-12.5, f1 - 0.15, 3.8, 2.2, 0.3, 5.4, 'terrazzo', 3.4, 'concrete', { castShadow: false });
  ctx.addPBRBox(-10.95, f1 - 0.15, 0.0, 0.9, 0.3, 13.0, 'terrazzo', 3.4, 'concrete', { castShadow: false });
  ctx.destruction.addFloorHatch('hatch_mt_west', -12.5, f1 - 0.15, 0.0, 2.15, 2.15, 'p_mt_hatch_w');

  // East wing around Lab Hatch (12.4..14.6, -1.1..+1.1)
  ctx.addPBRBox(17.3, f1 - 0.15, 0.0, 5.4, 0.3, 13.0, 'lab_tile', 3.0, 'concrete', { castShadow: false });
  ctx.addPBRBox(13.5, f1 - 0.15, -3.8, 2.2, 0.3, 5.4, 'lab_tile', 3.0, 'concrete', { castShadow: false });
  ctx.addPBRBox(13.5, f1 - 0.15, 3.8, 2.2, 0.3, 5.4, 'lab_tile', 3.0, 'concrete', { castShadow: false });
  ctx.addPBRBox(11.45, f1 - 0.15, 0.0, 1.9, 0.3, 13.0, 'lab_tile', 3.0, 'concrete', { castShadow: false });
  ctx.destruction.addFloorHatch('hatch_mt_lab', 13.5, f1 - 0.15, 0.0, 2.15, 2.15, 'p_mt_hatch_e');

  // Panoramic Shattering Glass Balustrades on North & South edge of the Concourse Bridge!
  ctx.destruction.addGlassPane('mt_br_gn1', -4.5, f1, -6.4, 8.2, 1.2, 'x');
  ctx.destruction.addGlassPane('mt_br_gn2', 4.5, f1, -6.4, 8.2, 1.2, 'x');
  ctx.destruction.addGlassPane('mt_br_gs1', -4.5, f1, 6.4, 8.2, 1.2, 'x');
  ctx.destruction.addGlassPane('mt_br_gs2', 4.5, f1, 6.4, 8.2, 1.2, 'x');

  // Upper Concourse Control Booth Soft Walls + Tactical Command Desk
  ctx.destruction.addSoftWall('mt_ctrl_sw_w', -5.5, f1, 0.0, 7.6, 3.9, 0.22, 'z', 'p_mt_ctrl_w', 0xbcc7d4);
  ctx.destruction.addSoftWall('mt_ctrl_sw_e', 5.5, f1, 0.0, 7.6, 3.9, 0.22, 'z', 'p_mt_ctrl_e', 0xbcc7d4);
  ctx.addTacticalDeskWithMonitors(0.0, f1, -3.5, 0);
  ctx.addTacticalCrate(0.0, f1, 3.5, 3.6, 1.1, 1.2);

  // Wide Transit Escalator-Style Staircases connecting Lower <-> Upper Concourse!
  ctx.addStaircase(-17.4, 0.0, 14.5, 3.4, 4.2, 6.2, 18, 'metal');
  ctx.addStaircase(17.4, 0.0, -14.5, 3.4, 4.2, -6.2, 18, 'metal');

  // --- 6. SUBWAY & BIO-LAB DESTRUCTIBLE FLUORESCENT LIGHTING ---
  ctx.destruction.addDestructibleLight('lt_mt_c1', 0, 8.2, -16, 0xd4ecff, 12.0, 22, 2.4);
  ctx.destruction.addDestructibleLight('lt_mt_c2', 0, 8.2, 16, 0xd4ecff, 12.0, 22, 2.4);
  ctx.destruction.addDestructibleLight('lt_mt_br', 0, 8.2, 0, 0xffe4b8, 12.5, 22, 2.4);
  ctx.destruction.addDestructibleLight('lt_mt_w1', -14, 3.9, -12, 0xcbe8ff, 10.0, 18, 2.0);
  ctx.destruction.addDestructibleLight('lt_mt_w2', -14, 3.9, 12, 0xcbe8ff, 10.0, 18, 2.0);
  ctx.destruction.addDestructibleLight('lt_mt_e1', 14, 3.9, 0, 0x8ef3ff, 11.5, 19, 2.2);
  ctx.destruction.addDestructibleLight('lt_mt_e2', 14, 3.9, -12, 0xd8f8ff, 10.0, 18, 2.0);
  ctx.destruction.addDestructibleLight('lt_mt_e3', 14, 3.9, 12, 0xd8f8ff, 10.0, 18, 2.0);

  // Dark underground shell backdrop
  ctx.addSurroundingBackdrop('metro');

  // --- 7. OBJECTIVES: DOMINATION / BOMB / CTF / HARDPOINT ---
  ctx.registerDominationZone('A', 'QUAI OUEST', 'NIVEAU 0', new THREE.Vector3(-14.0, 0.04, 0.0), 4.0);
  ctx.registerDominationZone('B', 'LABO BIO-CONFINEMENT', 'NIVEAU 0 EST', new THREE.Vector3(14.0, 0.04, 0.0), 4.2);
  ctx.registerDominationZone('C', 'PASSERELLE CONTRÔLE', 'NIVEAU +1', new THREE.Vector3(0.0, 4.24, 0.0), 4.2);

  ctx.registerBombSite('A', 'LABO BIO-CONFINEMENT', 'NIVEAU 0 EST', new THREE.Vector3(14.0, 0.0, 0.0), 4.2);
  ctx.registerBombSite('B', 'SALLE CONTRÔLE MÉTRO', 'NIVEAU +1', new THREE.Vector3(0.0, 4.2, 0.0), 4.2);

  ctx.registerCtfFlag('alpha', 'DRAPEAU ALPHA (TERMINAL SUD)', new THREE.Vector3(0, 0, 21.5));
  ctx.registerCtfFlag('bravo', 'DRAPEAU BRAVO (TERMINAL NORD)', new THREE.Vector3(0, 0, -21.5));

  ctx.registerHardpointSpot('hp_1', 'PASSERELLE CONTRÔLE', 'NIVEAU +1', new THREE.Vector3(0.0, 4.24, 0.0), 4.4);
  ctx.registerHardpointSpot('hp_2', 'LABO BIO-CONFINEMENT', 'NIVEAU 0 EST', new THREE.Vector3(14.0, 0.04, 0.0), 4.2);
  ctx.registerHardpointSpot('hp_3', 'QUAI OUEST', 'NIVEAU 0 OUEST', new THREE.Vector3(-14.0, 0.04, 0.0), 4.2);
  ctx.registerHardpointSpot('hp_4', 'VOIE CENTRALE RAMES', 'NIVEAU 0', new THREE.Vector3(0.0, 0.04, 12.5), 4.2);

  const rappelAnchors: RappelAnchor[] = [
    {
      id: 'mt_rap_s',
      label: 'PASSERELLE SUD (NIVEAU +1)',
      bottomPos: new THREE.Vector3(0.0, 0.0, 7.2),
      topPos: new THREE.Vector3(0.0, 5.1, 7.2),
      wallNormal: new THREE.Vector3(0, 0, 1),
      entryPos: new THREE.Vector3(0.0, 4.3, 4.5)
    },
    {
      id: 'mt_rap_n',
      label: 'PASSERELLE NORD (NIVEAU +1)',
      bottomPos: new THREE.Vector3(0.0, 0.0, -7.2),
      topPos: new THREE.Vector3(0.0, 5.1, -7.2),
      wallNormal: new THREE.Vector3(0, 0, -1),
      entryPos: new THREE.Vector3(0.0, 4.3, -4.5)
    }
  ];
  for (const a of rappelAnchors) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.2, 6), ctx.mats.special.barricadeTape);
    rope.position.set(a.bottomPos.x, 2.6, a.bottomPos.z - a.wallNormal.z * 0.55);
    ctx.root.add(rope);
  }

  // --- 8. NAVGRAPH ---
  nav.addNode('s_hub', 0, 0, 21.5, 'ground');
  nav.addNode('n_hub', 0, 0, -21.5, 'ground');
  nav.addNode('s_w', -14, 0, 19, 'ground');
  nav.addNode('s_e', 14, 0, 19, 'ground');
  nav.addNode('n_w', -14, 0, -19, 'ground');
  nav.addNode('n_e', 14, 0, -19, 'ground');

  nav.addNode('tr_mid_s', 0, 0, 12.5, 'ground');
  nav.addNode('tr_mid_n', 0, 0, -12.5, 'ground');
  nav.addNode('tr_w_in', -3.8, 0, -1.0, 'ground');
  nav.addNode('tr_e_in', 3.8, 0, 1.5, 'ground');

  nav.addNode('plat_s', -14, 0, 10, 'ground');
  nav.addNode('plat_c', -14, 0, 0, 'ground', 'A');
  nav.addNode('plat_n', -14, 0, -10, 'ground');
  nav.addNode('st_w_bot', -17.4, 0, 15.5, 'ground');

  nav.addNode('lab_s', 14, 0, 10, 'ground');
  nav.addNode('lab_c', 14, 0, 0, 'ground', 'B');
  nav.addNode('lab_n', 14, 0, -10, 'ground');
  nav.addNode('st_e_bot', 17.4, 0, -15.5, 'ground');

  nav.addNode('up_w', -15.5, 4.2, 4.5, 'first');
  nav.addNode('up_c', 0, 4.2, 0, 'first', 'C');
  nav.addNode('up_e', 15.5, 4.2, -4.5, 'first');

  nav.connect('s_hub', 's_w');
  nav.connect('s_hub', 's_e');
  nav.connect('s_hub', 'tr_mid_s');
  nav.connect('n_hub', 'n_w');
  nav.connect('n_hub', 'n_e');
  nav.connect('n_hub', 'tr_mid_n');

  nav.connect('s_w', 'st_w_bot');
  nav.connect('s_w', 'plat_s');
  nav.connect('n_w', 'plat_n');
  nav.connect('plat_s', 'plat_c', 'p_mt_plat_sw2');
  nav.connect('plat_n', 'plat_c', 'p_mt_plat_sw1');
  nav.connect('plat_s', 'tr_mid_s');
  nav.connect('plat_n', 'tr_mid_n');
  nav.connect('plat_c', 'tr_w_in');
  nav.connect('tr_w_in', 'tr_e_in');
  nav.connect('tr_w_in', 'tr_mid_s');
  nav.connect('tr_w_in', 'tr_mid_n');
  nav.connect('tr_e_in', 'tr_mid_s');
  nav.connect('tr_e_in', 'tr_mid_n');

  nav.connect('s_e', 'lab_s');
  nav.connect('n_e', 'st_e_bot');
  nav.connect('n_e', 'lab_n');
  nav.connect('lab_s', 'tr_mid_s');
  nav.connect('lab_n', 'tr_mid_n');
  nav.connect('lab_s', 'lab_c', 'p_mt_lab_sw2');
  nav.connect('lab_n', 'lab_c', 'p_mt_lab_sw1');

  nav.connect('st_w_bot', 'up_w');
  nav.connect('st_e_bot', 'up_e');
  nav.connect('up_w', 'up_c');
  nav.connect('up_e', 'up_c');
  nav.connect('up_w', 'plat_c', 'p_mt_hatch_w', true);
  nav.connect('up_e', 'lab_c', 'p_mt_hatch_e', true);

  // --- v5.3 Atmospheric polish: reflective underground wet puddles, cyan bio-lab volumetric shafts & spores ---
  ctx.addWetPuddle(-9.0, 0.0, 8.5, 2.6, 1.9);
  ctx.addWetPuddle(-11.2, 0.0, -7.8, 3.1, 2.0);
  ctx.addWetPuddle(2.2, 0.0, 12.2, 2.8, 1.6);
  ctx.addWetPuddle(13.5, 0.0, -2.5, 2.4, 2.2);
  ctx.addVolumetricShaft(14.0, 2.9, 0.0, 1.1, 3.6, 5.8, 0x38bdf8, 0.15);
  ctx.addVolumetricShaft(-12.5, 2.8, 0.0, 1.0, 3.4, 5.6, 0x7dd3fc, 0.13);
  ctx.addAmbientMotes(65, 36, 40, 0.4, 4.0, 0x67e8f9, 0.15, 0.34);

  return {
    rappelAnchors,
    spawns: {
      alpha: [
        new THREE.Vector3(-4.0, 0.1, 24.5),
        new THREE.Vector3(4.0, 0.1, 24.5),
        new THREE.Vector3(-14.0, 0.1, 24.0),
        new THREE.Vector3(14.0, 0.1, 24.0),
        new THREE.Vector3(0.0, 0.1, 26.0)
      ],
      bravo: [
        new THREE.Vector3(-4.0, 0.1, -24.5),
        new THREE.Vector3(4.0, 0.1, -24.5),
        new THREE.Vector3(-14.0, 0.1, -24.0),
        new THREE.Vector3(14.0, 0.1, -24.0),
        new THREE.Vector3(0.0, 0.1, -26.0)
      ]
    },
    bombDefenseSpawns: [
      new THREE.Vector3(14.0, 0.1, 1.5),
      new THREE.Vector3(14.0, 0.1, -7.5),
      new THREE.Vector3(0.0, 4.3, 1.5),
      new THREE.Vector3(-12.0, 4.3, 0.0),
      new THREE.Vector3(-13.5, 0.1, 0.0)
    ],
    flybyRadius: 21,
    flybyHeight: 6.4
  };
}
