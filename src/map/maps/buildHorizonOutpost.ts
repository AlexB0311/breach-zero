import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MapContext, MapBuildOutput } from '../MapProps';
import { NavGraph } from '../NavGraph';
import { RappelAnchor } from '../../types';

/**
 * HORIZON // OUTPOST — Large-Scale 108m × 92m Tactical Military Base & Helipad
 * 3 distinct combat lanes (West Hangar, Central Helipad + Control Tower, East Barracks & Fuel Yard)
 * + elevated catwalks, sniper tower, armored vehicles, and multi-room destructible CQB interiors!
 */
export function buildHorizonOutpost(ctx: MapContext, nav: NavGraph): MapBuildOutput {
  ctx.radarRects = [
    { x: -34, z: -26, w: 22, d: 24 }, // West Hangar
    { x: 10, z: -26, w: 22, d: 20 },  // East Command / Control Tower
    { x: -16, z: 12, w: 32, d: 16 },  // South Barracks
    { x: -10, z: -10, w: 20, d: 20 }  // Central Helipad Plaza
  ];

  // --- 1. MASSIVE TACTICAL COMPOUND GROUNDS (108m × 92m) ---
  ctx.addPBRBox(0, -0.2, 0, 108, 0.4, 92, 'asphalt', 5.2, 'asphalt', { castShadow: false });

  // Reinforced concrete perimeter security walls
  ctx.addPBRBox(0, 2.5, 45.5, 108, 5.0, 0.9, 'concrete', 4.5, 'concrete');
  ctx.addPBRBox(0, 2.5, -45.5, 108, 5.0, 0.9, 'concrete', 4.5, 'concrete');
  ctx.addPBRBox(-53.5, 2.5, 0, 0.9, 5.0, 91, 'concrete', 4.5, 'concrete');
  ctx.addPBRBox(53.5, 2.5, 0, 0.9, 5.0, 91, 'concrete', 4.5, 'concrete');

  // --- 2. CENTRAL HELIPAD PLAZA & TACTICAL HELICOPTER (X: -10..+10, Z: -10..+10) ---
  ctx.addPBRBox(0, 0.04, 0, 18, 0.12, 18, 'concrete', 3.5, 'concrete', { castShadow: false });
  // Helipad yellow-amber perimeter ring + "H" markings
  const padMat = new THREE.MeshBasicMaterial({ color: 0xe5a93b });
  const ringGeo = new THREE.RingGeometry(6.8, 7.25, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const padRing = new THREE.Mesh(ringGeo, padMat);
  padRing.position.set(0, 0.12, 0);
  ctx.root.add(padRing);
  for (const [hx, hz, hw, hd] of [
    [-1.8, 0, 0.55, 4.4],
    [1.8, 0, 0.55, 4.4],
    [0, 0, 3.6, 0.55]
  ]) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(hw, hd), padMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(hx, 0.125, hz);
    ctx.root.add(bar);
  }

  // Sculpted Tactical Transport Helicopter on the Helipad (provides dynamic central cover!)
  const heliGrp = new THREE.Group();
  heliGrp.position.set(0, 0.1, 0);
  heliGrp.rotation.y = 0.42;
  ctx.root.add(heliGrp);
  const hullMat = ctx.mats.getPBR('metal', 2, 1, { color: 0x262f3a, roughness: 0.48, metalness: 0.65 });
  const glassMat = ctx.mats.special.glass;

  const fuselage = new THREE.Mesh(new RoundedBoxGeometry(2.5, 1.9, 6.4, 3, 0.36), hullMat);
  fuselage.position.set(0, 1.45, 0);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  heliGrp.add(fuselage);

  const cockpit = new THREE.Mesh(new RoundedBoxGeometry(2.1, 1.1, 1.7, 2, 0.28), glassMat);
  cockpit.position.set(0, 1.62, 3.05);
  heliGrp.add(cockpit);

  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.46, 5.2, 12), hullMat);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 1.72, -5.2);
  heliGrp.add(tailBoom);

  const tailFin = new THREE.Mesh(new RoundedBoxGeometry(0.18, 1.65, 1.1, 2, 0.04), hullMat);
  tailFin.position.set(0, 2.35, -7.5);
  heliGrp.add(tailFin);

  for (const sx of [-1.25, 1.25]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.4, 8), ctx.mats.special.gunMetal);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.16, 0.1);
    heliGrp.add(skid);
  }

  const rotorHub = new THREE.Group();
  rotorHub.position.set(0, 2.75, 0.2);
  heliGrp.add(rotorHub);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 5.4), ctx.mats.special.gunPolymer);
    blade.rotation.y = (i * Math.PI) / 2;
    blade.position.set(Math.sin(blade.rotation.y) * 2.7, 0, Math.cos(blade.rotation.y) * 2.7);
    rotorHub.add(blade);
  }
  ctx.animCallbacks.push((nowSec) => {
    rotorHub.rotation.y = nowSec * 1.4;
  });
  ctx.physics.addStaticBox(0, 1.3, 0, 3.2, 2.4, 6.2);
  ctx.staticMeshes.push(fuselage);

  // Protective sandbag / Jersey barrier perimeter around helipad
  ctx.addJerseyBarrier(-11.5, 0, -5.5, 4.4, 'z');
  ctx.addJerseyBarrier(-11.5, 0, 5.5, 4.4, 'z');
  ctx.addJerseyBarrier(11.5, 0, -5.5, 4.4, 'z');
  ctx.addJerseyBarrier(11.5, 0, 5.5, 4.4, 'z');
  ctx.addJerseyBarrier(-5.5, 0, 11.2, 4.2, 'x');
  ctx.addJerseyBarrier(5.5, 0, -11.2, 4.2, 'x');

  // --- 3. WEST AIRCRAFT HANGAR (2-STORY WITH CATWALK: X: -36..-14, Z: -26..-2) ---
  ctx.addPBRBox(-25, 0.03, -14, 22, 0.12, 24, 'concrete', 3.6, 'concrete', { castShadow: false });
  // South & North Hangar walls with wide breachable doors
  ctx.buildWallWithOpenings(-25, 0, -2, 22, 7.6, 0.55, 'x', 'metal', [
    { offset: 0, width: 6.4, bottom: 0, height: 3.6, barricade: true, isGarage: true, portalId: 'ho_hangar_s' },
    { offset: -7.5, width: 2.6, bottom: 0, height: 2.8, barricade: true, portalId: 'ho_hangar_sw' }
  ], 'ho_hg_s');
  ctx.buildWallWithOpenings(-25, 0, -26, 22, 7.6, 0.55, 'x', 'metal', [
    { offset: 0, width: 6.4, bottom: 0, height: 3.6, barricade: true, isGarage: true, portalId: 'ho_hangar_n' }
  ], 'ho_hg_n');
  ctx.buildWallWithOpenings(-36, 0, -14, 24, 7.6, 0.55, 'z', 'metal', [
    { offset: 0, width: 3.2, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_hangar_w' }
  ], 'ho_hg_w');
  ctx.buildWallWithOpenings(-14, 0, -14, 24, 7.6, 0.55, 'z', 'metal', [
    { offset: -5.5, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_hangar_e1' },
    { offset: 5.5, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_hangar_e2' },
    { offset: 0, width: 5.2, bottom: 4.3, height: 2.2, glass: true }
  ], 'ho_hg_e');
  // Hangar roof
  ctx.addPBRBox(-25, 7.75, -14, 23, 0.35, 25, 'roof', 4.5, 'metal', { castShadow: false });
  // Elevated steel catwalk inside Hangar (Y = 3.8)
  ctx.addPBRBox(-17.2, 3.7, -14, 5.8, 0.24, 22, 'metal', 2.4, 'metal');
  ctx.addStaircase(-21.2, 0, -23.5, 2.6, 3.8, -17.3, 14, 'metal', 'z');
  // Destructible office soft wall inside Hangar
  ctx.destruction.addSoftWall('ho_hg_sw1', -26.5, 0, -14, 9.5, 3.6, 0.24, 'x', 'p_ho_hg_sw1');
  ctx.addArmoredVan(-28.5, 0, -8.5, 0.12);
  ctx.addTacticalCrate(-22.5, 0, -18.5, 2.6, 1.35, 1.8);
  ctx.addTacticalCrate(-30.0, 0, -20.0, 2.4, 1.4, 2.2);
  ctx.destruction.addDestructibleLight('lt_ho_hg1', -25, 7.2, -9, 0xd8ecff, 12, 22, 2.2);
  ctx.destruction.addDestructibleLight('lt_ho_hg2', -25, 7.2, -19, 0xffe4b8, 12, 22, 2.2);

  // --- 4. EAST COMMAND & RADAR CONTROL TOWER (2-STORY: X: 14..34, Z: -26..-6) ---
  ctx.addPBRBox(24, 0.03, -16, 20, 0.12, 20, 'tile', 3.0, 'concrete', { castShadow: false });
  ctx.buildWallWithOpenings(24, 0, -6, 20, 4.0, 0.55, 'x', 'painted_concrete', [
    { offset: -4.5, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_twr_s' },
    { offset: 4.5, width: 3.2, bottom: 0.9, height: 2.1, glass: true, barricade: true }
  ], 'ho_twr_s');
  ctx.buildWallWithOpenings(24, 0, -26, 20, 4.0, 0.55, 'x', 'painted_concrete', [
    { offset: 0, width: 3.0, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_twr_n' }
  ], 'ho_twr_n');
  ctx.buildWallWithOpenings(14, 0, -16, 20, 4.0, 0.55, 'z', 'painted_concrete', [
    { offset: 0, width: 3.2, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_twr_w' }
  ], 'ho_twr_w');
  ctx.buildWallWithOpenings(34, 0, -16, 20, 4.0, 0.55, 'z', 'painted_concrete', [
    { offset: -4.0, width: 2.8, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_twr_e' }
  ], 'ho_twr_e');

  // 2nd Floor Control Deck (Y = 4.0) with panoramic shatterable glass overlooking Helipad
  const f1 = 4.0;
  ctx.addPBRBox(24, f1 - 0.15, -16, 20, 0.3, 20, 'concrete', 3.2, 'concrete', { castShadow: false });
  ctx.buildWallWithOpenings(14, f1, -16, 20, 3.8, 0.45, 'z', 'painted_concrete', [
    { offset: -4.5, width: 5.5, bottom: 0.95, height: 2.1, glass: true },
    { offset: 4.5, width: 5.5, bottom: 0.95, height: 2.1, glass: true }
  ], 'ho_twr_f1_w');
  ctx.buildWallWithOpenings(24, f1, -6, 20, 3.8, 0.45, 'x', 'painted_concrete', [
    { offset: 0, width: 7.0, bottom: 0.95, height: 2.1, glass: true }
  ], 'ho_twr_f1_s');
  ctx.addPBRBox(24, f1 + 1.9, -26, 20, 3.8, 0.45, 'painted_concrete', 3.2, 'concrete');
  ctx.addPBRBox(34, f1 + 1.9, -16, 0.45, 3.8, 20, 'painted_concrete', 3.2, 'concrete');
  ctx.addPBRBox(24, f1 + 3.9, -16, 21, 0.32, 21, 'roof', 3.8, 'concrete', { castShadow: false });
  // Exterior steel stairs up to 2nd floor East Command Deck
  ctx.addStaircase(36.2, 0, -19.8, 2.8, 4.0, -12.2, 16, 'metal', 'z');
  // Interior destructible partition on ground floor
  ctx.destruction.addSoftWall('ho_twr_sw1', 24, 0, -16, 11.5, 3.8, 0.24, 'x', 'p_ho_twr_sw1');
  ctx.addTacticalCrate(20.5, 0, -12.0, 2.2, 1.15, 1.5);
  ctx.addTacticalCrate(26.5, f1, -14.0, 2.4, 1.1, 1.4);
  ctx.destruction.addDestructibleLight('lt_ho_twr1', 24, 3.6, -16, 0xcbe8ff, 11, 20, 2.0);
  ctx.destruction.addDestructibleLight('lt_ho_twr2', 24, f1 + 3.5, -16, 0xffe0b0, 11, 20, 2.0);

  // --- 5. SOUTH BARRACKS & TACTICAL BUNKER (X: -18..+18, Z: 16..30) ---
  ctx.addPBRBox(0, 0.03, 23, 36, 0.12, 14, 'terrazzo', 3.2, 'concrete', { castShadow: false });
  ctx.buildWallWithOpenings(0, 0, 16, 36, 3.9, 0.5, 'x', 'brick', [
    { offset: -10.5, width: 3.0, bottom: 0, height: 2.85, barricade: true, portalId: 'ho_bar_nw' },
    { offset: 0, width: 3.6, bottom: 0, height: 2.9, barricade: true, portalId: 'ho_bar_nc' },
    { offset: 10.5, width: 3.0, bottom: 0, height: 2.85, barricade: true, portalId: 'ho_bar_ne' }
  ], 'ho_bar_n');
  ctx.buildWallWithOpenings(0, 0, 30, 36, 3.9, 0.5, 'x', 'brick', [
    { offset: -8.0, width: 3.0, bottom: 0, height: 2.85, barricade: true, portalId: 'ho_bar_sw' },
    { offset: 8.0, width: 3.0, bottom: 0, height: 2.85, barricade: true, portalId: 'ho_bar_se' }
  ], 'ho_bar_s');
  ctx.buildWallWithOpenings(-18, 0, 23, 14, 3.9, 0.5, 'z', 'brick', [
    { offset: 0, width: 2.8, bottom: 0, height: 2.85, barricade: true, portalId: 'ho_bar_w' }
  ], 'ho_bar_w');
  ctx.buildWallWithOpenings(18, 0, 23, 14, 3.9, 0.5, 'z', 'brick', [
    { offset: 0, width: 2.8, bottom: 0, height: 2.85, barricade: true, portalId: 'ho_bar_e' }
  ], 'ho_bar_e');
  ctx.addPBRBox(0, 4.05, 23, 37, 0.32, 15, 'roof', 4.2, 'concrete', { castShadow: false });
  // Internal soft walls dividing Barracks into 3 breachable wings
  ctx.destruction.addSoftWall('ho_bar_sw1', -6.0, 0, 23, 11.5, 3.7, 0.22, 'z', 'p_ho_bar_sw1');
  ctx.destruction.addSoftWall('ho_bar_sw2', 6.0, 0, 23, 11.5, 3.7, 0.22, 'z', 'p_ho_bar_sw2');
  ctx.addSofa(-12.5, 0, 23.0, 0);
  ctx.addTacticalCrate(0, 0, 23.5, 2.8, 1.2, 1.5);
  ctx.addTacticalCrate(12.5, 0, 22.0, 2.2, 1.2, 1.5);
  ctx.destruction.addDestructibleLight('lt_ho_bar1', -11, 3.6, 23, 0xffdfb2, 10, 18, 1.8);
  ctx.destruction.addDestructibleLight('lt_ho_bar2', 11, 3.6, 23, 0xd8ecff, 10, 18, 1.8);

  // --- 6. OUTER FLANKING LANES: SHIPPING CONTAINERS, VEHICLES & FLOODLIGHT TOWERS ---
  ctx.addPBRBox(-36, 1.4, 14, 2.8, 2.8, 7.6, 'container', 2.4, 'metal', { color: 0x2a5678 });
  ctx.addPBRBox(-30, 1.4, 26, 7.6, 2.8, 2.8, 'container', 2.4, 'metal', { color: 0x8f3828 });
  ctx.addPBRBox(35, 1.4, 12, 2.8, 2.8, 7.6, 'container', 2.4, 'metal', { color: 0x355c42 });
  ctx.addPBRBox(29, 1.4, 26, 7.6, 2.8, 2.8, 'container', 2.4, 'metal', { color: 0x2a5678 });
  ctx.addArmoredVan(-42, 0, -2, 0.3);
  ctx.addArmoredVan(42, 0, -2, Math.PI - 0.25);
  ctx.addArmoredVan(0, 0, -34, Math.PI * 0.5);

  ctx.addFloodlightTower(-40, 32, -10, 10, 8.5, false, true);
  ctx.addFloodlightTower(40, 32, 10, 10, 8.5, false, false);
  ctx.addFloodlightTower(-40, -34, -10, -10, 8.5, false, false);
  ctx.addFloodlightTower(40, -34, 10, -10, 8.5, false, true);

  // Distant Mountain Horizon
  ctx.addSurroundingBackdrop('alpine');

  // --- 7. OBJECTIVES FOR ALL 6 GAME MODES ---
  ctx.registerDominationZone('A', 'HANGAR OUEST', 'RDC', new THREE.Vector3(-25, 0.08, -14), 4.6);
  ctx.registerDominationZone('B', 'HÉLIPORT CENTRAL', 'PLAZA', new THREE.Vector3(0, 0.14, 0), 5.6);
  ctx.registerDominationZone('C', 'TOUR DE CONTRÔLE', 'RDC', new THREE.Vector3(24, 0.08, -16), 4.6);

  ctx.registerHardpointSpot('hp_ho_1', 'HÉLIPORT CENTRAL', 'PLAZA', new THREE.Vector3(0, 0.14, 0), 5.8);
  ctx.registerHardpointSpot('hp_ho_2', 'HANGAR OUEST', 'RDC', new THREE.Vector3(-25, 0.08, -14), 5.2);
  ctx.registerHardpointSpot('hp_ho_3', 'CASERNE SUD', 'RDC', new THREE.Vector3(0, 0.08, 23), 5.2);
  ctx.registerHardpointSpot('hp_ho_4', 'TOUR DE CONTRÔLE', 'RDC', new THREE.Vector3(24, 0.08, -16), 5.0);

  ctx.registerBombSite('A', 'HANGAR OUEST', 'RDC', new THREE.Vector3(-25, 0.08, -14), 4.2);
  ctx.registerBombSite('B', 'TOUR DE CONTRÔLE', 'RDC', new THREE.Vector3(24, 0.08, -16), 4.2);

  ctx.registerCtfFlag('alpha', 'BASE SUD (ALPHA)', new THREE.Vector3(0, 0.08, 37));
  ctx.registerCtfFlag('bravo', 'BASE NORD (BRAVO)', new THREE.Vector3(0, 0.08, -37));

  // --- 8. TACTICAL NAVIGATION GRAPH (ALL LANES CONNECTED) ---
  const nodes: [string, number, number, number][] = [
    ['n_s_spawn', 0, 0, 38],
    ['n_sw_lane', -34, 0, 32],
    ['n_se_lane', 34, 0, 32],
    ['n_bar_w', -12, 0, 23],
    ['n_bar_c', 0, 0, 23],
    ['n_bar_e', 12, 0, 23],
    ['n_mid_s', 0, 0, 12],
    ['n_mid_w', -11, 0, 0],
    ['n_mid_c', 0, 0.1, 0],
    ['n_mid_e', 11, 0, 0],
    ['n_mid_n', 0, 0, -14],
    ['n_hg_s', -25, 0, -6],
    ['n_hg_c', -25, 0, -14],
    ['n_hg_n', -25, 0, -22],
    ['n_twr_s', 24, 0, -10],
    ['n_twr_c', 24, 0, -16],
    ['n_twr_n', 24, 0, -22],
    ['n_nw_lane', -36, 0, -34],
    ['n_ne_lane', 36, 0, -34],
    ['n_n_spawn', 0, 0, -38]
  ];
  for (const [id, x, y, z] of nodes) nav.addNode(id, x, y, z, 'ground');

  const edges: [string, string][] = [
    ['n_s_spawn', 'n_sw_lane'],
    ['n_s_spawn', 'n_se_lane'],
    ['n_s_spawn', 'n_bar_w'],
    ['n_s_spawn', 'n_bar_e'],
    ['n_bar_w', 'n_bar_c'],
    ['n_bar_c', 'n_bar_e'],
    ['n_bar_c', 'n_mid_s'],
    ['n_bar_w', 'n_mid_w'],
    ['n_bar_e', 'n_mid_e'],
    ['n_sw_lane', 'n_mid_w'],
    ['n_se_lane', 'n_mid_e'],
    ['n_mid_s', 'n_mid_c'],
    ['n_mid_s', 'n_mid_w'],
    ['n_mid_s', 'n_mid_e'],
    ['n_mid_w', 'n_mid_c'],
    ['n_mid_e', 'n_mid_c'],
    ['n_mid_c', 'n_mid_n'],
    ['n_mid_w', 'n_hg_s'],
    ['n_hg_s', 'n_hg_c'],
    ['n_hg_c', 'n_hg_n'],
    ['n_hg_c', 'n_mid_n'],
    ['n_hg_n', 'n_nw_lane'],
    ['n_mid_e', 'n_twr_s'],
    ['n_twr_s', 'n_twr_c'],
    ['n_twr_c', 'n_twr_n'],
    ['n_twr_c', 'n_mid_n'],
    ['n_twr_n', 'n_ne_lane'],
    ['n_mid_n', 'n_n_spawn'],
    ['n_nw_lane', 'n_n_spawn'],
    ['n_ne_lane', 'n_n_spawn']
  ];
  for (const [a, b] of edges) nav.connect(a, b);

  const rappelAnchors: RappelAnchor[] = [
    {
      id: 'rap_ho_twr_w',
      label: 'TOUR DE CONTRÔLE (OUEST)',
      bottomPos: new THREE.Vector3(12.8, 0.1, -16),
      topPos: new THREE.Vector3(12.8, f1 + 1.2, -16),
      wallNormal: new THREE.Vector3(-1, 0, 0),
      entryPos: new THREE.Vector3(16.0, f1 + 0.1, -16)
    }
  ];

  // --- v5.3 Atmospheric polish: dusk volumetric shafts, instanced perimeter bollards, heliport beacons & dust motes ---
  ctx.addVolumetricShaft(-24, 3.8, -14, 1.4, 5.2, 7.6, 0xffd79e, 0.14);
  ctx.addVolumetricShaft(0, 4.2, 0, 1.8, 6.2, 8.4, 0xffc88a, 0.13);
  ctx.addVolumetricShaft(22, 4.4, -16, 1.1, 4.2, 8.8, 0x7dd3fc, 0.12);
  ctx.addAmbientMotes(80, 72, 76, 0.6, 9.0, 0xffdfb0, 0.18, 0.36);
  ctx.addGroundDetails({
    areaX: 44,
    areaZ: 40,
    seed: 101,
    snowy: false,
    hazardStrips: [
      [-14.5, 0.0, 12.2, 4.4, 1.3],
      [14.5, 0.0, 12.2, 4.4, 1.3],
      [0.0, 0.0, 8.2, 5.2, 1.1]
    ]
  });
  ctx.addInstancedBoxes(
    [
      { pos: [-10, 0.55, 22], scale: [0.32, 1.1, 0.32] },
      { pos: [-6, 0.55, 22], scale: [0.32, 1.1, 0.32] },
      { pos: [6, 0.55, 22], scale: [0.32, 1.1, 0.32] },
      { pos: [10, 0.55, 22], scale: [0.32, 1.1, 0.32] },
      { pos: [-10, 0.55, -22], scale: [0.32, 1.1, 0.32] },
      { pos: [-6, 0.55, -22], scale: [0.32, 1.1, 0.32] },
      { pos: [6, 0.55, -22], scale: [0.32, 1.1, 0.32] },
      { pos: [10, 0.55, -22], scale: [0.32, 1.1, 0.32] }
    ],
    ctx.mats.special.lightCasing,
    true
  );
  // Subtle pulsing heliport corner beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.9 });
  beaconMat.userData.disposable = true;
  const beaconGeo = new THREE.SphereGeometry(0.14, 10, 8);
  for (const [bx, bz] of [[-5.5, -5.5], [5.5, -5.5], [-5.5, 5.5], [5.5, 5.5]]) {
    const bm = new THREE.Mesh(beaconGeo, beaconMat);
    bm.position.set(bx, 0.18, bz);
    ctx.root.add(bm);
  }
  ctx.animCallbacks.push((nowSec: number) => {
    beaconMat.opacity = 0.45 + 0.5 * Math.abs(Math.sin(nowSec * 2.2));
  });

  return {
    rappelAnchors,
    spawns: {
      alpha: [
        new THREE.Vector3(0, 0.1, 39),
        new THREE.Vector3(-12, 0.1, 38),
        new THREE.Vector3(12, 0.1, 38),
        new THREE.Vector3(-26, 0.1, 36),
        new THREE.Vector3(26, 0.1, 36),
        new THREE.Vector3(0, 0.1, 34)
      ],
      bravo: [
        new THREE.Vector3(0, 0.1, -39),
        new THREE.Vector3(-12, 0.1, -38),
        new THREE.Vector3(12, 0.1, -38),
        new THREE.Vector3(-26, 0.1, -36),
        new THREE.Vector3(26, 0.1, -36),
        new THREE.Vector3(0, 0.1, -34)
      ]
    },
    bombDefenseSpawns: [
      new THREE.Vector3(-25, 0.1, -14),
      new THREE.Vector3(24, 0.1, -16),
      new THREE.Vector3(-22, 0.1, -10),
      new THREE.Vector3(22, 0.1, -12),
      new THREE.Vector3(0, 0.1, -16)
    ],
    flybyRadius: 46,
    flybyHeight: 16.5
  };
}
