import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { Team, WeaponSpec } from '../types';
import { getOperatorById } from '../config/operators';

// Shared low-poly tactical soldier geometries (allocated ONCE for ALL bots -> 5x fewer draw calls, ultra-fluid mobile FPS!)
const SHARED_BOT_GEO = {
  leg: new THREE.BoxGeometry(0.155, 0.78, 0.175),
  boot: new THREE.BoxGeometry(0.17, 0.14, 0.25),
  torso: new THREE.BoxGeometry(0.42, 0.56, 0.25),
  vest: new THREE.BoxGeometry(0.46, 0.42, 0.31),
  pack: new THREE.BoxGeometry(0.28, 0.36, 0.14),
  shoulderPad: new THREE.BoxGeometry(0.15, 0.12, 0.22),
  head: new THREE.BoxGeometry(0.26, 0.26, 0.26),
  helmet: new THREE.BoxGeometry(0.30, 0.15, 0.30),
  visor: new THREE.BoxGeometry(0.24, 0.075, 0.04),
  collar: new THREE.BoxGeometry(0.28, 0.06, 0.24),
  arm: new THREE.BoxGeometry(0.125, 0.125, 0.44),
  rifleBody: new THREE.BoxGeometry(0.055, 0.085, 0.48),
  rifleBarrel: new THREE.BoxGeometry(0.028, 0.028, 0.32),
  rifleOptic: new THREE.BoxGeometry(0.042, 0.042, 0.11),
  rifleMag: new THREE.BoxGeometry(0.032, 0.13, 0.055),
  muzzlePlane: new THREE.PlaneGeometry(0.24, 0.24),
  backFlag: new THREE.PlaneGeometry(0.92, 0.62),
  contactShadow: new THREE.PlaneGeometry(0.96, 0.96)
};

let sharedContactShadowMat: THREE.MeshBasicMaterial | null = null;
function getContactShadowMat(): THREE.MeshBasicMaterial {
  if (sharedContactShadowMat) return sharedContactShadowMat;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  sharedContactShadowMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false
  });
  return sharedContactShadowMat;
}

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
  private contactShadowMesh: THREE.Mesh;
  private visualParts: THREE.Object3D[] = [];
  private customModelRoot: THREE.Group | null = null;
  private customLeftLeg: THREE.Object3D | null = null;
  private customRightLeg: THREE.Object3D | null = null;
  private customHead: THREE.Object3D | null = null;
  private customArms: THREE.Object3D | null = null;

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

    // Grounded contact shadow decal (anchors operator on floor even on Mobile/Low!)
    this.contactShadowMesh = new THREE.Mesh(SHARED_BOT_GEO.contactShadow, getContactShadowMat());
    this.contactShadowMesh.rotation.x = -Math.PI / 2;
    this.contactShadowMesh.position.y = 0.025;
    this.root.add(this.contactShadowMesh);

    // --- 1. TACTICAL ARTICULATED LEGS + BOOTS ---
    const buildLeg = (sideX: number): THREE.Group => {
      const hip = new THREE.Group();
      hip.position.set(sideX, 0.82, 0);
      const legMesh = new THREE.Mesh(SHARED_BOT_GEO.leg, suitMat);
      legMesh.position.y = -0.41;
      legMesh.userData = { botId: id, hitZone: 'limb' };
      hip.add(legMesh);
      const boot = new THREE.Mesh(SHARED_BOT_GEO.boot, vestMat);
      boot.position.set(0, -0.75, -0.04);
      boot.userData = { botId: id, hitZone: 'limb' };
      hip.add(boot);
      return hip;
    };

    this.leftLeg = buildLeg(-0.125);
    this.rightLeg = buildLeg(0.125);
    this.bodyPivot.add(this.leftLeg, this.rightLeg);
    this.visualParts.push(this.leftLeg, this.rightLeg);

    // --- 2. TORSO + PLATE CARRIER + BACKPACK + SHOULDER PADS ---
    const torso = new THREE.Mesh(SHARED_BOT_GEO.torso, suitMat);
    torso.position.y = 1.12;
    torso.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(torso);
    this.bodyHitbox = torso;

    const vest = new THREE.Mesh(SHARED_BOT_GEO.vest, vestMat);
    vest.position.y = 1.14;
    vest.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(vest);

    const pack = new THREE.Mesh(SHARED_BOT_GEO.pack, vestMat);
    pack.position.set(0, 1.14, 0.21);
    pack.userData = { botId: id, hitZone: 'body' };
    this.bodyPivot.add(pack);

    const collar = new THREE.Mesh(SHARED_BOT_GEO.collar, helmetMat);
    collar.position.set(0, 1.40, 0);
    this.bodyPivot.add(collar);

    const lPad = new THREE.Mesh(SHARED_BOT_GEO.shoulderPad, helmetMat);
    lPad.position.set(-0.27, 1.32, 0);
    const rPad = new THREE.Mesh(SHARED_BOT_GEO.shoulderPad, helmetMat);
    rPad.position.set(0.27, 1.32, 0);
    this.bodyPivot.add(lPad, rPad);
    this.visualParts.push(vest, pack, collar, lPad, rPad);

    this.backFlagMesh = new THREE.Mesh(
      SHARED_BOT_GEO.backFlag,
      team === 'alpha' ? mats.special.flagBravo : mats.special.flagAlpha
    );
    this.backFlagMesh.rotation.y = Math.PI / 2;
    this.backFlagMesh.position.set(0, 1.82, 0.42);
    this.backFlagMesh.visible = false;
    this.bodyPivot.add(this.backFlagMesh);

    // --- 3. TACTICAL OPERATOR HEAD + HELMET + GLOWING VISOR ---
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.56, 0);
    this.bodyPivot.add(this.headGroup);
    this.visualParts.push(this.headGroup);

    const head = new THREE.Mesh(SHARED_BOT_GEO.head, mats.special.balaclava);
    head.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(head);
    this.headHitbox = head;

    const helmet = new THREE.Mesh(SHARED_BOT_GEO.helmet, helmetMat);
    helmet.position.set(0, 0.095, 0.005);
    helmet.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(helmet);

    const visor = new THREE.Mesh(SHARED_BOT_GEO.visor, visorMat);
    visor.position.set(0, 0.02, -0.14);
    visor.userData = { botId: id, hitZone: 'head' };
    this.headGroup.add(visor);

    // --- 4. ARMS + TACTICAL RIFLE (BODY + BARREL + OPTIC + MAG) ---
    this.armsGroup = new THREE.Group();
    this.armsGroup.position.set(0, 1.32, -0.04);
    this.bodyPivot.add(this.armsGroup);
    this.visualParts.push(this.armsGroup);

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

    const rifleOptic = new THREE.Mesh(SHARED_BOT_GEO.rifleOptic, polyMat);
    rifleOptic.position.set(0.18, 0.03, -0.36);
    this.armsGroup.add(rifleOptic);

    const rifleMag = new THREE.Mesh(SHARED_BOT_GEO.rifleMag, polyMat);
    rifleMag.position.set(0.18, -0.11, -0.44);
    rifleMag.rotation.x = 0.22;
    this.armsGroup.add(rifleMag);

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

  /**
   * Optional Blender GLB visual swap while keeping existing raycast hitboxes,
   * limb animations, muzzle flash, and team uniform/visor tint intact.
   */
  public applyCustomModel(glbRoot: THREE.Object3D): void {
    if (this.customModelRoot) {
      this.bodyPivot.remove(this.customModelRoot);
      this.customModelRoot = null;
      this.customLeftLeg = null;
      this.customRightLeg = null;
      this.customHead = null;
      this.customArms = null;
    }
    const wrapper = new THREE.Group();
    const isAlpha = this.team === 'alpha';
    const visorColor = isAlpha ? 0x38bdf8 : 0xf97316;
    const visorEmissive = isAlpha ? 0x0ea5e9 : 0xea580c;
    const suitTint = isAlpha ? 0x24344c : 0x3c342b;
    const helmetTint = isAlpha ? 0x1b2638 : 0x2b2723;

    // Tint cloned GLB visor + suit/helmet materials per team for instant friend/foe readability
    glbRoot.traverse((obj) => {
      if (obj.name === 'Op_LeftLeg') this.customLeftLeg = obj;
      else if (obj.name === 'Op_RightLeg') this.customRightLeg = obj;
      else if (obj.name === 'Op_Head') this.customHead = obj;
      else if (obj.name === 'Op_Arms') this.customArms = obj;

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const m = mesh.material as THREE.MeshStandardMaterial;
        const mName = (m?.name || '').toLowerCase();
        if (mName.includes('opvisor') || mName.includes('visor')) {
          const cloned = m.clone();
          cloned.color.setHex(visorColor);
          cloned.emissive.setHex(visorEmissive);
          cloned.emissiveIntensity = 1.9;
          cloned.userData.disposable = true;
          mesh.material = cloned;
        } else if (mName.includes('opsuit')) {
          const cloned = m.clone();
          cloned.color.setHex(suitTint);
          cloned.userData.disposable = true;
          mesh.material = cloned;
        } else if (mName.includes('ophelmet')) {
          const cloned = m.clone();
          cloned.color.setHex(helmetTint);
          cloned.userData.disposable = true;
          mesh.material = cloned;
        }
      }
    });

    wrapper.add(glbRoot);
    this.customModelRoot = wrapper;
    this.bodyPivot.add(wrapper);

    // Keep bodyHitbox & headHitbox raycastable (visible=true, material.visible=false)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    hitMat.userData.disposable = true;
    this.bodyHitbox.visible = true;
    this.bodyHitbox.material = hitMat;
    this.headHitbox.visible = true;
    this.headHitbox.material = hitMat;

    // Position muzzle flash at sculpted carbine barrel tip (glTF forward = -Z!)
    this.muzzleFlash.position.set(0.18, -0.025, -1.04);

    // Hide primitive body parts except headGroup/armsGroup containers so headHitbox & muzzleFlash stay active
    for (const part of this.visualParts) {
      if (part === this.headGroup) {
        part.children.forEach((ch) => {
          if (ch !== this.headHitbox) ch.visible = false;
        });
      } else if (part === this.armsGroup) {
        part.children.forEach((ch) => {
          if (ch !== this.muzzleFlash) ch.visible = false;
        });
      } else {
        part.visible = false;
      }
    }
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
    this.contactShadowMesh.visible = true;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);
    if (this.customLeftLeg) this.customLeftLeg.rotation.set(0, 0, 0);
    if (this.customRightLeg) this.customRightLeg.rotation.set(0, 0, 0);
    if (this.customArms) this.customArms.rotation.set(0, 0, 0);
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

    // Smooth fall-to-ground death animation
    if (!this.alive) {
      if (this.deathFallProgress < 1) {
        this.deathFallProgress = Math.min(1, this.deathFallProgress + dt * 3.8);
        const ease = 1 - Math.pow(1 - this.deathFallProgress, 3);
        this.bodyPivot.rotation.x = -Math.PI * 0.48 * ease;
        this.bodyPivot.rotation.z = this.deathFallDir * 0.24 * ease;
        this.bodyPivot.position.y = 0.14 * ease;
        this.leftLeg.rotation.x = 0.22 * ease;
        this.rightLeg.rotation.x = -0.18 * ease;
        if (this.customLeftLeg) this.customLeftLeg.rotation.x = 0.22 * ease;
        if (this.customRightLeg) this.customRightLeg.rotation.x = -0.18 * ease;
        this.contactShadowMesh.scale.setScalar(1 + 0.4 * ease);
      }
      if (this.respawnTimer < 0.65 && this.respawnTimer > 0) {
        this.root.visible = false;
      }
      return;
    }

    this.contactShadowMesh.scale.setScalar(this.crouched ? 1.12 : 1.0);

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
      if (this.customArms) this.customArms.rotation.x = this.armsGroup.rotation.x;
    } else {
      this.armsGroup.rotation.x = THREE.MathUtils.lerp(this.armsGroup.rotation.x, 0, dt * 10);
      if (this.customArms) this.customArms.rotation.x = this.armsGroup.rotation.x;
    }

    if (speed > 0.25) {
      this.walkPhase += dt * speed * 2.35;
      const swing = Math.sin(this.walkPhase) * 0.56;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      if (this.customLeftLeg) this.customLeftLeg.rotation.x = swing;
      if (this.customRightLeg) this.customRightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 10);
      if (this.customLeftLeg) this.customLeftLeg.rotation.x = this.leftLeg.rotation.x;
      if (this.customRightLeg) this.customRightLeg.rotation.x = this.rightLeg.rotation.x;
    }
  }
}
