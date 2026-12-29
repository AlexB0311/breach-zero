import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { OptionalModels } from '../engine/ModelAssetLoader';
import { WeaponSpec } from '../types';

export interface BuiltWeaponParts {
  root: THREE.Group;
  magMesh: THREE.Object3D | null;
  muzzleFlash: THREE.Group | null;
  laserBeam: THREE.Mesh | null;
  muzzleTip: THREE.Object3D;
  opticCenterY: number;
  studioScale: number;
}

/**
 * Extrudes a 2D side-profile into a beveled 3D part centered on X=0.
 * Coordinate convention in 2D points [forwardZ, upY]:
 *   +x2d maps to -Z (forward toward barrel/muzzle)
 *   +y2d maps to +Y (upward)
 */
function extrudeSideProfile(
  pts: [number, number][],
  width: number,
  bevel = 0.004,
  bevelSegments = 2
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.004, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments: 8
  });
  // Rotate so shape X -> -Z (forward), shape Y -> +Y, extruded Z -> +X
  geo.rotateY(Math.PI / 2);
  geo.translate(-innerDepth * 0.5, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a lathe-turned barrel/optic/grip along the Z axis (pointing toward -Z).
 */
function latheAlongZ(profile: [number, number][], segments = 20): THREE.LatheGeometry {
  const vecs = profile.map(([r, zPos]) => new THREE.Vector2(Math.max(0.0005, r), zPos));
  const geo = new THREE.LatheGeometry(vecs, segments);
  // Default Lathe axis is +Y; rotateX(-PI/2) sends +Y -> -Z (forward!)
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function addPicatinnyRail(
  parent: THREE.Group,
  zStart: number,
  zEnd: number,
  yBase: number,
  width: number,
  mat: THREE.Material
): void {
  const len = Math.abs(zEnd - zStart);
  const zMid = (zStart + zEnd) * 0.5;
  const spine = new THREE.Mesh(new RoundedBoxGeometry(width, 0.009, len, 2, 0.002), mat);
  spine.position.set(0, yBase + 0.004, zMid);
  parent.add(spine);

  const toothSpacing = 0.017;
  const count = Math.min(22, Math.floor(len / toothSpacing));
  if (count <= 0) return;
  const toothGeo = new RoundedBoxGeometry(width * 1.06, 0.0055, 0.0085, 1, 0.0012);
  const start = Math.max(zStart, zEnd) - toothSpacing * 0.5;
  for (let i = 0; i < count; i++) {
    const t = new THREE.Mesh(toothGeo, mat);
    t.position.set(0, yBase + 0.0095, start - i * toothSpacing);
    parent.add(t);
  }
}

function buildCurvedMagazine(
  width: number,
  depth: number,
  height: number,
  curveBack: number,
  mat: THREE.Material,
  baseplateMat: THREE.Material
): THREE.Group {
  const grp = new THREE.Group();
  const shape = new THREE.Shape();
  const halfD = depth * 0.5;
  const steps = 6;
  // Front edge (descending)
  shape.moveTo(halfD, 0);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const fx = halfD + curveBack * t * t;
    const fy = -height * t;
    shape.lineTo(fx, fy);
  }
  // Bottom edge -> Back edge (ascending)
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const bx = -halfD + curveBack * t * t;
    const by = -height * t;
    shape.lineTo(bx, by);
  }
  shape.closePath();

  const innerW = Math.max(0.006, width - 0.006);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.0025,
    bevelSegments: 2
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-innerW * 0.5, 0, 0);
  geo.computeVertexNormals();

  const body = new THREE.Mesh(geo, mat);
  grp.add(body);

  // Tapered polymer baseplate at bottom of mag
  const bp = new THREE.Mesh(new RoundedBoxGeometry(width + 0.006, 0.015, depth + 0.01, 2, 0.003), baseplateMat);
  bp.position.set(0, -height - 0.004, -curveBack);
  bp.rotation.x = Math.atan2(curveBack * 1.4, height);
  grp.add(bp);

  return grp;
}

function addLimbSegment(
  parent: THREE.Group,
  from: THREE.Vector3,
  to: THREE.Vector3,
  rTop: number,
  rBot: number,
  mat: THREE.Material
): THREE.Mesh {
  const dir = to.clone().sub(from);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 14), mat);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}

function buildSculptedHands(
  parent: THREE.Group,
  mats: MaterialLibrary,
  isPistol: boolean,
  foreHandZ: number,
  foreHandY: number
): void {
  const glove = mats.special.gloveDark;
  const carbon = mats.special.gloveCarbon;
  const sleeve = mats.special.sleeveTac;

  // --- RIGHT HAND (TRIGGER HAND) ---
  const rGrp = new THREE.Group();
  rGrp.position.set(0.005, isPistol ? -0.078 : -0.088, isPistol ? 0.044 : 0.048);

  const rPalm = new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.068, 0.064, 3, 0.014), glove);
  rGrp.add(rPalm);
  const rKnuckle = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.022, 0.024, 2, 0.006), carbon);
  rKnuckle.position.set(0.005, 0.018, -0.022);
  rGrp.add(rKnuckle);

  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.024, 4, 8), glove);
    f.rotation.z = Math.PI * 0.48;
    f.position.set(-0.008, -0.006 - i * 0.016, -0.026);
    rGrp.add(f);
  }
  const trigFinger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.032, 4, 8), glove);
  trigFinger.rotation.x = Math.PI * 0.5;
  trigFinger.position.set(0.02, 0.02, -0.044);
  rGrp.add(trigFinger);

  const rThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.028, 4, 8), glove);
  rThumb.rotation.set(0.65, 0.3, 0.5);
  rThumb.position.set(-0.024, 0.024, -0.014);
  rGrp.add(rThumb);

  // Mathematically welded wrist -> cuff -> forearm segment!
  const rWristPt = new THREE.Vector3(0.01, -0.018, 0.036);
  const rCuffPt = new THREE.Vector3(0.026, -0.044, 0.084);
  const rElbowPt = new THREE.Vector3(0.095, -0.17, 0.36);
  const rWrist = new THREE.Mesh(new THREE.SphereGeometry(0.031, 12, 10), glove);
  rWrist.position.copy(rWristPt);
  rGrp.add(rWrist);
  addLimbSegment(rGrp, rWristPt, rCuffPt, 0.044, 0.040, carbon);
  addLimbSegment(rGrp, rCuffPt, rElbowPt, 0.068, 0.050, sleeve);

  parent.add(rGrp);

  // --- LEFT HAND (SUPPORT HAND WITH FLUSH TACTICAL WRISTWATCH) ---
  const lGrp = new THREE.Group();
  if (isPistol) {
    lGrp.position.set(-0.012, -0.086, 0.032);
  } else {
    lGrp.position.set(-0.006, foreHandY + 0.006, foreHandZ);
  }

  const lPalm = new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.056, 0.072, 3, 0.014), glove);
  lGrp.add(lPalm);
  const lKnuckle = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.018, 0.026, 2, 0.005), carbon);
  lKnuckle.position.set(-0.008, -0.012, -0.012);
  lGrp.add(lKnuckle);

  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.028, 4, 8), glove);
    f.rotation.z = -0.35;
    f.position.set(0.024, 0.016, -0.024 + i * 0.015);
    lGrp.add(f);
  }
  const lThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.03, 4, 8), glove);
  lThumb.rotation.set(Math.PI * 0.45, -0.25, -0.45);
  lThumb.position.set(-0.022, 0.024, -0.016);
  lGrp.add(lThumb);

  // Welded left wrist -> forearm cleanly angling toward off-screen left elbow
  const lWristPt = new THREE.Vector3(-0.016, -0.014, 0.036);
  const lCuffPt = new THREE.Vector3(-0.048, -0.042, 0.095);
  const lElbowPt = new THREE.Vector3(-0.22, -0.18, 0.38);

  const lWrist = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), glove);
  lWrist.position.copy(lWristPt);
  lGrp.add(lWrist);

  const lCuffSeg = addLimbSegment(lGrp, lWristPt, lCuffPt, 0.043, 0.039, glove);
  addLimbSegment(lGrp, lCuffPt, lElbowPt, 0.066, 0.049, sleeve);

  // Flush tactical wristwatch mounted directly in the wrist segment's local frame (ZERO floating!)
  const watchMount = new THREE.Group();
  watchMount.position.copy(lWristPt).lerp(lCuffPt, 0.58);
  watchMount.quaternion.copy(lCuffSeg.quaternion);

  const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.022, 16), carbon);
  watchMount.add(strap);

  const bezel = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.028, 0.012, 2, 0.003), carbon);
  bezel.position.set(0, 0, -0.042);
  watchMount.add(bezel);

  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.010, 14), mats.special.watchFace);
  dial.position.set(0, 0, -0.049);
  dial.rotation.y = Math.PI;
  watchMount.add(dial);

  lGrp.add(watchMount);
  parent.add(lGrp);
}

function buildRealisticOptic(
  parent: THREE.Group,
  spec: WeaponSpec,
  railTopY: number,
  mats: MaterialLibrary,
  opticZ: number
): number {
  const polymer = mats.special.gunPolymer;
  const darkMetal = mats.special.gunMetal;
  const glass = mats.special.opticGlass;

  if (spec.sight === 'holo') {
    // Sculpted EOTech EXPS3 Holographic Sight with beveled protective hood & QD mount!
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.044, 0.015, 0.088, 2, 0.003), darkMetal);
    base.position.set(0, railTopY + 0.0075, opticZ);
    parent.add(base);

    // Front battery housing bevelled cylinder
    const batt = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.038, 14), polymer);
    batt.rotation.x = Math.PI / 2;
    batt.position.set(0, railTopY + 0.019, opticZ - 0.034);
    parent.add(batt);

    // Arched beveled U-hood frame
    const hoodW = 0.046;
    const hoodH = 0.039;
    const leftPost = new THREE.Mesh(new RoundedBoxGeometry(0.0065, hoodH, 0.056, 2, 0.002), polymer);
    leftPost.position.set(-hoodW * 0.5, railTopY + 0.015 + hoodH * 0.5, opticZ + 0.008);
    parent.add(leftPost);
    const rightPost = leftPost.clone();
    rightPost.position.x = hoodW * 0.5;
    parent.add(rightPost);
    const topHood = new THREE.Mesh(new RoundedBoxGeometry(hoodW + 0.007, 0.0065, 0.056, 2, 0.0025), polymer);
    topHood.position.set(0, railTopY + 0.015 + hoodH, opticZ + 0.008);
    parent.add(topHood);

    // Tinted holographic glass window
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(hoodW - 0.008, hoodH - 0.006), glass);
    pane.position.set(0, railTopY + 0.034, opticZ + 0.008);
    parent.add(pane);

    const retMat = new THREE.MeshBasicMaterial({ color: 0xff2a36 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.0085, 0.0102, 28), retMat);
    ring.position.set(0, railTopY + 0.035, opticZ + 0.009);
    parent.add(ring);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0017, 14), retMat);
    dot.position.set(0, railTopY + 0.035, opticZ + 0.009);
    parent.add(dot);
    return railTopY + 0.035;
  }

  if (spec.sight === 'reddot') {
    // Aimpoint Micro T-2 Tubular Reflex Sight on Skeletonized Riser!
    const riser = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.018, 0.046, 2, 0.003), darkMetal);
    riser.position.set(0, railTopY + 0.009, opticZ);
    parent.add(riser);

    const tubeGeo = latheAlongZ(
      [
        [0.021, -0.038],
        [0.023, -0.032],
        [0.023, -0.018],
        [0.0195, -0.014],
        [0.0195, 0.018],
        [0.0225, 0.022],
        [0.0225, 0.038],
        [0.019, 0.038]
      ],
      22
    );
    const tube = new THREE.Mesh(tubeGeo, polymer);
    tube.position.set(0, railTopY + 0.036, opticZ);
    parent.add(tube);

    // Windage & elevation turrets
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.014, 12), darkMetal);
    turret.position.set(0.018, railTopY + 0.048, opticZ);
    turret.rotation.z = -0.6;
    parent.add(turret);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.018, 18), glass);
    lens.position.set(0, railTopY + 0.036, opticZ - 0.034);
    lens.rotation.y = Math.PI;
    parent.add(lens);

    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0021, 14), new THREE.MeshBasicMaterial({ color: 0x22ff77 }));
    dot.position.set(0, railTopY + 0.036, opticZ);
    parent.add(dot);
    return railTopY + 0.036;
  }

  if (spec.sight === 'acog' || spec.sight === 'thermal') {
    const isThermal = spec.sight === 'thermal';
    // Twin scope rings on Picatinny base
    for (const rz of [-0.038, 0.038]) {
      const mount = new THREE.Mesh(new RoundedBoxGeometry(0.034, 0.022, 0.02, 2, 0.003), darkMetal);
      mount.position.set(0, railTopY + 0.011, opticZ + rz);
      parent.add(mount);
    }

    // Lathe-turned sculpted ACOG / FLIR scope tube with flared objective & eyepiece bells!
    const scopeGeo = latheAlongZ(
      isThermal
        ? [
            [0.021, -0.095],
            [0.023, -0.088],
            [0.023, -0.055],
            [0.019, -0.042],
            [0.019, 0.042],
            [0.031, 0.062],
            [0.032, 0.105],
            [0.028, 0.105]
          ]
        : [
            [0.022, -0.082],
            [0.024, -0.072],
            [0.024, -0.042],
            [0.018, -0.025],
            [0.018, 0.028],
            [0.027, 0.052],
            [0.028, 0.088],
            [0.024, 0.088]
          ],
      24
    );
    const scope = new THREE.Mesh(scopeGeo, darkMetal);
    scope.position.set(0, railTopY + 0.041, opticZ);
    parent.add(scope);

    // Top knurled elevation turret + side windage turret
    const elTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.014, 14), polymer);
    elTurret.position.set(0, railTopY + 0.063, opticZ);
    parent.add(elTurret);
    const wiTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0085, 0.014, 14), polymer);
    wiTurret.rotation.z = Math.PI / 2;
    wiTurret.position.set(0.024, railTopY + 0.041, opticZ);
    parent.add(wiTurret);

    // Fiber-optic collector tube on top of ACOG / Thermal indicator LED
    const fiber = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0038, 0.0038, 0.056, 10),
      new THREE.MeshBasicMaterial({ color: isThermal ? 0xfacc15 : 0xff3b30 })
    );
    fiber.rotation.x = Math.PI / 2;
    fiber.position.set(0, railTopY + 0.064, opticZ - 0.038);
    parent.add(fiber);

    // Reflective coated objective & ocular glass lenses
    const objLens = new THREE.Mesh(new THREE.CircleGeometry(isThermal ? 0.027 : 0.023, 20), glass);
    objLens.position.set(0, railTopY + 0.041, opticZ - (isThermal ? 0.104 : 0.087));
    objLens.rotation.y = Math.PI;
    parent.add(objLens);
    const eyeLens = new THREE.Mesh(new THREE.CircleGeometry(0.019, 20), glass);
    eyeLens.position.set(0, railTopY + 0.041, opticZ + (isThermal ? 0.094 : 0.081));
    parent.add(eyeLens);

    return railTopY + 0.041;
  }

  // Tritium 3-dot tactical iron sights!
  const rear = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.014, 0.012, 1, 0.002), darkMetal);
  rear.position.set(0, railTopY + 0.007, opticZ + 0.075);
  parent.add(rear);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  for (const dx of [-0.008, 0.008]) {
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.0018, 10), glowMat);
    d.position.set(dx, railTopY + 0.01, opticZ + 0.082);
    parent.add(d);
  }
  const frontPost = new THREE.Mesh(new RoundedBoxGeometry(0.005, 0.016, 0.008, 1, 0.001), darkMetal);
  frontPost.position.set(0, railTopY + 0.008, opticZ - 0.12);
  parent.add(frontPost);
  const frontDot = new THREE.Mesh(new THREE.CircleGeometry(0.002, 10), glowMat);
  frontDot.position.set(0, railTopY + 0.012, opticZ - 0.115);
  parent.add(frontDot);
  return railTopY + 0.014;
}

/**
 * Shared AAA Sculpted Procedural Gunsmith Weapon Mesh Builder (V4.0 — Zero Boxy Bricks!)
 * Uses beveled ExtrudeGeometry, LatheGeometry, RoundedBoxGeometry & multi-plane muzzle star flash.
 * Used BOTH in First-Person Gameplay AND in the live 3D Armory Showcase!
 */
export function buildDetailedWeaponMesh(
  spec: WeaponSpec,
  mats: MaterialLibrary,
  includeHands = true
): BuiltWeaponParts {
  const root = new THREE.Group();
  let magMesh: THREE.Object3D | null = null;
  let laserBeam: THREE.Mesh | null = null;

  const camoMat = spec.camoId ? mats.getCamoMaterial(spec.camoId) : mats.special.gunMetal;
  const darkMetal = mats.special.gunMetal;
  const barrelSteel = mats.special.gunBarrelSteel;
  const polymer = mats.special.gunPolymer;
  const gripRubber = mats.special.gunGripRubber;
  const accent = new THREE.MeshPhysicalMaterial({
    color: spec.accentColor,
    roughness: 0.28,
    metalness: 0.78,
    clearcoat: 0.45
  });

  const isPistol = spec.category === 'pistol';
  const isLauncher = spec.category === 'launcher';
  const isShotgun = spec.category === 'shotgun';
  const isSmg = spec.category === 'smg';
  const isDmr = spec.category === 'dmr';
  const isLmg = spec.category === 'lmg';
  const isAk = spec.id === 'ak12';
  const isVector = spec.id === 'vector45';
  const isMp5 = spec.id === 'mp5';
  const isBullpup = spec.id === 'l85a2' || spec.id === 'ots03';
  const isDeagle = spec.id === 'deagle';

  let barrelY = 0.018;
  let railTopY = 0.048;
  let barrelStartZ = -0.34;
  let barrelLen = 0.24;
  let foreHandZ = -0.26;
  let foreHandY = -0.048;
  let opticZ = -0.05;
  let studioScale = 1.05;

  if (isPistol) {
    studioScale = 1.65;
    barrelY = 0.024;
    railTopY = 0.048;
    const slideLen = isDeagle ? 0.27 : 0.21;
    barrelStartZ = -slideLen + 0.06;
    barrelLen = isDeagle ? 0.045 : 0.025;
    opticZ = -0.02;

    // Sculpted chamfered pistol slide (Desert Eagle triangular shroud vs M45/P12 tactical bevel)
    const slideProfile: [number, number][] = isDeagle
      ? [
          [-0.065, 0.008],
          [0.03, 0.008],
          [0.215, 0.008],
          [0.22, 0.046],
          [0.01, 0.048],
          [-0.055, 0.044],
          [-0.068, 0.024]
        ]
      : [
          [-0.058, 0.01],
          [0.155, 0.01],
          [0.16, 0.044],
          [-0.048, 0.046],
          [-0.06, 0.032]
        ];
    const slide = new THREE.Mesh(extrudeSideProfile(slideProfile, isDeagle ? 0.038 : 0.031, 0.0045), camoMat);
    root.add(slide);

    // Slide cocking serrations (machined diagonal grooves)
    for (let i = 0; i < 6; i++) {
      const ser = new THREE.Mesh(new THREE.BoxGeometry(isDeagle ? 0.041 : 0.034, 0.022, 0.003), polymer);
      ser.position.set(0, 0.028, 0.044 - i * 0.0075);
      ser.rotation.x = 0.16;
      root.add(ser);
    }

    // Steel chamber visible inside ejection port
    const chamber = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.016, 0.042, 2, 0.003), mats.special.gunChrome);
    chamber.position.set(0.005, 0.034, -0.025);
    root.add(chamber);

    // Lower contoured tactical frame + under-barrel accessory rail + beaver-tail
    const frameProfile: [number, number][] = [
      [-0.075, 0.012],
      [-0.045, 0.014],
      [isDeagle ? 0.195 : 0.148, 0.012],
      [isDeagle ? 0.19 : 0.142, -0.014],
      [0.052, -0.016],
      [0.045, -0.044],
      [-0.002, -0.042],
      [-0.008, -0.015],
      [-0.042, -0.016],
      [-0.072, -0.004]
    ];
    const frame = new THREE.Mesh(extrudeSideProfile(frameProfile, isDeagle ? 0.035 : 0.029, 0.0035), polymer);
    root.add(frame);

    // Curved trigger inside trigger guard
    const trigger = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0032, 6, 12, Math.PI * 0.55), darkMetal);
    trigger.rotation.set(0, Math.PI / 2, -0.4);
    trigger.position.set(0, -0.019, -0.018);
    root.add(trigger);

    // Exposed tactical hammer
    const hammer = new THREE.Mesh(new RoundedBoxGeometry(0.008, 0.016, 0.016, 2, 0.003), darkMetal);
    hammer.position.set(0, 0.022, 0.062);
    hammer.rotation.x = -0.45;
    root.add(hammer);

    // Ergonomic contoured pistol grip + stippled side grip panels
    const gripProfile: [number, number][] = [
      [-0.056, 0.002],
      [-0.005, -0.004],
      [-0.026, -0.118],
      [-0.082, -0.112],
      [-0.068, -0.045]
    ];
    const grip = new THREE.Mesh(extrudeSideProfile(gripProfile, isDeagle ? 0.034 : 0.03, 0.005), gripRubber);
    root.add(grip);

    // Accent trim inlay along slide
    const inlay = new THREE.Mesh(new RoundedBoxGeometry((isDeagle ? 0.04 : 0.033), 0.005, 0.08, 1, 0.001), accent);
    inlay.position.set(0, 0.018, -0.085);
    root.add(inlay);

    // Detachable pistol magazine protruding slightly at base (longer when Extended Mag!)
    const ext = spec.extendedMag ? 1.45 : 1.0;
    const pMag = buildCurvedMagazine(0.022, 0.036, 0.108 * ext, -0.018 * ext, darkMetal, polymer);
    pMag.position.set(0, -0.012, 0.036);
    root.add(pMag);
    magMesh = pMag;
  } else if (isLauncher) {
    // --- RPG-7V SHOULDER-FIRED ROCKET LAUNCHER ---
    studioScale = 0.84;
    barrelY = 0.022;
    railTopY = 0.068;
    barrelStartZ = -0.34;
    barrelLen = 0.14;
    foreHandZ = -0.22;
    foreHandY = -0.056;
    opticZ = -0.09;

    // Main launch tube + flared rear Venturi exhaust cone
    const tubeGeo = latheAlongZ(
      [
        [0.058, -0.36],
        [0.044, -0.29],
        [0.036, -0.22],
        [0.038, -0.02],
        [0.045, 0.02],
        [0.045, 0.2],
        [0.038, 0.23],
        [0.038, 0.35],
        [0.044, 0.36],
        [0.044, 0.38]
      ],
      18
    );
    const tube = new THREE.Mesh(tubeGeo, camoMat);
    tube.position.set(0, barrelY, 0.02);
    root.add(tube);

    // Heat shield wrap around central shoulder-rest section
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.22, 16), polymer);
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, barrelY, -0.06);
    root.add(shield);

    // Metallic reinforcement clamps & orange warning band
    for (const cz of [0.22, 0.06, -0.18, -0.31]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.016, 16), darkMetal);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, barrelY, cz);
      root.add(ring);
    }
    const warnBand = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.022, 16), accent);
    warnBand.rotation.x = Math.PI / 2;
    warnBand.position.set(0, barrelY, -0.28);
    root.add(warnBand);

    // Top Picatinny rail for optional optics
    addPicatinnyRail(root, 0.02, -0.18, 0.064, 0.028, darkMetal);

    // Front iron sight ladder post
    const frontPost = new THREE.Mesh(new RoundedBoxGeometry(0.008, 0.042, 0.01, 1, 0.002), darkMetal);
    frontPost.position.set(0, barrelY + 0.056, -0.33);
    root.add(frontPost);

    // Rear pistol grip + trigger guard
    const rearGrip = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.11, 0.042, 2, 0.005), gripRubber);
    rearGrip.position.set(0, -0.052, -0.02);
    rearGrip.rotation.x = 0.24;
    root.add(rearGrip);

    // Forward support handle
    const fwdGrip = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.1, 0.036, 2, 0.005), gripRubber);
    fwdGrip.position.set(0, -0.05, foreHandZ);
    fwdGrip.rotation.x = -0.12;
    root.add(fwdGrip);

    // Loaded RPG warhead protruding from muzzle (animated on reload as magMesh!)
    const warheadGrp = new THREE.Group();
    const warheadStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.08, 12), darkMetal);
    warheadStem.rotation.x = Math.PI / 2;
    warheadStem.position.set(0, 0, -0.03);
    const warheadBulb = new THREE.Mesh(
      latheAlongZ(
        [
          [0.022, 0.0],
          [0.056, 0.05],
          [0.056, 0.11],
          [0.026, 0.18],
          [0.006, 0.23]
        ],
        16
      ),
      new THREE.MeshStandardMaterial({ color: 0x3b4432, roughness: 0.42, metalness: 0.45 })
    );
    warheadBulb.position.set(0, 0, -0.05);
    const warheadStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.018, 16), accent);
    warheadStripe.rotation.x = Math.PI / 2;
    warheadStripe.position.set(0, 0, -0.13);
    warheadGrp.add(warheadStem, warheadBulb, warheadStripe);
    warheadGrp.position.set(0, barrelY, -0.35);
    root.add(warheadGrp);
    magMesh = warheadGrp;
  } else {
    // --- RIFLES, SMGs, SHOTGUNS, LMGs, DMRs ---
    const isLong = isDmr || isLmg || isShotgun;
    studioScale = isSmg ? 1.2 : isLong ? 0.96 : 1.08;
    const recW = isLmg ? 0.068 : isSmg ? 0.046 : 0.052;
    barrelY = isVector ? -0.012 : isLmg ? 0.026 : 0.018;
    railTopY = isLmg ? 0.068 : 0.052;

    if (isVector) {
      // Iconic KRISS Vector Super-V angled downward housing!
      const vecProfile: [number, number][] = [
        [-0.06, 0.046],
        [0.24, 0.048],
        [0.26, 0.012],
        [0.21, -0.028],
        [0.12, -0.11],
        [0.06, -0.105],
        [0.02, -0.035],
        [-0.05, -0.02]
      ];
      const rec = new THREE.Mesh(extrudeSideProfile(vecProfile, recW, 0.0055), camoMat);
      root.add(rec);
      barrelStartZ = -0.25;
      barrelLen = 0.13;
      foreHandZ = -0.2;
      foreHandY = -0.05;
      opticZ = -0.08;
      addPicatinnyRail(root, 0.04, -0.23, 0.047, recW * 0.65, polymer);

      // Steep forward stick mag coming out of the Super-V housing
      const vMag = buildCurvedMagazine(0.024, 0.034, spec.extendedMag ? 0.25 : 0.19, 0.045, polymer, darkMetal);
      vMag.position.set(0, -0.07, -0.12);
      root.add(vMag);
      magMesh = vMag;
    } else if (isAk) {
      // Sculpted AK-12 Receiver + Ribbed Dust Cover + Gas Tube + Handguard!
      const akProfile: [number, number][] = [
        [-0.085, 0.042],
        [0.02, 0.048],
        [0.19, 0.046],
        [0.22, 0.02],
        [0.22, -0.026],
        [0.04, -0.032],
        [-0.075, -0.024]
      ];
      const rec = new THREE.Mesh(extrudeSideProfile(akProfile, recW, 0.0055), camoMat);
      root.add(rec);

      // Sculpted ventilated AK-12 handguard
      const hgGeo = new THREE.CylinderGeometry(0.026, 0.029, 0.24, 8);
      hgGeo.rotateX(Math.PI / 2);
      const hg = new THREE.Mesh(hgGeo, polymer);
      hg.position.set(0, 0.012, -0.32);
      root.add(hg);

      // Upper AK gas tube + angled gas block connecting to barrel!
      const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.22, 12), barrelSteel);
      gasTube.rotation.x = Math.PI / 2;
      gasTube.position.set(0, 0.034, -0.37);
      root.add(gasTube);
      const gasBlock = new THREE.Mesh(
        extrudeSideProfile(
          [
            [0.44, 0.008],
            [0.47, 0.008],
            [0.48, 0.042],
            [0.45, 0.042]
          ],
          0.022,
          0.0025
        ),
        darkMetal
      );
      root.add(gasBlock);

      barrelStartZ = -0.43;
      barrelLen = 0.24;
      foreHandZ = -0.31;
      foreHandY = -0.055;
      opticZ = -0.06;
      addPicatinnyRail(root, 0.06, -0.42, 0.047, recW * 0.62, darkMetal);

      // Signature dramatic AK Banana curved magazine!
      const akMag = buildCurvedMagazine(0.028, 0.06, spec.extendedMag ? 0.25 : 0.195, 0.078, polymer, darkMetal);
      akMag.position.set(0, -0.026, -0.155);
      root.add(akMag);
      magMesh = akMag;
    } else if (isMp5) {
      // MP5 Iconic Cylindrical Tubular Receiver + Tapered Tropical Handguard!
      const upperTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 18), camoMat);
      upperTube.rotation.x = Math.PI / 2;
      upperTube.position.set(0, 0.026, -0.11);
      root.add(upperTube);

      // Cocking tube above barrel
      const cockTube = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.22, 12), barrelSteel);
      cockTube.rotation.x = Math.PI / 2;
      cockTube.position.set(0, 0.044, -0.25);
      root.add(cockTube);

      // Lower contoured polymer trigger housing
      const lowerProfile: [number, number][] = [
        [-0.07, 0.018],
        [0.14, 0.018],
        [0.16, -0.026],
        [0.08, -0.036],
        [-0.06, -0.022]
      ];
      root.add(new THREE.Mesh(extrudeSideProfile(lowerProfile, 0.042, 0.005), polymer));

      // Rounded ergonomic MP5 curved handguard
      const hgGeo = latheAlongZ(
        [
          [0.028, -0.08],
          [0.031, -0.04],
          [0.027, 0.03],
          [0.021, 0.085]
        ],
        16
      );
      const hg = new THREE.Mesh(hgGeo, gripRubber);
      hg.position.set(0, 0.006, -0.27);
      root.add(hg);

      // Iconic hooded front sight ring
      const hoodRing = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0028, 8, 18), darkMetal);
      hoodRing.position.set(0, 0.052, -0.35);
      root.add(hoodRing);

      barrelStartZ = -0.35;
      barrelLen = 0.13;
      foreHandZ = -0.26;
      foreHandY = -0.052;
      opticZ = -0.06;
      railTopY = 0.051;
      addPicatinnyRail(root, 0.03, -0.18, 0.047, 0.028, darkMetal);

      // Slim curved 9mm magazine
      const mpMag = buildCurvedMagazine(0.02, 0.036, spec.extendedMag ? 0.23 : 0.175, 0.042, darkMetal, polymer);
      mpMag.position.set(0, -0.022, -0.145);
      root.add(mpMag);
      magMesh = mpMag;
    } else if (isShotgun) {
      // M590A1 / SPAS-12 Sculpted Receiver + Heatshield + Grooved Ribbed Cylindrical Pump Forend!
      const sgProfile: [number, number][] = [
        [-0.08, 0.036],
        [0.19, 0.042],
        [0.21, 0.02],
        [0.2, -0.028],
        [-0.06, -0.032],
        [-0.09, -0.012]
      ];
      root.add(new THREE.Mesh(extrudeSideProfile(sgProfile, 0.052, 0.007), camoMat));

      // Perforated barrel heatshield shroud (SPAS-12 / tactical trench style!)
      const shroud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.023, 0.024, 0.34, 14, 1, true, -Math.PI * 0.65, Math.PI * 1.3),
        darkMetal
      );
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.024, -0.37);
      root.add(shroud);

      // Tubular under-barrel magazine + cap
      const tubeMag = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.44, 16), barrelSteel);
      tubeMag.rotation.x = Math.PI / 2;
      tubeMag.position.set(0, -0.014, -0.4);
      root.add(tubeMag);

      // Sculpted ribbed cylindrical pump-action forend (LatheGeometry grooves!)
      const pumpPts: [number, number][] = [[0.017, -0.09]];
      for (let i = 0; i < 8; i++) {
        const z = -0.085 + i * 0.022;
        pumpPts.push([0.027, z], [0.027, z + 0.01], [0.022, z + 0.014], [0.022, z + 0.019]);
      }
      pumpPts.push([0.017, 0.095]);
      const pump = new THREE.Mesh(latheAlongZ(pumpPts, 18), gripRubber);
      pump.position.set(0, -0.014, -0.36);
      root.add(pump);

      // Accent ring on pump forend
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0035, 8, 18), accent);
      ring.position.set(0, -0.014, -0.27);
      root.add(ring);

      barrelStartZ = -0.19;
      barrelLen = 0.47;
      barrelY = 0.022;
      foreHandZ = -0.36;
      foreHandY = -0.056;
      opticZ = -0.05;
      railTopY = 0.046;
      addPicatinnyRail(root, 0.06, -0.18, 0.042, 0.032, polymer);
    } else if (isLmg) {
      // M249 SAW Heavy Receiver + Ventilated Barrel Shroud + Brass Ammo Belt + Folded Bipod!
      const lmgProfile: [number, number][] = [
        [-0.09, 0.062],
        [0.24, 0.062],
        [0.26, 0.038],
        [0.25, -0.04],
        [-0.07, -0.042]
      ];
      root.add(new THREE.Mesh(extrudeSideProfile(lmgProfile, 0.072, 0.007), camoMat));

      // Ventilated cylindrical shroud + cooling rings
      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.28, 12), darkMetal);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.018, -0.38);
      root.add(shroud);
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.003, 6, 16), polymer);
        fin.position.set(0, 0.018, -0.28 - i * 0.062);
        root.add(fin);
      }

      // Rounded Tactical Ammo Box Drum + Visible Brass Cartridge Feed Belt!
      const boxDrum = new THREE.Group();
      const drum = new THREE.Mesh(
        new RoundedBoxGeometry(0.115, 0.135, 0.125, 4, 0.022),
        mats.special.tacticalCrate
      );
      drum.position.set(0, -0.105, -0.14);
      boxDrum.add(drum);
      // Visible linked 5.56 brass rounds climbing into feed tray!
      const roundGeo = new THREE.CylinderGeometry(0.0045, 0.0052, 0.038, 8);
      roundGeo.rotateZ(Math.PI / 2);
      for (let i = 0; i < 6; i++) {
        const r = new THREE.Mesh(roundGeo, mats.special.gunBrass);
        r.position.set(-0.046 - Math.sin(i * 0.45) * 0.012, -0.038 + i * 0.014, -0.14);
        boxDrum.add(r);
      }
      root.add(boxDrum);
      magMesh = boxDrum;

      // Folded tubular bipod legs under handguard
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.24, 8), darkMetal);
        leg.rotation.x = Math.PI / 2 + 0.06;
        leg.position.set(side * 0.028, -0.028, -0.38);
        root.add(leg);
      }

      barrelStartZ = -0.51;
      barrelLen = 0.28;
      foreHandZ = -0.34;
      foreHandY = -0.062;
      opticZ = -0.06;
      addPicatinnyRail(root, 0.07, -0.23, 0.062, 0.042, polymer);
    } else if (isBullpup) {
      // Sculpted Bullpup (L85A2 / OTs-03 Thermal) with Rear Magazine + Cheek Rest + Fluted Handguard!
      const bpProfile: [number, number][] = [
        [-0.22, 0.048],
        [0.24, 0.048],
        [0.27, 0.025],
        [0.26, -0.024],
        [0.05, -0.032],
        [-0.08, -0.034],
        [-0.21, -0.048],
        [-0.23, -0.01]
      ];
      root.add(new THREE.Mesh(extrudeSideProfile(bpProfile, recW, 0.0065), camoMat));

      // Sculpted rounded handguard forward
      const hg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.24, 10), polymer);
      hg.rotation.x = Math.PI / 2;
      hg.position.set(0, 0.012, -0.32);
      root.add(hg);

      // Rubber bullpup buttpad at very back
      const pad = new THREE.Mesh(new RoundedBoxGeometry(recW + 0.004, 0.11, 0.024, 3, 0.008), gripRubber);
      pad.position.set(0, -0.004, 0.228);
      root.add(pad);

      barrelStartZ = -0.43;
      barrelLen = isDmr ? 0.34 : 0.22;
      foreHandZ = -0.3;
      foreHandY = -0.052;
      opticZ = -0.07;
      railTopY = 0.05;
      addPicatinnyRail(root, 0.12, -0.38, 0.048, recW * 0.66, darkMetal);

      // Rear-mounted bullpup magazine!
      const bMag = buildCurvedMagazine(0.026, 0.052, spec.extendedMag ? 0.21 : 0.16, 0.028, polymer, darkMetal);
      bMag.position.set(0, -0.03, 0.135);
      root.add(bMag);
      magMesh = bMag;
    } else {
      // Sculpted Modern AR-15 / M4 / R4-C / C8-SFW / 556xi / MP7 / UMP-45!
      const lenScale = isSmg ? 0.78 : 1.0;
      const recProfile: [number, number][] = [
        [-0.085 * lenScale, 0.044],
        [0.18 * lenScale, 0.046],
        [0.195 * lenScale, 0.014],
        [0.175 * lenScale, -0.036],
        [0.095 * lenScale, -0.04],
        [0.072 * lenScale, -0.022],
        [-0.072 * lenScale, -0.024]
      ];
      root.add(new THREE.Mesh(extrudeSideProfile(recProfile, recW, 0.0055), camoMat));

      // Octagonal M-LOK Free-Float Handguard with Chamfered Slots!
      const hgLen = isSmg ? 0.17 : 0.27;
      const hgGeo = new THREE.CylinderGeometry(0.025, 0.026, hgLen, 8);
      hgGeo.rotateX(Math.PI / 2);
      const hg = new THREE.Mesh(hgGeo, camoMat);
      hg.position.set(0, 0.015, -0.185 * lenScale - hgLen * 0.5);
      root.add(hg);

      // Ventilated dark M-LOK slots along handguard sides
      const slotCount = isSmg ? 3 : 5;
      for (let i = 0; i < slotCount; i++) {
        const s = new THREE.Mesh(new RoundedBoxGeometry(0.053, 0.009, 0.026, 1, 0.002), polymer);
        s.position.set(0, 0.016, -0.21 * lenScale - i * 0.048);
        root.add(s);
      }

      // Forward assist & brass deflector + steel bolt carrier
      const deflector = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.02, 0.022, 2, 0.004), darkMetal);
      deflector.position.set(recW * 0.5 + 0.003, 0.02, 0.028);
      root.add(deflector);
      const bolt = new THREE.Mesh(new RoundedBoxGeometry(0.008, 0.019, 0.075, 2, 0.002), mats.special.gunBrass);
      bolt.position.set(recW * 0.5, 0.022, -0.045);
      root.add(bolt);

      barrelStartZ = -0.185 * lenScale - hgLen;
      barrelLen = isSmg ? 0.13 : 0.22;
      foreHandZ = -0.185 * lenScale - hgLen * 0.48;
      foreHandY = -0.054;
      opticZ = -0.06;
      railTopY = 0.049;
      addPicatinnyRail(root, 0.075 * lenScale, barrelStartZ + 0.02, 0.046, recW * 0.62, polymer);

      // Curved PMAG Magazine with horizontal polymer ribs
      const magH = (isSmg ? 0.17 : 0.185) * (spec.extendedMag ? 1.34 : 1.0);
      const pmag = buildCurvedMagazine(0.026, isSmg ? 0.036 : 0.054, magH, isSmg ? 0.018 : 0.042, polymer, darkMetal);
      pmag.position.set(0, -0.032, -0.132 * lenScale);
      root.add(pmag);
      magMesh = pmag;
    }

    // Ergonomic Contoured Pistol Grip + Trigger Guard + Curved Trigger (shared across non-pistols)
    const pGrip = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-0.056, -0.012],
          [-0.008, -0.016],
          [-0.032, -0.122],
          [-0.082, -0.114],
          [-0.068, -0.052]
        ],
        0.032,
        0.0055
      ),
      gripRubber
    );
    root.add(pGrip);

    // Curved trigger guard & trigger
    const tg = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-0.015, -0.022],
          [0.042, -0.024],
          [0.036, -0.054],
          [-0.012, -0.052],
          [-0.01, -0.046],
          [0.032, -0.048],
          [0.036, -0.028],
          [-0.014, -0.026]
        ],
        0.012,
        0.0015
      ),
      darkMetal
    );
    root.add(tg);

    const trig = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0028, 6, 12, Math.PI * 0.55), darkMetal);
    trig.rotation.set(0, Math.PI / 2, -0.4);
    trig.position.set(0, -0.032, -0.012);
    root.add(trig);

    // Sculpted Tactical Buttstock (omitted on Bullpups which already have integrated rear stock!)
    if (!isBullpup) {
      // Cylindrical buffer tube
      const buf = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.17, 14), darkMetal);
      buf.rotation.x = Math.PI / 2;
      buf.position.set(0, 0.018, 0.14);
      root.add(buf);

      // Angled ergonomic crane/CTR skeletonized stock + curved rubber buttpad
      const stockProfile: [number, number][] = [
        [-0.09, 0.038],
        [-0.26, 0.036],
        [-0.275, -0.075],
        [-0.23, -0.072],
        [-0.125, -0.018],
        [-0.09, 0.002]
      ];
      root.add(new THREE.Mesh(extrudeSideProfile(stockProfile, 0.04, 0.006), polymer));

      const buttpad = new THREE.Mesh(new RoundedBoxGeometry(0.043, 0.118, 0.018, 3, 0.007), gripRubber);
      buttpad.position.set(0, -0.02, 0.275);
      root.add(buttpad);
    }

    // Accent strip along sculpted receiver
    const stripe = new THREE.Mesh(new RoundedBoxGeometry(recW + 0.005, 0.007, 0.14, 1, 0.002), accent);
    stripe.position.set(0, 0.004, -0.08);
    root.add(stripe);

    // Foregrip Attachments (Vertical Ergonomic Cylinder vs Low-Profile Angled Wedge vs PEQ-15 Laser!)
    const gType = spec.gripType ?? (spec.hasLaser ? 'laser' : spec.hasForegrip !== false ? 'vertical' : 'none');
    if (gType === 'vertical' && !isShotgun) {
      const vgGeo = latheAlongZ(
        [
          [0.016, -0.045],
          [0.014, -0.025],
          [0.017, 0.0],
          [0.014, 0.025],
          [0.016, 0.042]
        ],
        16
      );
      vgGeo.rotateX(Math.PI / 2);
      const vg = new THREE.Mesh(vgGeo, gripRubber);
      vg.position.set(0, -0.056, foreHandZ);
      vg.rotation.x = -0.08;
      root.add(vg);
    } else if (gType === 'angled' && !isShotgun) {
      const afg = new THREE.Mesh(
        extrudeSideProfile(
          [
            [-foreHandZ - 0.055, -0.01],
            [-foreHandZ + 0.06, -0.01],
            [-foreHandZ + 0.048, -0.036],
            [-foreHandZ - 0.015, -0.046],
            [-foreHandZ - 0.052, -0.028]
          ],
          0.032,
          0.004
        ),
        gripRubber
      );
      root.add(afg);
    }

    // Side-mounted AN/PEQ-15 Tactical Laser Designator Module
    if (spec.hasLaser || gType === 'laser') {
      const peq = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.024, 0.078, 2, 0.004), polymer);
      peq.position.set(recW * 0.5 + 0.012, 0.018, foreHandZ - 0.03);
      root.add(peq);
      const emit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0045, 0.0045, 0.008, 10),
        new THREE.MeshBasicMaterial({ color: spec.sight === 'thermal' ? 0xfacc15 : 0x22c55e })
      );
      emit.rotation.x = Math.PI / 2;
      emit.position.set(recW * 0.5 + 0.014, 0.018, foreHandZ - 0.071);
      root.add(emit);

      const beamMat = new THREE.MeshBasicMaterial({
        color: spec.sight === 'thermal' ? 0xfacc15 : 0x22c55e,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 8.0, 6), beamMat);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(recW * 0.5 + 0.014, 0.018, foreHandZ - 0.075 - 4.0);
      root.add(beam);
      laserBeam = beam;
    }
  }

  // --- PRECISION LATHE-TURNED BARREL & MUZZLE DEVICE ---
  const heavy = spec.muzzleType === 'heavy_barrel';
  const actualBarrelLen = barrelLen * (heavy ? 1.2 : 1.0);
  const bRad = isShotgun ? 0.0165 : heavy ? 0.0135 : isPistol ? 0.0095 : 0.011;
  if (!isLauncher) {
    const barrel = new THREE.Mesh(
      latheAlongZ(
        [
          [bRad * 1.15, 0],
          [bRad * 1.15, actualBarrelLen * 0.3],
          [bRad, actualBarrelLen * 0.36],
          [bRad, actualBarrelLen]
        ],
        18
      ),
      barrelSteel
    );
    barrel.position.set(0, barrelY, barrelStartZ);
    root.add(barrel);
  }

  let tipZ = barrelStartZ - actualBarrelLen;
  if (!isLauncher && (spec.suppressed || spec.muzzleType === 'suppressor')) {
    const supLen = isPistol ? 0.14 : 0.19;
    const supRad = isPistol ? 0.016 : 0.021;
    const supGeo = latheAlongZ(
      [
        [bRad, 0],
        [supRad * 1.08, 0.014],
        [supRad * 1.08, 0.032],
        [supRad, 0.038],
        [supRad, supLen - 0.012],
        [supRad * 0.88, supLen],
        [0.006, supLen]
      ],
      22
    );
    const sup = new THREE.Mesh(supGeo, polymer);
    sup.position.set(0, barrelY, tipZ + 0.01);
    root.add(sup);
    // Thermal collar bands
    for (const f of [0.35, 0.72]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(supRad + 0.001, 0.0022, 6, 20), darkMetal);
      band.position.set(0, barrelY, tipZ - supLen * f);
      root.add(band);
    }
    tipZ -= supLen - 0.01;
  } else if (spec.muzzleType === 'compensator') {
    const comp = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.024, 0.062, 2, 0.005), darkMetal);
    comp.position.set(0, barrelY, tipZ - 0.028);
    root.add(comp);
    for (const pz of [-0.014, -0.034]) {
      const port = new THREE.Mesh(new THREE.BoxGeometry(0.033, 0.011, 0.01), polymer);
      port.position.set(0, barrelY + 0.002, tipZ + pz);
      root.add(port);
    }
    tipZ -= 0.058;
  } else if (!isPistol) {
    // Tapered cylindrical birdcage flash hider
    const fh = new THREE.Mesh(
      latheAlongZ(
        [
          [bRad * 1.05, 0],
          [bRad * 1.28, 0.012],
          [bRad * 1.28, 0.048],
          [bRad * 1.1, 0.054]
        ],
        14
      ),
      darkMetal
    );
    fh.position.set(0, barrelY, tipZ);
    root.add(fh);
    tipZ -= 0.054;
  }

  // --- REALISTIC OPTICS WITH ANTI-REFLECTIVE GLASS ---
  const opticCenterY = buildRealisticOptic(root, spec, railTopY, mats, opticZ);

  // --- ANATOMICAL GLOVED HANDS & TACTICAL WATCH (FPS ONLY) ---
  if (includeHands) {
    buildSculptedHands(root, mats, isPistol, foreHandZ, foreHandY);
  }

  // --- MUZZLE TIP & MULTI-PLANE REALISTIC STAR MUZZLE FLASH ---
  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, barrelY, tipZ);
  root.add(muzzleTip);

  const muzzleFlash = new THREE.Group();
  const mfMat = spec.suppressed ? mats.special.muzzleFlashSupMat : mats.special.muzzleFlashMat;
  const fSize = spec.suppressed ? 0.11 : isShotgun || isLmg ? 0.28 : 0.21;
  const pFront = new THREE.Mesh(new THREE.PlaneGeometry(fSize, fSize), mfMat);
  const pSide1 = new THREE.Mesh(new THREE.PlaneGeometry(fSize * 1.25, fSize * 0.65), mfMat);
  pSide1.rotation.y = Math.PI / 2;
  pSide1.position.z = -fSize * 0.42;
  const pSide2 = pSide1.clone();
  pSide2.rotation.x = Math.PI / 2;
  muzzleFlash.add(pFront, pSide1, pSide2);
  muzzleFlash.position.set(0, barrelY, tipZ - 0.03);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  return { root, magMesh, muzzleFlash, laserBeam, muzzleTip, opticCenterY, studioScale };
}

export class WeaponViewmodel {
  public group: THREE.Group;
  private weaponRoot: THREE.Group;
  private magMesh: THREE.Object3D | null = null;
  private magRestY = 0;
  private muzzleFlash: THREE.Group | null = null;
  private muzzleLight: THREE.PointLight;
  private flashlight: THREE.SpotLight;
  private flashlightTarget: THREE.Object3D;
  private laserBeam: THREE.Mesh | null = null;
  private muzzleTip = new THREE.Object3D();

  private mats: MaterialLibrary;
  private optionalModels?: OptionalModels;
  private currentWeapon: WeaponSpec | null = null;

  public adsBlend = 0;
  public flashlightOn = false;

  private recoilZ = 0;
  private recoilPitch = 0;
  private recoilRoll = 0;
  private bobPhase = 0;
  private swayX = 0;
  private swayY = 0;
  private meleeAnim = 0;
  private inspectTimer = 0;
  private reloadProgress = 0;
  private isReloading = false;
  private muzzleTimer = 0;

  private hipPos = new THREE.Vector3(0.21, -0.2, -0.44);
  private adsPos = new THREE.Vector3(0.0, -0.105, -0.27);

  constructor(camera: THREE.PerspectiveCamera, mats: MaterialLibrary) {
    this.mats = mats;
    this.group = new THREE.Group();
    this.weaponRoot = new THREE.Group();
    this.group.add(this.weaponRoot);
    camera.add(this.group);

    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 7);
    this.muzzleLight.position.set(0.05, -0.02, -1.25);
    this.group.add(this.muzzleLight);

    this.flashlight = new THREE.SpotLight(0xeef6ff, 0, 38, Math.PI / 5.8, 0.5, 1.3);
    this.flashlight.position.set(0.16, -0.09, -0.35);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0.0, -0.04, -12.0);
    this.group.add(this.flashlight);
    this.group.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;
  }

  public toggleFlashlight(): boolean {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 20.0 : 0;
    return this.flashlightOn;
  }

  public setVisible(v: boolean): void {
    this.group.visible = v;
  }

  public setOptionalModels(models: OptionalModels): void {
    this.optionalModels = models;
  }

  public equip(spec: WeaponSpec): void {
    this.currentWeapon = spec;
    this.inspectTimer = 0;
    this.weaponRoot.clear();

    if (spec.id === 'r4c' && this.optionalModels?.weaponR4c) {
      const root = new THREE.Group();
      const glb = this.optionalModels.weaponR4c.clone(true);
      glb.scale.setScalar(0.95);
      let magNode: THREE.Object3D | null = null;
      glb.traverse((obj) => {
        if (obj.name.startsWith('R4C_Mag')) magNode = obj;
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.userData.noAO = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const updated = mats.map((mat) => {
            if (mat && (mat.name || '').toLowerCase().includes('r4clens')) {
              const glass = (mat as THREE.MeshStandardMaterial).clone();
              glass.transparent = true;
              glass.opacity = 0.12;
              glass.depthWrite = false;
              glass.metalness = 0.04;
              glass.roughness = 0.05;
              glass.userData.disposable = true;
              return glass;
            }
            return mat;
          });
          if (updated.some((m, i) => m !== mats[i])) {
            mesh.material = Array.isArray(mesh.material) ? updated : updated[0];
          }
        }
      });
      root.add(glb);

      // Attach thickened gloved tactical hands + wristwatch gripping the Blender R4-C
      buildSculptedHands(root, this.mats, false, -0.27, -0.005);

      const muzzleTip = new THREE.Object3D();
      muzzleTip.position.set(0, 0.032, -0.64);
      root.add(muzzleTip);

      const muzzleFlash = new THREE.Group();
      const mfGeo = new THREE.PlaneGeometry(0.10, 0.10);
      const mf1 = new THREE.Mesh(mfGeo, this.mats.special.muzzleFlashMat);
      mf1.userData.noAO = true;
      const mf2 = mf1.clone();
      mf2.rotation.y = Math.PI / 2;
      mf2.userData.noAO = true;
      const mf3 = mf1.clone();
      mf3.rotation.z = Math.PI / 4;
      mf3.userData.noAO = true;
      muzzleFlash.add(mf1, mf2, mf3);
      muzzleFlash.position.copy(muzzleTip.position);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      this.weaponRoot.add(root);
      this.magMesh = magNode;
      this.magRestY = magNode ? (magNode as THREE.Object3D).position.y : 0;
      this.muzzleFlash = muzzleFlash;
      this.laserBeam = null;
      this.muzzleTip = muzzleTip;
      this.adsPos.set(0, -0.102, -0.25);
      this.hipPos.set(0.21, -0.20, -0.43);
      return;
    }

    const built = buildDetailedWeaponMesh(spec, this.mats, true);
    this.weaponRoot.add(built.root);
    this.magMesh = built.magMesh;
    this.magRestY = built.magMesh ? built.magMesh.position.y : 0;
    this.muzzleFlash = built.muzzleFlash;
    this.laserBeam = built.laserBeam;
    this.muzzleTip = built.muzzleTip;

    const isPistol = spec.category === 'pistol';
    const isLauncher = spec.category === 'launcher';
    this.adsPos.set(0, -built.opticCenterY, isPistol ? -0.32 : isLauncher ? -0.22 : -0.26);
    this.hipPos.set(
      isPistol ? 0.17 : isLauncher ? 0.25 : 0.21,
      isPistol ? -0.175 : isLauncher ? -0.19 : -0.2,
      isPistol ? -0.37 : isLauncher ? -0.4 : -0.44
    );
  }

  public getMuzzleWorldPosition(): THREE.Vector3 {
    const out = new THREE.Vector3();
    this.muzzleTip.getWorldPosition(out);
    return out;
  }

  public triggerShot(pitchKick: number, yawKick: number): void {
    this.inspectTimer = 0;
    this.recoilZ = Math.min(0.092, this.recoilZ + 0.046);
    this.recoilPitch = Math.min(0.22, this.recoilPitch + pitchKick * 4.4);
    this.recoilRoll = (Math.random() - 0.5) * yawKick * 12;

    if (this.muzzleFlash) {
      this.muzzleFlash.visible = true;
      this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      const adsScale = this.adsBlend > 0.5 ? 0.55 : 0.9;
      this.muzzleFlash.scale.setScalar(adsScale + Math.random() * 0.25);
    }
    this.muzzleLight.intensity = this.currentWeapon?.suppressed ? 1.2 : (this.adsBlend > 0.5 ? 2.6 : 4.2);
    this.muzzleTimer = 0.042;
  }

  public triggerMelee(): void {
    this.inspectTimer = 0;
    this.meleeAnim = 1.0;
  }

  public triggerInspect(): void {
    if (this.isReloading || this.meleeAnim > 0) return;
    this.inspectTimer = 2.4;
  }

  public setReloadState(reloading: boolean, progress01: number): void {
    if (reloading) this.inspectTimer = 0;
    this.isReloading = reloading;
    this.reloadProgress = progress01;
  }

  public addLookSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00018, -0.024, 0.024);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00018, -0.02, 0.02);
  }

  public update(
    dt: number,
    isAds: boolean,
    moveSpeedRatio: number,
    isSprinting: boolean,
    leanAmount: number,
    slideBlend = 0
  ): void {
    if (isAds || isSprinting) this.inspectTimer = 0;

    const targetAds = isAds && !this.isReloading && !isSprinting ? 1 : 0;
    const adsRate = 15 * (this.currentWeapon?.adsSpeed ?? 1.0);
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, targetAds, Math.min(1, dt * adsRate));

    const hideForScope =
      this.adsBlend > 0.78 &&
      (this.currentWeapon?.sight === 'acog' || this.currentWeapon?.sight === 'thermal');
    this.weaponRoot.visible = !hideForScope;

    if (this.laserBeam) this.laserBeam.visible = this.adsBlend < 0.5;

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        if (this.muzzleFlash) this.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, Math.min(1, dt * 18));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 14));
    this.recoilRoll = THREE.MathUtils.lerp(this.recoilRoll, 0, Math.min(1, dt * 16));
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 10));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 10));

    this.bobPhase += dt * (moveSpeedRatio > 0.05 ? (isSprinting ? 13.5 : 8.5) * moveSpeedRatio : 1.4);
    const bobScale = (1 - this.adsBlend * 0.85) * (moveSpeedRatio > 0.05 ? 0.011 : 0.002);
    const bobX = Math.cos(this.bobPhase) * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobScale;

    const pos = this.hipPos.clone().lerp(this.adsPos, this.adsBlend);
    pos.x += bobX + this.swayX * (1 - this.adsBlend * 0.75);
    pos.y += -bobY + this.swayY * (1 - this.adsBlend * 0.75);
    pos.z += this.recoilZ;

    let rotX = this.recoilPitch;
    let rotY = 0;
    let rotZ = this.recoilRoll - leanAmount * 0.14 * (1 - this.adsBlend * 0.6);

    // Tactical combat slide cant!
    if (slideBlend > 0.02) {
      pos.x -= 0.03 * slideBlend * (1 - this.adsBlend * 0.7);
      pos.y -= 0.035 * slideBlend * (1 - this.adsBlend * 0.7);
      rotZ += 0.32 * slideBlend * (1 - this.adsBlend * 0.6);
    }

    if (isSprinting && this.adsBlend < 0.1 && !this.isReloading && slideBlend < 0.1) {
      pos.x -= 0.04;
      pos.y -= 0.048;
      rotX -= 0.25;
      rotY += 0.45;
      rotZ += 0.22;
    }

    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
      const t = 1 - this.inspectTimer / 2.4;
      const env = Math.sin(t * Math.PI);
      const flip = Math.sin(t * Math.PI * 2);
      pos.x -= 0.09 * env;
      pos.y += 0.03 * env;
      pos.z += 0.04 * env;
      rotY += 0.62 * env;
      rotZ += 0.42 * flip;
      rotX += 0.14 * env;
    }

    if (this.isReloading) {
      const p = this.reloadProgress;
      const tilt = Math.sin(Math.min(1, p * 1.2) * Math.PI);
      pos.y -= 0.085 * tilt;
      rotX += 0.34 * tilt;
      rotZ += 0.52 * tilt;
      if (this.magMesh) {
        const drop = p < 0.5 ? Math.max(0, (p - 0.1) / 0.35) : Math.max(0, 1 - (p - 0.5) / 0.3);
        this.magMesh.position.y = this.magRestY - Math.min(1, drop) * 0.24;
      }
    } else if (this.magMesh) {
      this.magMesh.position.y = this.magRestY;
    }

    if (this.meleeAnim > 0) {
      this.meleeAnim = Math.max(0, this.meleeAnim - dt * 4.2);
      const swing = Math.sin(this.meleeAnim * Math.PI);
      pos.z -= swing * 0.22;
      pos.x -= swing * 0.18;
      rotY += swing * 0.85;
      rotX -= swing * 0.35;
    }

    this.weaponRoot.position.copy(pos);
    this.weaponRoot.rotation.set(rotX, rotY, rotZ);
  }
}
