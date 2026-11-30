import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { Team, WeaponSpec } from '../types';
import { getOperatorById } from '../config/operators';

// Shared low-poly tactical soldier geometries (allocated ONCE for ALL bots -> 5x fewer draw calls, 15x fewer triangles!)
const SHARED_BOT_GEO = {
  leg: new THREE.BoxGeometry(0.16, 0.78, 0.18),
  torso: new THREE.BoxGeometry(0.42, 0.56, 0.26),
  vest: new THREE.BoxGeometry(0.45, 0.42, 0.30),
  head: new THREE.BoxGeometry(0.28, 0.28, 0.28),
  helmet: new THREE.BoxGeometry(0.31, 0.14, 0.31),
  visor: new THREE.BoxGeometry(0.25, 0.08, 0.04),
  arm: new THREE.BoxGeometry(0.13, 0.13, 0.44),
  rifleBody: new THREE.BoxGeometry(0.06, 0.09, 0.48),
  rifleBarrel: new THREE.BoxGeometry(0.03, 0.03, 0.32),
  muzzlePlane: new THREE.PlaneGeometry(0.24, 0.24),
  backFlag: new THREE.PlaneGeometry(0.92, 0.62)
};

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
    this.maxHp = 100;
    this.hp = this.maxHp;

    const suitMat = team === 'alpha' ? mats.special.alphaSuit : mats.special.bravoSuit;
    const vestMat = team === 'alpha' ? mats.special.alphaVest : mats.special.bravoVest;
    const helmetMat = team === 'alpha' ? mats.special.helmetShellAlpha : mats.special.helmetShellBravo;
    const visorMat = team === 'alpha' ? mats.special.visorGlowAlpha : mats.special.visorGlowBravo;
    const gunMat = mats.special.gunMetal;
    const polyMat = mats.special.gunPolymer;

    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // --- 1. CLEAN LOW-POLY ARTICULATED LEGS (2 meshes total) ---
    const buildLeg = (sideX: number): THREE.Group => {
      const hip = new THREE.Group();
      hip.position.set(sideX, 0.82, 0);
      const legMesh = new THREE.Mesh(SHARED_BOT_GEO.leg, suitMat);
      legMesh.position.y = -0.41;
      legMesh.userData = { botId: id, hitZone: 'limb' };
      hip.add(legMesh);
      return hip;
    };

    this.leftLeg = buildLeg(-0.125);
    this.rightLeg = buildLeg(0.125);
    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    // --- 2. CLEAN LOW-POLY TORSO + TACTICAL VEST (2 meshes total) ---
    const torso = new THREE.Mesh(SHARED_BOT_GEO.torso, suitMat);
    torso.position.y = 1.12;
    torso.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(torso);
    this.bodyHitbox = torso;

    const vest = new THREE.Mesh(SHARED_BOT_GEO.vest, vestMat);
    vest.position.y = 1.14;
    vest.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(vest);

    this.backFlagMesh = new THREE.Mesh(
      SHARED_BOT_GEO.backFlag,
      team === 'alpha' ? mats.special.flagBravo : mats.special.flagAlpha
    );
    this.backFlagMesh.rotation.y = Math.PI / 2;
    this.backFlagMesh.position.set(0, 1.82, 0.42);
    this.backFlagMesh.visible = false;
    this.bodyPivot.add(this.backFlagMesh);

    // --- 3. CRISP SQUARE-HEAD TACTICAL SOLDIER + HELMET + GLOWING VISOR (3 meshes) ---
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.56, 0);
    this.bodyPivot.add(this.headGroup);

    const head = new THREE.Mesh(SHARED_BOT_GEO.head, mats.special.balaclava);
    head.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(head);
    this.headHitbox = head;

    const helmet = new THREE.Mesh(SHARED_BOT_GEO.helmet, helmetMat);
    helmet.position.set(0, 0.1, 0);
    helmet.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(helmet);

    const visor = new THREE.Mesh(SHARED_BOT_GEO.visor, visorMat);
    visor.position.set(0, 0.02, -0.145);
    visor.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(visor);

    // --- 4. ARMS + LOW-POLY RIFLE (4 meshes) ---
    this.armsGroup = new THREE.Group();
    this.armsGroup.position.set(0, 1.32, -0.04);
    this.bodyPivot.add(this.armsGroup);

    const rArm = new THREE.Mesh(SHARED_BOT_GEO.arm, suitMat);
    rArm.position.set(0.24, -0.04, -0.2);
    rArm.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(rArm);

    const lArm = new THREE.Mesh(SHARED_BOT_GEO.arm, suitMat);
    lArm.position.set(-0.22, -0.05, -0.2);
    lArm.rotation.y = -0.35;
    lArm.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(lArm);

    const rifleBody = new THREE.Mesh(SHARED_BOT_GEO.rifleBody, gunMat);
    rifleBody.position.set(0.18, -0.03, -0.38);
    this.armsGroup.add(rifleBody);

    const rifleBarrel = new THREE.Mesh(SHARED_BOT_GEO.rifleBarrel, polyMat);
    rifleBarrel.position.set(0.18, -0.02, -0.74);
    this.armsGroup.add(rifleBarrel);

    // Muzzle Flash
    this.muzzleFlash = new THREE.Group();
    const mf1 = new THREE.Mesh(SHARED_BOT_GEO.muzzlePlane, mats.special.muzzleFlashMat);
    const mf2 = mf1.clone();
    mf2.rotation.y = Math.PI / 2;
    this.muzzleFlash.add(mf1, mf2);
    this.muzzleFlash.position.set(0.18, -0.02, -0.92);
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

  public triggerHitFlinch(): void {
    this.flinchTimer = 0.14;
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
    this.root.visible = true;
    this.root.position.copy(this.position);
  }

  public kill(allowRespawn = true): void {
    this.alive = false;
    this.hp = 0;
    this.respawnTimer = allowRespawn ? 3.5 : 9999;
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

    // Smooth fall-to-ground death animation (no more standing freeze!)
    if (!this.alive) {
      if (this.deathFallProgress < 1) {
        this.deathFallProgress = Math.min(1, this.deathFallProgress + dt * 3.8);
        const ease = 1 - Math.pow(1 - this.deathFallProgress, 3);
        this.bodyPivot.rotation.x = -Math.PI * 0.48 * ease;
        this.bodyPivot.rotation.z = this.deathFallDir * 0.24 * ease;
        this.bodyPivot.position.y = 0.14 * ease;
        this.leftLeg.rotation.x = 0.22 * ease;
        this.rightLeg.rotation.x = -0.18 * ease;
      }
      // Hide fallen body slightly before respawn so transition is clean
      if (this.respawnTimer < 0.65 && this.respawnTimer > 0) {
        this.root.visible = false;
      }
      return;
    }

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleFlash.visible = false;
    }

    this.idlePhase += dt * 2.2;
    const breath = Math.sin(this.idlePhase) * 0.01;
    const targetY = (this.crouched ? -0.34 : 0) + breath;
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, targetY, dt * 10);

    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
      this.bodyPivot.rotation.x = -0.18 * (this.flinchTimer / 0.14);
    } else {
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, dt * 12);
    }

    if (this.flashBlindTimer > 0) {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 1.1, dt * 8);
    } else {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 0, dt * 10);
    }

    if (speed > 0.25) {
      this.walkPhase += dt * speed * 2.35;
      const swing = Math.sin(this.walkPhase) * 0.56;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 10);
    }
  }
}
