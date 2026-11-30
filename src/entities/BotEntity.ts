import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { Team, WeaponSpec } from '../types';
import { getOperatorById } from '../config/operators';

export class BotEntity {
  public id: string;
  public name: string;
  public team: Team;
  public operatorId: string;
  public weapon: WeaponSpec;
  public isRemotePlayer = false;

  public root: THREE.Group;
  public headHitbox: THREE.Mesh;
  public bodyHitbox: THREE.Mesh;
  public muzzleFlash: THREE.Group;
  public backFlagMesh: THREE.Mesh;

  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private leftShin!: THREE.Group;
  private rightShin!: THREE.Group;
  private armsGroup: THREE.Group;
  private headGroup: THREE.Group;
  private bodyPivot: THREE.Group;

  public position = new THREE.Vector3();
  public netTargetPos = new THREE.Vector3();
  public netTargetYaw = 0;
  public yaw = 0;
  public hp = 100;
  public maxHp = 100;
  public alive = true;
  public crouched = false;
  public respawnTimer = 0;
  public flashBlindTimer = 0;
  public taggedUntil = 0;
  public lastLoudShotTime = -99;

  // AI Navigation & Combat State
  public path: THREE.Vector3[] = [];
  public pathIndex = 0;
  public repathTimer = 0;
  public targetPos: THREE.Vector3 | null = null;
  public alertPos: THREE.Vector3 | null = null;
  public alertTimer = 0;
  public shootCooldown = 0;
  public burstRemaining = 0;
  public strafeDir = 1;
  public strafeTimer = 0;
  public walkPhase = 0;
  public idlePhase = Math.random() * Math.PI * 2;
  public muzzleTimer = 0;
  private deathFallProgress = 0;
  private deathFallDir = -1;
  private flinchTimer = 0;

  constructor(
    id: string,
    name: string,
    team: Team,
    operatorId: string,
    mats: MaterialLibrary,
    scene: THREE.Scene,
    isRemotePlayer = false
  ) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.operatorId = operatorId;
    this.isRemotePlayer = isRemotePlayer;
    const op = getOperatorById(operatorId);
    this.weapon = op.primary;
    this.maxHp = 85 + op.armor * 15;
    this.hp = this.maxHp;

    const suitMat = team === 'alpha' ? mats.special.alphaSuit : mats.special.bravoSuit;
    const vestMat = team === 'alpha' ? mats.special.alphaVest : mats.special.bravoVest;
    const helmetMat = team === 'alpha' ? mats.special.helmetShellAlpha : mats.special.helmetShellBravo;
    const visorMat = team === 'alpha' ? mats.special.visorGlowAlpha : mats.special.visorGlowBravo;
    const gunMat = mats.special.gunMetal;
    const polyMat = mats.special.gunPolymer;
    const gloveMat = mats.special.gloveDark;

    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // --- 1. ARTICULATED SCULPTED LEGS (THIGH + KNEE PAD + SHIN + COMBAT BOOT) ---
    const buildLeg = (sideX: number): { hip: THREE.Group; shin: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(sideX, 0.88, 0);

      // Tapered muscular thigh capsule
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.25, 5, 12), suitMat);
      thigh.position.y = -0.2;
      thigh.castShadow = true;
      thigh.userData = { botId: id, hitZone: 'limb' };
      hip.add(thigh);

      // Tactical drop-leg holster / mag pouch on outer thigh
      const holster = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.14, 0.11, 2, 0.015), vestMat);
      holster.position.set(Math.sign(sideX) * 0.085, -0.21, 0);
      hip.add(holster);

      // Articulated knee + shin sub-group
      const shin = new THREE.Group();
      shin.position.set(0, -0.4, 0);
      hip.add(shin);

      // Curved armored knee pad dome
      const knee = new THREE.Mesh(
        new THREE.SphereGeometry(0.072, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        vestMat
      );
      knee.rotation.x = -Math.PI * 0.5;
      knee.position.set(0, 0.01, -0.055);
      shin.add(knee);

      // Lower leg calf
      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.24, 5, 10), suitMat);
      calf.position.y = -0.19;
      calf.castShadow = true;
      calf.userData = { botId: id, hitZone: 'limb' };
      shin.add(calf);

      // Sculpted combat boot (rounded ankle + beveled rubber sole + curved toe cap!)
      const bootAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.14, 12), mats.special.tireRubber);
      bootAnkle.position.set(0, -0.37, 0);
      shin.add(bootAnkle);

      const bootSole = new THREE.Mesh(
        new RoundedBoxGeometry(0.14, 0.085, 0.25, 3, 0.028),
        mats.special.tireRubber
      );
      bootSole.position.set(0, -0.435, -0.045);
      shin.add(bootSole);

      return { hip, shin };
    };

    const lLeg = buildLeg(-0.125);
    const rLeg = buildLeg(0.125);
    this.leftLeg = lLeg.hip;
    this.rightLeg = rLeg.hip;
    this.leftShin = lLeg.shin;
    this.rightShin = rLeg.shin;
    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    // --- 2. ANATOMICAL PELVIS, TORSO, SAPI PLATE CARRIER & BACKPACK ---
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.17, 14), suitMat);
    pelvis.scale.set(1.12, 1, 0.78);
    pelvis.position.y = 0.9;
    pelvis.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(pelvis);

    // Tactical battle belt around waist
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.032, 8, 18), vestMat);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.12, 0.82, 1);
    belt.position.y = 0.96;
    this.bodyPivot.add(belt);

    // Sculpted athletic chest/upper torso (NO rectangular brick!)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.215, 0.26, 6, 16), suitMat);
    torso.scale.set(1.14, 1.0, 0.72);
    torso.position.y = 1.21;
    torso.castShadow = true;
    torso.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(torso);
    this.bodyHitbox = torso;

    // Beveled Crye JPC Ballistic Plate Carrier (front & rear contoured SAPI armor plates)
    const carrier = new THREE.Mesh(new RoundedBoxGeometry(0.39, 0.43, 0.29, 4, 0.055), vestMat);
    carrier.position.y = 1.22;
    carrier.castShadow = true;
    carrier.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(carrier);

    // Molded chest rifle magazine pouches + tactical radio
    for (const px of [-0.105, 0, 0.105]) {
      const pouch = new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.145, 0.058, 2, 0.015), polyMat);
      pouch.position.set(px, 1.11, -0.155);
      this.bodyPivot.add(pouch);
    }

    // Shoulder radio whip antenna (iconic Spec-Ops silhouette!)
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.42, 6), polyMat);
    antenna.position.set(-0.18, 1.62, 0.14);
    antenna.rotation.x = -0.12;
    this.bodyPivot.add(antenna);

    // Contoured tactical hydration backpack
    const pack = new THREE.Mesh(new RoundedBoxGeometry(0.31, 0.4, 0.15, 4, 0.045), vestMat);
    pack.position.set(0, 1.24, 0.19);
    pack.castShadow = true;
    pack.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(pack);

    // Rounded anatomical shoulder pauldrons + glowing IFF team patches
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), suitMat);
      shoulder.scale.set(0.95, 1.05, 0.92);
      shoulder.position.set(side * 0.255, 1.37, 0);
      shoulder.userData = { botId: id, hitZone: 'limb' };
      this.bodyPivot.add(shoulder);

      const pad = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.11, 0.12, 2, 0.018), vestMat);
      pad.position.set(side * 0.295, 1.35, 0);
      this.bodyPivot.add(pad);

      const iff = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.075, 0.08, 2, 0.005), visorMat);
      iff.position.set(side * 0.324, 1.35, 0);
      this.bodyPivot.add(iff);
    }

    // Neck collar
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.12, 12), mats.special.balaclava);
    neck.position.y = 1.48;
    this.bodyPivot.add(neck);

    // Carried CTF Flag visual on operator's back
    this.backFlagMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.62),
      team === 'alpha' ? mats.special.flagBravo : mats.special.flagAlpha
    );
    this.backFlagMesh.rotation.y = Math.PI / 2;
    this.backFlagMesh.position.set(0, 1.82, 0.42);
    this.backFlagMesh.visible = false;
    this.bodyPivot.add(this.backFlagMesh);

    // --- 3. SCULPTED HEAD + OPS-CORE FAST HELMET + QUAD-TUBE GPNVG-18 + COMTAC HEADSET ---
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.61, 0);
    this.bodyPivot.add(this.headGroup);

    // Oval sculpted cranium in dark tactical balaclava
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.122, 16, 14), mats.special.balaclava);
    head.scale.set(0.94, 1.12, 1.02);
    head.castShadow = true;
    head.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(head);
    this.headHitbox = head;

    // Subtle skin bridge around eyes + ballistic half-mask respirator
    const eyeBridge = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 8), mats.special.skinTone);
    eyeBridge.scale.set(0.96, 0.34, 0.6);
    eyeBridge.position.set(0, 0.02, -0.075);
    this.headGroup.add(eyeBridge);

    const mask = new THREE.Mesh(new RoundedBoxGeometry(0.145, 0.085, 0.105, 3, 0.03), polyMat);
    mask.position.set(0, -0.055, -0.075);
    this.headGroup.add(mask);

    // High-cut curved Ops-Core FAST ballistic helmet dome
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.146, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      helmetMat
    );
    helmet.scale.set(1.0, 1.02, 1.08);
    helmet.position.set(0, 0.022, 0.008);
    helmet.castShadow = true;
    helmet.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(helmet);

    // Helmet rear counterweight pouch & side ARC rails
    const counterW = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.065, 0.045, 2, 0.015), vestMat);
    counterW.position.set(0, 0.02, 0.145);
    this.headGroup.add(counterW);

    // Curved Peltor ComTac earcups + comms boom microphone
    for (const ex of [-0.132, 0.132]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), polyMat);
      ear.scale.set(0.55, 1.15, 0.92);
      ear.position.set(ex, -0.005, 0.005);
      this.headGroup.add(ear);
    }

    // Glowing panoramic tactical visor strip + Quad-Tube GPNVG-18 Night Vision Goggles!
    const goggles = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.052, 0.048, 3, 0.016), visorMat);
    goggles.position.set(0, 0.02, -0.118);
    goggles.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(goggles);

    // Front Wilcox NVG mount shroud + 4 panoramic night-vision lenses flipped slightly above visor!
    const nvgMount = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.045, 0.04, 2, 0.008), gunMat);
    nvgMount.position.set(0, 0.095, -0.135);
    this.headGroup.add(nvgMount);

    for (const nx of [-0.072, -0.026, 0.026, 0.072]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.082, 12), polyMat);
      tube.rotation.x = Math.PI / 2 - 0.18;
      tube.position.set(nx, 0.088, -0.165);
      this.headGroup.add(tube);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.014, 10), visorMat);
      lens.position.set(nx, 0.095, -0.207);
      lens.rotation.y = Math.PI;
      this.headGroup.add(lens);
    }

    // --- 4. SCULPTED ARTICULATED ARMS + REALISTIC 3D THIRD-PERSON RIFLE ---
    this.armsGroup = new THREE.Group();
    this.armsGroup.position.set(0, 1.34, -0.04);
    this.bodyPivot.add(this.armsGroup);

    // Right arm (upper + forearm + tactical glove)
    const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.19, 5, 10), suitMat);
    rUpper.rotation.x = Math.PI * 0.42;
    rUpper.position.set(0.245, -0.05, -0.11);
    rUpper.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(rUpper);

    const rFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.18, 5, 10), suitMat);
    rFore.rotation.set(Math.PI * 0.48, 0.16, 0);
    rFore.position.set(0.21, -0.07, -0.27);
    rFore.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(rFore);

    const rGlove = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), gloveMat);
    rGlove.position.set(0.185, -0.07, -0.36);
    this.armsGroup.add(rGlove);

    // Left support arm reaching across to rifle handguard
    const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.19, 5, 10), suitMat);
    lUpper.rotation.set(Math.PI * 0.42, -0.32, 0);
    lUpper.position.set(-0.21, -0.06, -0.13);
    lUpper.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(lUpper);

    const lFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.24, 5, 10), suitMat);
    lFore.rotation.set(Math.PI * 0.49, -0.82, 0);
    lFore.position.set(-0.04, -0.075, -0.34);
    lFore.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(lFore);

    const lGlove = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), gloveMat);
    lGlove.position.set(0.15, -0.068, -0.52);
    this.armsGroup.add(lGlove);

    // Detailed Third-Person Tactical Rifle (curved receiver, round handguard, fluted barrel, curved mag, optic, stock!)
    const rifle = new THREE.Group();
    rifle.position.set(0.175, -0.035, -0.36);

    const rBody = new THREE.Mesh(new RoundedBoxGeometry(0.054, 0.082, 0.3, 2, 0.012), gunMat);
    rifle.add(rBody);

    const rHg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.25, 8), polyMat);
    rHg.rotation.x = Math.PI / 2;
    rHg.position.set(0, 0.008, -0.25);
    rifle.add(rHg);

    const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.28, 10), mats.special.gunBarrelSteel);
    rBarrel.rotation.x = Math.PI / 2;
    rBarrel.position.set(0, 0.012, -0.46);
    rifle.add(rBarrel);

    const rStock = new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.095, 0.2, 2, 0.012), polyMat);
    rStock.position.set(0, -0.012, 0.22);
    rifle.add(rStock);

    const rMag = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.17, 0.056, 2, 0.008), polyMat);
    rMag.position.set(0, -0.11, -0.08);
    rMag.rotation.x = 0.22;
    rifle.add(rMag);

    const rOptic = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.11, 12), polyMat);
    rOptic.rotation.x = Math.PI / 2;
    rOptic.position.set(0, 0.068, 0.0);
    rifle.add(rOptic);

    this.armsGroup.add(rifle);

    // Multi-plane Star Muzzle Flash
    this.muzzleFlash = new THREE.Group();
    const mf1 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), mats.special.muzzleFlashMat);
    const mf2 = mf1.clone();
    mf2.rotation.y = Math.PI / 2;
    this.muzzleFlash.add(mf1, mf2);
    this.muzzleFlash.position.set(0.175, -0.023, -0.96);
    this.muzzleFlash.visible = false;
    this.armsGroup.add(this.muzzleFlash);

    scene.add(this.root);
  }

  public getEyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.position.x, this.position.y + (this.crouched ? 1.15 : 1.58), this.position.z);
  }

  public getMuzzleWorldPosition(): THREE.Vector3 {
    const out = new THREE.Vector3();
    this.muzzleFlash.getWorldPosition(out);
    return out;
  }

  public triggerHitFlinch(): void {
    this.flinchTimer = 0.16;
  }

  public spawnAt(pos: THREE.Vector3): void {
    this.position.copy(pos);
    this.netTargetPos.copy(pos);
    this.hp = this.maxHp;
    this.alive = true;
    this.crouched = false;
    this.flashBlindTimer = 0;
    this.respawnTimer = 0;
    this.deathFallProgress = 0;
    this.flinchTimer = 0;
    this.path = [];
    this.pathIndex = 0;
    this.backFlagMesh.visible = false;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);
    this.leftShin.rotation.set(0, 0, 0);
    this.rightShin.rotation.set(0, 0, 0);
    this.root.visible = true;
    this.root.position.copy(this.position);
  }

  public kill(allowRespawn = true): void {
    this.alive = false;
    this.hp = 0;
    this.respawnTimer = allowRespawn ? 4.5 : 9999;
    this.muzzleFlash.visible = false;
    this.backFlagMesh.visible = false;
    this.deathFallProgress = 0.001;
    this.deathFallDir = Math.random() < 0.5 ? -1 : 1;
  }

  public triggerMuzzleFlash(): void {
    this.muzzleFlash.visible = true;
    this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.45);
    this.muzzleTimer = 0.055;
  }

  public updateVisuals(dt: number, speed: number): void {
    if (this.isRemotePlayer) {
      const dist = this.position.distanceTo(this.netTargetPos);
      if (dist > 6) this.position.copy(this.netTargetPos);
      else this.position.lerp(this.netTargetPos, Math.min(1, dt * 16));
      let diff = ((this.netTargetYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 16);
      speed = Math.min(7, dist / Math.max(0.016, dt));
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    // Smooth ragdoll-style death collapse animation!
    if (!this.alive) {
      if (this.deathFallProgress < 1) {
        this.deathFallProgress = Math.min(1, this.deathFallProgress + dt * 3.4);
        const ease = 1 - Math.pow(1 - this.deathFallProgress, 3);
        this.bodyPivot.rotation.x = -Math.PI * 0.48 * ease;
        this.bodyPivot.rotation.z = this.deathFallDir * 0.22 * ease;
        this.bodyPivot.position.y = 0.16 * ease;
        this.leftLeg.rotation.x = 0.25 * ease;
        this.rightLeg.rotation.x = -0.18 * ease;
      }
      return;
    }

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleFlash.visible = false;
    }

    this.idlePhase += dt * 2.2;
    const breath = Math.sin(this.idlePhase) * 0.012;
    const targetY = (this.crouched ? -0.35 : 0) + breath;
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, targetY, dt * 10);

    // Subtle hit flinch torso reaction
    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
      this.bodyPivot.rotation.x = -0.18 * (this.flinchTimer / 0.16);
    } else {
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, dt * 12);
    }

    if (this.flashBlindTimer > 0) {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 1.15, dt * 8);
    } else {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 0, dt * 10);
    }

    // Articulated thigh + knee bend walk cycle!
    if (speed > 0.25) {
      this.walkPhase += dt * speed * 2.35;
      const swing = Math.sin(this.walkPhase) * 0.56;
      const lKnee = Math.max(0, -Math.cos(this.walkPhase)) * 0.62;
      const rKnee = Math.max(0, Math.cos(this.walkPhase)) * 0.62;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftShin.rotation.x = lKnee;
      this.rightShin.rotation.x = rKnee;
      this.headGroup.rotation.z = Math.sin(this.walkPhase) * 0.035;
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 10);
      this.leftShin.rotation.x = THREE.MathUtils.lerp(this.leftShin.rotation.x, 0, dt * 10);
      this.rightShin.rotation.x = THREE.MathUtils.lerp(this.rightShin.rotation.x, 0, dt * 10);
      this.headGroup.rotation.z = THREE.MathUtils.lerp(this.headGroup.rotation.z, 0, dt * 8);
    }
  }
}
