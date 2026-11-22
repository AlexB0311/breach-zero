import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { WeaponSpec } from '../types';

export interface BuiltWeaponParts {
  root: THREE.Group;
  magMesh: THREE.Mesh | null;
  muzzleFlash: THREE.Mesh | null;
  laserBeam: THREE.Mesh | null;
  muzzleTip: THREE.Object3D;
  opticCenterY: number;
}

/**
 * Shared high-detail procedural Gunsmith weapon mesh builder!
 * Used BOTH in First-Person Gameplay AND in the live rotating 3D Armory Showcase!
 */
export function buildDetailedWeaponMesh(
  spec: WeaponSpec,
  mats: MaterialLibrary,
  includeHands = true
): BuiltWeaponParts {
  const root = new THREE.Group();
  let magMesh: THREE.Mesh | null = null;
  let laserBeam: THREE.Mesh | null = null;

  const metal = spec.camoId ? mats.getCamoMaterial(spec.camoId) : mats.special.gunMetal.clone();
  const darkMetal = mats.special.gunMetal;
  const polymer = mats.special.gunPolymer;
  const accent = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.32,
    metalness: 0.72
  });

  const isPistol = spec.category === 'pistol';
  const isShotgun = spec.category === 'shotgun';
  const isSmg = spec.category === 'smg';
  const isDmr = spec.category === 'dmr';
  const isLmg = spec.category === 'lmg';

  const bodyLen = isPistol ? 0.24 : isSmg ? 0.42 : isLmg ? 0.66 : isDmr ? 0.68 : isShotgun ? 0.62 : 0.56;
  const bodyH = isPistol ? 0.056 : isLmg ? 0.1 : 0.082;
  const bodyW = isPistol ? 0.036 : isLmg ? 0.072 : 0.056;

  // Receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), metal);
  receiver.position.set(0, 0, -bodyLen * 0.25);
  root.add(receiver);

  // Picatinny Top Rail
  const rail = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.64, 0.014, bodyLen * 0.86), polymer);
  rail.position.set(0, bodyH * 0.5 + 0.006, -bodyLen * 0.26);
  root.add(rail);

  // Barrel (longer if Heavy Barrel!)
  const barrelLen = isPistol ? 0.08 : isSmg ? 0.16 : isDmr ? 0.36 : isLmg ? 0.34 : 0.27;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(isShotgun ? 0.016 : 0.011, isShotgun ? 0.016 : 0.011, barrelLen, 10),
    darkMetal
  );
  barrel.rotation.x = Math.PI / 2;
  const muzzleZ = -bodyLen * 0.75 - barrelLen * 0.5;
  barrel.position.set(0, 0.01, muzzleZ);
  root.add(barrel);

  if (isShotgun) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, barrelLen + 0.18, 10), polymer);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.022, muzzleZ + 0.08);
    root.add(tube);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.044, 0.18), accent);
    pump.position.set(0, -0.024, -0.34);
    root.add(pump);
  }

  // Muzzle Attachment (Suppressor vs Compensator)
  let tipZ = muzzleZ - barrelLen * 0.5;
  if (spec.suppressed) {
    const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 12), polymer);
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, 0.01, tipZ - 0.09);
    root.add(sup);
    tipZ -= 0.19;
  } else {
    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.026, 0.052), darkMetal);
    brake.position.set(0, 0.01, tipZ - 0.024);
    root.add(brake);
    tipZ -= 0.05;
  }

  // Pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.125, 0.052), polymer);
  grip.position.set(0, -0.085, 0.03);
  grip.rotation.x = 0.24;
  root.add(grip);

  // First-person gloved hands (only in FPS view, omitted in Armory 3D Showcase!)
  if (includeHands) {
    const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.066, 0.072), mats.special.gloveDark);
    rHand.position.set(0.004, -0.088, 0.048);
    root.add(rHand);
    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.066, 0.25), mats.special.sleeveTac);
    rArm.position.set(0.042, -0.17, 0.21);
    rArm.rotation.set(0.28, -0.16, 0);
    root.add(rArm);
  }

  if (!isPistol) {
    if (spec.hasForegrip !== false) {
      const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.085, 0.036), polymer);
      foregrip.position.set(0, -0.068, -bodyLen * 0.45);
      foregrip.rotation.x = -0.18;
      root.add(foregrip);
    }

    if (includeHands) {
      const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.058, 0.074), mats.special.gloveDark);
      lHand.position.set(-0.008, -0.076, -bodyLen * 0.45);
      root.add(lHand);
      const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.06, 0.28), mats.special.sleeveTac);
      lArm.position.set(-0.082, -0.2, -bodyLen * 0.2);
      lArm.rotation.set(0.38, 0.42, -0.08);
      root.add(lArm);
    }

    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.09), mats.special.gunBrass);
    bolt.position.set(bodyW * 0.5 + 0.001, 0.012, -0.05);
    root.add(bolt);

    for (let i = 0; i < 4; i++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.005, 0.01, 0.026), polymer);
      slot.position.set(0, 0.018, -bodyLen * 0.34 - i * 0.055);
      root.add(slot);
    }

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.092, 0.22), polymer);
    stock.position.set(0, -0.018, 0.16);
    root.add(stock);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.004, 0.01, bodyLen * 0.38), accent);
    stripe.position.set(0, -0.006, -bodyLen * 0.22);
    root.add(stripe);

    // PEQ-15 Laser Module (beam visible when laser attachment equipped!)
    const peq = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.075), polymer);
    peq.position.set(bodyW * 0.5 + 0.014, 0.012, -bodyLen * 0.52);
    root.add(peq);

    if (spec.hasLaser) {
      const beamMat = new THREE.MeshBasicMaterial({
        color: spec.sight === 'thermal' ? 0xfacc15 : 0x22c55e,
        transparent: true,
        opacity: 0.22
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 7.5, 4), beamMat);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(bodyW * 0.5 + 0.016, 0.012, -bodyLen * 0.55 - 3.75);
      root.add(beam);
      laserBeam = beam;
    }
  }

  // Magazine (LMG box mag, Extended mag, or Standard)
  if (!isShotgun) {
    if (isLmg) {
      const boxMag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.13), mats.special.tacticalCrate);
      boxMag.position.set(0, -0.11, -0.14);
      root.add(boxMag);
      magMesh = boxMag;
    } else {
      const extScale = spec.extendedMag ? 1.32 : 1.0;
      const magH = (isPistol ? 0.11 : isDmr ? 0.14 : 0.185) * extScale;
      const magD = isPistol ? 0.036 : isSmg ? 0.034 : 0.056;
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.028, magH, magD), polymer);
      mag.position.set(0, isPistol ? -0.08 : -0.125 - (extScale - 1) * 0.04, isPistol ? 0.03 : -0.13);
      mag.rotation.x = isPistol ? 0.24 : 0.14;
      root.add(mag);
      magMesh = mag;
    }
  }

  // Optics
  const baseY = bodyH * 0.5 + 0.014;
  if (spec.sight === 'holo') {
    const w = 0.046;
    const h = 0.042;
    const z = -0.08;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, 0.085), polymer);
    base.position.set(0, baseY + 0.006, z);
    root.add(base);
    const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.006, h, 0.068), polymer);
    leftP.position.set(-w * 0.5, baseY + 0.012 + h * 0.5, z);
    root.add(leftP);
    const rightP = leftP.clone();
    rightP.position.x = w * 0.5;
    root.add(rightP);
    const topP = new THREE.Mesh(new THREE.BoxGeometry(w + 0.006, 0.006, 0.068), polymer);
    topP.position.set(0, baseY + 0.012 + h, z);
    root.add(topP);

    const retMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.0085, 0.01, 24), retMat);
    ring.position.set(0, baseY + 0.034, z);
    root.add(ring);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0018, 12), retMat);
    dot.position.set(0, baseY + 0.034, z);
    root.add(dot);
  } else if (spec.sight === 'reddot') {
    const z = -0.09;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.075, 16, 1, true), polymer);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, baseY + 0.03, z);
    root.add(tube);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0022, 12), new THREE.MeshBasicMaterial({ color: 0x22ff66 }));
    dot.position.set(0, baseY + 0.03, z);
    root.add(dot);
  } else if (spec.sight === 'acog' || spec.sight === 'thermal') {
    const z = -0.1;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.026, 0.16, 14), polymer);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, baseY + 0.034, z);
    root.add(body);
    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, 0.006, 0.06),
      new THREE.MeshBasicMaterial({ color: spec.sight === 'thermal' ? 0xfacc15 : 0xef4444 })
    );
    glow.position.set(0, baseY + 0.058, z);
    root.add(glow);
  } else {
    const front = new THREE.Mesh(
      new THREE.BoxGeometry(0.004, 0.014, 0.006),
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    );
    front.position.set(0, baseY + 0.012, -0.18);
    root.add(front);
  }

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.01, tipZ);
  root.add(muzzleTip);

  const flashGeo = new THREE.ConeGeometry(0.065, 0.18, 6);
  flashGeo.rotateX(-Math.PI / 2);
  const muzzleFlash = new THREE.Mesh(
    flashGeo,
    new THREE.MeshBasicMaterial({
      color: spec.suppressed ? 0x99ccff : 0xffdf7a,
      transparent: true,
      opacity: spec.suppressed ? 0.35 : 0.85
    })
  );
  muzzleFlash.position.set(0, 0.01, tipZ - 0.08);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  const opticCenterY =
    spec.sight === 'iron'
      ? bodyH * 0.5 + 0.028
      : spec.sight === 'reddot'
      ? bodyH * 0.5 + 0.044
      : bodyH * 0.5 + 0.048;

  return { root, magMesh, muzzleFlash, laserBeam, muzzleTip, opticCenterY };
}

export class WeaponViewmodel {
  public group: THREE.Group;
  private weaponRoot: THREE.Group;
  private magMesh: THREE.Mesh | null = null;
  private muzzleFlash: THREE.Mesh | null = null;
  private muzzleLight: THREE.PointLight;
  private flashlight: THREE.SpotLight;
  private flashlightTarget: THREE.Object3D;
  private laserBeam: THREE.Mesh | null = null;
  private muzzleTip = new THREE.Object3D();

  private mats: MaterialLibrary;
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

    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 8);
    this.muzzleLight.position.set(0.15, -0.05, -0.95);
    this.group.add(this.muzzleLight);

    this.flashlight = new THREE.SpotLight(0xeef6ff, 0, 36, Math.PI / 6.0, 0.48, 1.35);
    this.flashlight.position.set(0.16, -0.09, -0.35);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0.0, -0.04, -12.0);
    this.group.add(this.flashlight);
    this.group.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;
  }

  public toggleFlashlight(): boolean {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 18.0 : 0;
    return this.flashlightOn;
  }

  public setVisible(v: boolean): void {
    this.group.visible = v;
  }

  public equip(spec: WeaponSpec): void {
    this.currentWeapon = spec;
    this.weaponRoot.clear();
    const built = buildDetailedWeaponMesh(spec, this.mats, true);
    this.weaponRoot.add(built.root);
    this.magMesh = built.magMesh;
    this.muzzleFlash = built.muzzleFlash;
    this.laserBeam = built.laserBeam;
    this.muzzleTip = built.muzzleTip;

    const isPistol = spec.category === 'pistol';
    this.adsPos.set(0, -built.opticCenterY, isPistol ? -0.34 : -0.27);
    this.hipPos.set(isPistol ? 0.18 : 0.21, isPistol ? -0.18 : -0.2, isPistol ? -0.38 : -0.44);
  }

  public getMuzzleWorldPosition(): THREE.Vector3 {
    const out = new THREE.Vector3();
    this.muzzleTip.getWorldPosition(out);
    return out;
  }

  public triggerShot(pitchKick: number, yawKick: number): void {
    this.recoilZ = Math.min(0.09, this.recoilZ + 0.046);
    this.recoilPitch = Math.min(0.22, this.recoilPitch + pitchKick * 4.4);
    this.recoilRoll = (Math.random() - 0.5) * yawKick * 12;

    if (this.muzzleFlash) {
      this.muzzleFlash.visible = true;
      this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      this.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.5);
    }
    this.muzzleLight.intensity = this.currentWeapon?.suppressed ? 1.8 : 9.0;
    this.muzzleTimer = 0.04;
  }

  public triggerMelee(): void {
    this.meleeAnim = 1.0;
  }

  public setReloadState(reloading: boolean, progress01: number): void {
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
    leanAmount: number
  ): void {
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
    const bobScale = (1 - this.adsBlend * 0.85) * (moveSpeedRatio > 0.05 ? 0.012 : 0.0022);
    const bobX = Math.cos(this.bobPhase) * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobScale;

    const pos = this.hipPos.clone().lerp(this.adsPos, this.adsBlend);
    pos.x += bobX + this.swayX * (1 - this.adsBlend * 0.75);
    pos.y += -bobY + this.swayY * (1 - this.adsBlend * 0.75);
    pos.z += this.recoilZ;

    let rotX = this.recoilPitch;
    let rotY = 0;
    let rotZ = this.recoilRoll - leanAmount * 0.14 * (1 - this.adsBlend * 0.6);

    if (isSprinting && this.adsBlend < 0.1 && !this.isReloading) {
      pos.x -= 0.04;
      pos.y -= 0.05;
      rotX -= 0.25;
      rotY += 0.45;
      rotZ += 0.22;
    }

    if (this.isReloading) {
      const p = this.reloadProgress;
      const tilt = Math.sin(Math.min(1, p * 1.2) * Math.PI);
      pos.y -= 0.09 * tilt;
      rotX += 0.35 * tilt;
      rotZ += 0.55 * tilt;
      if (this.magMesh) {
        const drop = p < 0.5 ? Math.max(0, (p - 0.1) / 0.35) : Math.max(0, 1 - (p - 0.5) / 0.3);
        this.magMesh.position.y = -0.125 - Math.min(1, drop) * 0.24;
      }
    } else if (this.magMesh) {
      this.magMesh.position.y = this.currentWeapon?.category === 'pistol' ? -0.08 : -0.125;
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
