import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { WeaponSpec } from '../types';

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

  // Dynamic spring states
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
  private adsPos = new THREE.Vector3(0.0, -0.105, -0.32);

  constructor(camera: THREE.PerspectiveCamera, mats: MaterialLibrary) {
    this.mats = mats;
    this.group = new THREE.Group();
    this.weaponRoot = new THREE.Group();
    this.group.add(this.weaponRoot);
    camera.add(this.group);

    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 8);
    this.muzzleLight.position.set(0.15, -0.05, -0.95);
    this.group.add(this.muzzleLight);

    // Tactical Weapon-Mounted Flashlight (Toggle with L)
    this.flashlight = new THREE.SpotLight(0xeef6ff, 0, 34, Math.PI / 6.2, 0.48, 1.35);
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
    this.magMesh = null;
    this.muzzleFlash = null;
    this.laserBeam = null;

    const metal = this.mats.special.gunMetal.clone();
    metal.color.setHex(spec.color);
    const polymer = this.mats.special.gunPolymer;
    const accent = new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      roughness: 0.35,
      metalness: 0.65
    });

    const isPistol = spec.category === 'pistol';
    const isShotgun = spec.category === 'shotgun';
    const isSmg = spec.category === 'smg';
    const isDmr = spec.category === 'dmr';

    const bodyLen = isPistol ? 0.24 : isSmg ? 0.42 : isDmr ? 0.68 : isShotgun ? 0.62 : 0.56;
    const bodyH = isPistol ? 0.055 : 0.082;
    const bodyW = isPistol ? 0.036 : 0.056;

    // Upper & lower receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), metal);
    receiver.position.set(0, 0, -bodyLen * 0.25);
    this.weaponRoot.add(receiver);

    // Picatinny Top Rail
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.65, 0.014, bodyLen * 0.85),
      polymer
    );
    rail.position.set(0, bodyH * 0.5 + 0.006, -bodyLen * 0.26);
    this.weaponRoot.add(rail);

    // Handguard & barrel
    const barrelLen = isPistol ? 0.08 : isSmg ? 0.16 : isDmr ? 0.34 : 0.26;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(isShotgun ? 0.016 : 0.011, isShotgun ? 0.016 : 0.011, barrelLen, 10),
      metal
    );
    barrel.rotation.x = Math.PI / 2;
    const muzzleZ = -bodyLen * 0.75 - barrelLen * 0.5;
    barrel.position.set(0, 0.01, muzzleZ);
    this.weaponRoot.add(barrel);

    // Shotgun under-barrel magazine tube
    if (isShotgun) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, barrelLen + 0.18, 10), polymer);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, -0.022, muzzleZ + 0.08);
      this.weaponRoot.add(tube);

      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.044, 0.18), accent);
      pump.position.set(0, -0.024, -0.34);
      this.weaponRoot.add(pump);
    }

    // Suppressor or tactical compensator
    let tipZ = muzzleZ - barrelLen * 0.5;
    if (spec.suppressed) {
      const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.19, 12), polymer);
      sup.rotation.x = Math.PI / 2;
      sup.position.set(0, 0.01, tipZ - 0.085);
      this.weaponRoot.add(sup);
      tipZ -= 0.18;
    } else {
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.045), polymer);
      brake.position.set(0, 0.01, tipZ - 0.02);
      this.weaponRoot.add(brake);
      tipZ -= 0.045;
    }

    // Pistol grip
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.125, 0.052), polymer);
    grip.position.set(0, -0.085, 0.03);
    grip.rotation.x = 0.24;
    this.weaponRoot.add(grip);

    // First-person gloved right hand & tactical forearm sleeve
    const gloveMat = this.mats.special.gloveDark;
    const sleeveMat = this.mats.special.sleeveTac;
    const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.075), gloveMat);
    rHand.position.set(0.004, -0.088, 0.048);
    this.weaponRoot.add(rHand);
    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.068, 0.26), sleeveMat);
    rArm.position.set(0.042, -0.17, 0.21);
    rArm.rotation.set(0.28, -0.16, 0);
    this.weaponRoot.add(rArm);

    // Angled tactical foregrip, support gloved hand & stock for rifles/SMGs
    if (!isPistol) {
      const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.085, 0.036), polymer);
      foregrip.position.set(0, -0.068, -bodyLen * 0.45);
      foregrip.rotation.x = -0.18;
      this.weaponRoot.add(foregrip);

      const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.06, 0.078), gloveMat);
      lHand.position.set(-0.008, -0.076, -bodyLen * 0.45);
      this.weaponRoot.add(lHand);
      const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.062, 0.3), sleeveMat);
      lArm.position.set(-0.085, -0.2, -bodyLen * 0.2);
      lArm.rotation.set(0.38, 0.42, -0.08);
      this.weaponRoot.add(lArm);

      // Ejection port & metallic bolt carrier accent
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.09), this.mats.special.gunBrass);
      bolt.position.set(bodyW * 0.5 + 0.001, 0.012, -0.05);
      this.weaponRoot.add(bolt);

      // Handguard ventilation rail slots
      for (let i = 0; i < 4; i++) {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.005, 0.01, 0.026), polymer);
        slot.position.set(0, 0.018, -bodyLen * 0.34 - i * 0.055);
        this.weaponRoot.add(slot);
      }

      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.09, 0.22), polymer);
      stock.position.set(0, -0.018, 0.16);
      this.weaponRoot.add(stock);

      // Side tactical accent stripe
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.004, 0.01, bodyLen * 0.38), accent);
      stripe.position.set(0, -0.006, -bodyLen * 0.22);
      this.weaponRoot.add(stripe);

      // Side PEQ-15 Laser Module + subtle visible tactical laser beam
      const peq = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.075), polymer);
      peq.position.set(bodyW * 0.5 + 0.014, 0.012, -bodyLen * 0.52);
      this.weaponRoot.add(peq);

      const beamMat = new THREE.MeshBasicMaterial({
        color: spec.sight === 'thermal' ? 0xfacc15 : 0x22c55e,
        transparent: true,
        opacity: 0.2
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 8.0, 4), beamMat);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(bodyW * 0.5 + 0.016, 0.012, -bodyLen * 0.55 - 4.0);
      this.weaponRoot.add(beam);
      this.laserBeam = beam;
    }

    // Magazine (animated during reload!)
    if (!isShotgun) {
      const magH = isPistol ? 0.11 : isDmr ? 0.14 : 0.185;
      const magD = isPistol ? 0.036 : isSmg ? 0.034 : 0.056;
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.028, magH, magD), polymer);
      mag.position.set(0, isPistol ? -0.08 : -0.125, isPistol ? 0.03 : -0.13);
      mag.rotation.x = isPistol ? 0.24 : 0.14;
      this.weaponRoot.add(mag);
      this.magMesh = mag;
    }

    // Optics / Sights aligned precisely to ADS camera center!
    this.buildOptic(spec, bodyH);

    // Muzzle tip & 3D star muzzle flash
    this.muzzleTip.position.set(0, 0.01, tipZ);
    this.weaponRoot.add(this.muzzleTip);

    const flashGeo = new THREE.ConeGeometry(0.075, 0.22, 6);
    flashGeo.rotateX(-Math.PI / 2);
    const flashMat = new THREE.MeshBasicMaterial({
      color: spec.suppressed ? 0x99ccff : 0xffdf7a,
      transparent: true,
      opacity: 0.88
    });
    this.muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlash.position.set(0, 0.01, tipZ - 0.1);
    this.muzzleFlash.visible = false;
    this.weaponRoot.add(this.muzzleFlash);

    // Fine-tune ADS alignment Y per optic height so center reticle sits dead-center on screen
    const opticCenterY =
      spec.sight === 'iron'
        ? bodyH * 0.5 + 0.028
        : spec.sight === 'reddot'
        ? bodyH * 0.5 + 0.044
        : bodyH * 0.5 + 0.048;
    this.adsPos.set(0, -opticCenterY, isPistol ? -0.34 : -0.27);
    this.hipPos.set(isPistol ? 0.18 : 0.21, isPistol ? -0.18 : -0.2, isPistol ? -0.38 : -0.44);
  }

  private buildOptic(spec: WeaponSpec, bodyH: number): void {
    const baseY = bodyH * 0.5 + 0.014;
    const housingMat = this.mats.special.gunPolymer;

    if (spec.sight === 'holo') {
      // EOTech-style Holographic sight window + glowing red ring reticle
      const w = 0.046;
      const h = 0.042;
      const z = -0.08;
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, 0.085), housingMat);
      base.position.set(0, baseY + 0.006, z);
      this.weaponRoot.add(base);

      const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.006, h, 0.068), housingMat);
      leftP.position.set(-w * 0.5, baseY + 0.012 + h * 0.5, z);
      this.weaponRoot.add(leftP);

      const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.006, h, 0.068), housingMat);
      rightP.position.set(w * 0.5, baseY + 0.012 + h * 0.5, z);
      this.weaponRoot.add(rightP);

      const topP = new THREE.Mesh(new THREE.BoxGeometry(w + 0.006, 0.006, 0.068), housingMat);
      topP.position.set(0, baseY + 0.012 + h, z);
      this.weaponRoot.add(topP);

      // Glowing Holographic Reticle Ring + Center Dot
      const retMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.0085, 0.01, 24), retMat);
      ring.position.set(0, baseY + 0.034, z);
      this.weaponRoot.add(ring);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0018, 12), retMat);
      dot.position.set(0, baseY + 0.034, z);
      this.weaponRoot.add(dot);
    } else if (spec.sight === 'reddot') {
      const z = -0.09;
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 0.075, 16, 1, true),
        housingMat
      );
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, baseY + 0.03, z);
      this.weaponRoot.add(tube);

      const dot = new THREE.Mesh(
        new THREE.CircleGeometry(0.0022, 12),
        new THREE.MeshBasicMaterial({ color: 0x22ff66 })
      );
      dot.position.set(0, baseY + 0.03, z);
      this.weaponRoot.add(dot);
    } else if (spec.sight === 'acog' || spec.sight === 'thermal') {
      const z = -0.1;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.026, 0.16, 14), housingMat);
      body.rotation.x = Math.PI / 2;
      body.position.set(0, baseY + 0.034, z);
      this.weaponRoot.add(body);

      const glow = new THREE.Mesh(
        new THREE.BoxGeometry(0.008, 0.006, 0.06),
        new THREE.MeshBasicMaterial({ color: spec.sight === 'thermal' ? 0xfacc15 : 0xef4444 })
      );
      glow.position.set(0, baseY + 0.058, z);
      this.weaponRoot.add(glow);
    } else {
      // Tactical tritium 3-dot iron sights
      const dotMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const front = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.006), dotMat);
      front.position.set(0, baseY + 0.012, -0.18);
      this.weaponRoot.add(front);
    }
  }

  public getMuzzleWorldPosition(): THREE.Vector3 {
    const out = new THREE.Vector3();
    this.muzzleTip.getWorldPosition(out);
    return out;
  }

  public triggerShot(pitchKick: number, yawKick: number): void {
    this.recoilZ = Math.min(0.09, this.recoilZ + 0.048);
    this.recoilPitch = Math.min(0.24, this.recoilPitch + pitchKick * 4.5);
    this.recoilRoll = (Math.random() - 0.5) * yawKick * 12;

    if (this.muzzleFlash) {
      this.muzzleFlash.visible = true;
      this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      this.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.55);
    }
    this.muzzleLight.intensity = this.currentWeapon?.suppressed ? 2.5 : 10.0;
    this.muzzleTimer = 0.045;
  }

  public triggerMelee(): void {
    this.meleeAnim = 1.0;
  }

  public setReloadState(reloading: boolean, progress01: number): void {
    this.isReloading = reloading;
    this.reloadProgress = progress01;
  }

  public addLookSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00018, -0.025, 0.025);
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
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, targetAds, Math.min(1, dt * 15));

    // Hide 3D gun mesh cleanly when zoomed into full-screen ACOG / Thermal scope
    const hideForScope =
      this.adsBlend > 0.78 &&
      (this.currentWeapon?.sight === 'acog' || this.currentWeapon?.sight === 'thermal');
    this.weaponRoot.visible = !hideForScope;

    if (this.laserBeam) {
      this.laserBeam.visible = this.adsBlend < 0.5;
    }

    // Muzzle flash decay
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        if (this.muzzleFlash) this.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Spring decay
    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, Math.min(1, dt * 18));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 14));
    this.recoilRoll = THREE.MathUtils.lerp(this.recoilRoll, 0, Math.min(1, dt * 16));
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 10));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 10));

    // Walk / sprint bob
    if (moveSpeedRatio > 0.05) {
      this.bobPhase += dt * (isSprinting ? 13.5 : 8.5) * moveSpeedRatio;
    } else {
      this.bobPhase += dt * 1.4; // subtle idle breathing
    }
    const bobScale = (1 - this.adsBlend * 0.85) * (moveSpeedRatio > 0.05 ? 0.012 : 0.0022);
    const bobX = Math.cos(this.bobPhase) * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobScale;

    // Base position interpolation (Hip <-> ADS)
    const pos = this.hipPos.clone().lerp(this.adsPos, this.adsBlend);
    pos.x += bobX + this.swayX * (1 - this.adsBlend * 0.75);
    pos.y += -bobY + this.swayY * (1 - this.adsBlend * 0.75);
    pos.z += this.recoilZ;

    // Sprint tilt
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

    // Animated 3-stage tactical reload!
    if (this.isReloading) {
      const p = this.reloadProgress;
      const tilt = Math.sin(Math.min(1, p * 1.2) * Math.PI);
      pos.y -= 0.09 * tilt;
      rotX += 0.35 * tilt;
      rotZ += 0.55 * tilt;
      if (this.magMesh) {
        // Drop mag between 0.15..0.5, insert fresh mag 0.5..0.8
        const drop = p < 0.5 ? Math.max(0, (p - 0.1) / 0.35) : Math.max(0, 1 - (p - 0.5) / 0.3);
        this.magMesh.position.y = -0.125 - Math.min(1, drop) * 0.24;
      }
    } else if (this.magMesh) {
      this.magMesh.position.y = this.currentWeapon?.category === 'pistol' ? -0.08 : -0.125;
    }

    // Melee slash lunge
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
