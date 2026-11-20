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

  public root: THREE.Group;
  public headHitbox: THREE.Mesh;
  public bodyHitbox: THREE.Mesh;
  public muzzleFlash: THREE.Mesh;

  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private armsGroup: THREE.Group;
  private bodyPivot: THREE.Group;

  public position = new THREE.Vector3();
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
    scene: THREE.Scene
  ) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.operatorId = operatorId;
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

    // Legs (articulated hip pivots)
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.12, 0.82, 0);
    const lThigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.82, 0.18), suitMat);
    lThigh.position.y = -0.41;
    lThigh.castShadow = true;
    lThigh.userData = { botId: id, hitZone: 'limb' };
    this.leftLeg.add(lThigh);
    this.bodyPivot.add(this.leftLeg);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.12, 0.82, 0);
    const rThigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.82, 0.18), suitMat);
    rThigh.position.y = -0.41;
    rThigh.castShadow = true;
    rThigh.userData = { botId: id, hitZone: 'limb' };
    this.rightLeg.add(rThigh);
    this.bodyPivot.add(this.rightLeg);

    // Torso & Tactical Plate Carrier
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.25), suitMat);
    torso.position.y = 1.13;
    torso.castShadow = true;
    torso.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(torso);
    this.bodyHitbox = torso;

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.46, 0.29), vestMat);
    vest.position.y = 1.16;
    vest.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(vest);

    // Backpack
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.14), vestMat);
    pack.position.set(0, 1.18, 0.2);
    pack.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(pack);

    // Team shoulder patches (clear visual silhouette IFF)
    const patchL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.12), visorMat);
    patchL.position.set(-0.26, 1.32, 0);
    this.bodyPivot.add(patchL);
    const patchR = patchL.clone();
    patchR.position.x = 0.26;
    this.bodyPivot.add(patchR);

    // Head + Tactical Ballistic Helmet + Glowing Visor/NVG Goggles
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.24), mats.special.skinTone);
    head.position.y = 1.58;
    head.castShadow = true;
    head.userData = { botId: id, hitZone: 'head' };
    this.bodyPivot.add(head);
    this.headHitbox = head;

    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.17, 0.28), vestMat);
    helmet.position.set(0, 1.66, 0);
    helmet.userData = { botId: id, hitZone: 'head' };
    this.bodyPivot.add(helmet);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.065, 0.06), visorMat);
    visor.position.set(0, 1.6, -0.13);
    visor.userData = { botId: id, hitZone: 'head' };
    this.bodyPivot.add(visor);

    // Articulated Arms + 3D Rifle
    this.armsGroup = new THREE.Group();
    this.armsGroup.position.set(0, 1.32, -0.05);
    this.bodyPivot.add(this.armsGroup);

    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.42), suitMat);
    rArm.position.set(0.26, -0.05, -0.18);
    rArm.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(rArm);

    const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.42), suitMat);
    lArm.position.set(-0.2, -0.06, -0.22);
    lArm.rotation.y = 0.35;
    lArm.userData = { botId: id, hitZone: 'limb' };
    this.armsGroup.add(lArm);

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.72), gunMat);
    gun.position.set(0.18, -0.04, -0.45);
    this.armsGroup.add(gun);

    this.muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe070 })
    );
    this.muzzleFlash.position.set(0.18, -0.04, -0.85);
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
    this.hp = this.maxHp;
    this.alive = true;
    this.crouched = false;
    this.flashBlindTimer = 0;
    this.respawnTimer = 0;
    this.path = [];
    this.pathIndex = 0;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.root.visible = true;
    this.root.position.copy(this.position);
  }

  public kill(): void {
    this.alive = false;
    this.hp = 0;
    this.respawnTimer = 4.5;
    this.muzzleFlash.visible = false;
    // Dramatic fall-back death collapse
    this.bodyPivot.rotation.x = -Math.PI * 0.48;
    this.bodyPivot.position.y = 0.22;
  }

  public triggerMuzzleFlash(): void {
    this.muzzleFlash.visible = true;
    this.muzzleTimer = 0.055;
  }

  public updateVisuals(dt: number, speed: number): void {
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    if (!this.alive) return;

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleFlash.visible = false;
    }

    // Crouch lowering
    const targetY = this.crouched ? -0.35 : 0;
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, targetY, dt * 10);

    // Flashbang blind pose (arms raised covering eyes!)
    if (this.flashBlindTimer > 0) {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 1.15, dt * 8);
    } else {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 0, dt * 10);
    }

    // Stride leg animation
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
