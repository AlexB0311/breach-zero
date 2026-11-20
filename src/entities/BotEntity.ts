import * as THREE from 'three';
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
  public muzzleFlash: THREE.Mesh;
  public backFlagMesh: THREE.Mesh;

  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private armsGroup: THREE.Group;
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
  public muzzleTimer = 0;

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
    const visorMat = team === 'alpha' ? mats.special.visorGlowAlpha : mats.special.visorGlowBravo;
    const gunMat = mats.special.gunMetal;

    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // Legs with knee pads & tactical boots
    const buildLeg = (sideX: number) => {
      const grp = new THREE.Group();
      grp.position.set(sideX, 0.84, 0);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.72, 0.185), suitMat);
      leg.position.y = -0.36;
      leg.castShadow = true;
      leg.userData = { botId: id, hitZone: 'limb' };
      grp.add(leg);

      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.14, 0.06), vestMat);
      knee.position.set(0, -0.4, -0.09);
      grp.add(knee);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.25), mats.special.tireRubber);
      boot.position.set(0, -0.76, -0.03);
      grp.add(boot);
      return grp;
    };

    this.leftLeg = buildLeg(-0.125);
    this.rightLeg = buildLeg(0.125);
    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    // Torso, Plate Carrier, Magazine Pouches & Tactical Backpack
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.62, 0.26), suitMat);
    torso.position.y = 1.14;
    torso.castShadow = true;
    torso.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(torso);
    this.bodyHitbox = torso;

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.48, 0.31), vestMat);
    vest.position.y = 1.16;
    vest.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(vest);

    // Front chest rifle magazine pouches (detail!)
    for (const px of [-0.12, 0, 0.12]) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.06), mats.special.gunPolymer);
      pouch.position.set(px, 1.07, -0.17);
      this.bodyPivot.add(pouch);
    }

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.16), vestMat);
    pack.position.set(0, 1.18, 0.21);
    pack.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(pack);

    // Glowing Team IFF shoulder strobes
    const patchL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.12, 0.14), visorMat);
    patchL.position.set(-0.27, 1.32, 0);
    this.bodyPivot.add(patchL);
    const patchR = patchL.clone();
    patchR.position.x = 0.27;
    this.bodyPivot.add(patchR);

    // Carried CTF Flag visual on operator's back (hidden unless carrying enemy flag!)
    this.backFlagMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.65, 0.95),
      team === 'alpha' ? mats.special.flagBravo : mats.special.flagAlpha
    );
    this.backFlagMesh.position.set(0, 1.72, 0.42);
    this.backFlagMesh.visible = false;
    this.bodyPivot.add(this.backFlagMesh);

    // Head + Rounded FAST Ballistic Helmet + Earpro Headset + Dual-Tube NVG Visor!
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.24, 0.23), mats.special.skinTone);
    head.position.y = 1.58;
    head.castShadow = true;
    head.userData = { botId: id, hitZone: 'head' };
    this.bodyPivot.add(head);
    this.headHitbox = head;

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.165, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      vestMat
    );
    dome.position.set(0, 1.63, 0.01);
    dome.userData = { botId: id, hitZone: 'head' };
    this.bodyPivot.add(dome);

    // Tactical headset earcups
    for (const ex of [-0.14, 0.14]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 8), mats.special.gunPolymer);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(ex, 1.59, 0.01);
      this.bodyPivot.add(ear);
    }

    // Glowing tactical visor + dual NVG lenses
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.05), visorMat);
    visor.position.set(0, 1.61, -0.13);
    visor.userData = { botId: id, hitZone: 'head' };
    this.bodyPivot.add(visor);

    // Articulated Arms + Detailed 3D Rifle with Optic
    this.armsGroup = new THREE.Group();
    this.armsGroup.position.set(0, 1.32, -0.05);
    this.bodyPivot.add(this.armsGroup);

    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.44), suitMat);
    rArm.position.set(0.26, -0.05, -0.18);
    rArm.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(rArm);

    const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.44), suitMat);
    lArm.position.set(-0.2, -0.06, -0.22);
    lArm.rotation.y = 0.35;
    lArm.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(lArm);

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.095, 0.74), gunMat);
    gun.position.set(0.18, -0.04, -0.45);
    this.armsGroup.add(gun);

    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 0.12), mats.special.gunPolymer);
    optic.position.set(0.18, 0.035, -0.35);
    this.armsGroup.add(optic);

    this.muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe070 })
    );
    this.muzzleFlash.position.set(0.18, -0.04, -0.86);
    this.muzzleFlash.visible = false;
    this.armsGroup.add(this.muzzleFlash);

    scene.add(this.root);
  }

  public getEyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.position.x, this.position.y + (this.crouched ? 1.15 : 1.56), this.position.z);
  }

  public getMuzzleWorldPosition(): THREE.Vector3 {
    const out = new THREE.Vector3();
    this.muzzleFlash.getWorldPosition(out);
    return out;
  }

  public spawnAt(pos: THREE.Vector3): void {
    this.position.copy(pos);
    this.netTargetPos.copy(pos);
    this.hp = this.maxHp;
    this.alive = true;
    this.crouched = false;
    this.flashBlindTimer = 0;
    this.respawnTimer = 0;
    this.path = [];
    this.pathIndex = 0;
    this.backFlagMesh.visible = false;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.root.visible = true;
    this.root.position.copy(this.position);
  }

  public kill(allowRespawn = true): void {
    this.alive = false;
    this.hp = 0;
    this.respawnTimer = allowRespawn ? 4.5 : 9999;
    this.muzzleFlash.visible = false;
    this.backFlagMesh.visible = false;
    this.bodyPivot.rotation.x = -Math.PI * 0.48;
    this.bodyPivot.position.y = 0.22;
  }

  public triggerMuzzleFlash(): void {
    this.muzzleFlash.visible = true;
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

    if (!this.alive) return;

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleFlash.visible = false;
    }

    const targetY = this.crouched ? -0.35 : 0;
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, targetY, dt * 10);

    if (this.flashBlindTimer > 0) {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 1.15, dt * 8);
    } else {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 0, dt * 10);
    }

    if (speed > 0.25) {
      this.walkPhase += dt * speed * 2.4;
      const swing = Math.sin(this.walkPhase) * 0.55;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 10);
    }
  }
}
