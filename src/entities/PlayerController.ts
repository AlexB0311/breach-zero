import * as THREE from 'three';
import { GameConfig, OperatorSpec, RappelAnchor, WeaponSpec } from '../types';
import { getOperatorById } from '../config/operators';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { AudioEngine } from '../audio/AudioEngine';
import { WeaponViewmodel } from '../weapons/WeaponViewmodel';
import { VFXSystem } from '../effects/VFXSystem';

export interface PlayerAmmoSlot {
  mag: number;
  reserve: number;
}

export class PlayerController {
  public operator: OperatorSpec;
  public activeSlot: 'primary' | 'secondary' = 'primary';
  public ammo: Record<'primary' | 'secondary', PlayerAmmoSlot>;
  public gadgetCount = 0;
  public throwableCount = 0;

  public hp = 100;
  public maxHp = 100;
  public alive = true;
  public respawnTimer = 0;

  public yaw = 0;
  public pitch = 0;
  public verticalVel = 0;
  public grounded = true;
  public crouched = false;
  public crouchBlend = 0;
  public sprinting = false;
  public ads = false;
  public leanTarget = 0; // -1 left, 0 center, +1 right
  public leanCurrent = 0;

  // Rappelling state
  public rappelling = false;
  public activeRappel: RappelAnchor | null = null;
  public rappelT = 0; // 0 bottom -> 1 top
  public nearbyRappel: RappelAnchor | null = null;

  // Combat timers & effects
  public shootCooldown = 0;
  public reloading = false;
  public reloadTimer = 0;
  public reloadDuration = 2.0;
  public flashIntensity = 0;
  public bloodFlash = 0;
  public hitChromatic = 0;
  public footstepAccum = 0;

  // Input flags
  public keys = new Set<string>();
  public mouseDownLeft = false;
  private semiAutoLock = false;

  private physics: PhysicsWorld;
  private audio: AudioEngine;
  private viewmodel: WeaponViewmodel;
  private vfx: VFXSystem;
  private camera: THREE.PerspectiveCamera;
  private config: GameConfig;

  constructor(
    config: GameConfig,
    physics: PhysicsWorld,
    audio: AudioEngine,
    viewmodel: WeaponViewmodel,
    vfx: VFXSystem,
    camera: THREE.PerspectiveCamera
  ) {
    this.config = config;
    this.physics = physics;
    this.audio = audio;
    this.viewmodel = viewmodel;
    this.vfx = vfx;
    this.camera = camera;

    this.operator = getOperatorById(config.operatorId);
    this.ammo = {
      primary: { mag: this.operator.primary.magSize, reserve: this.operator.primary.reserveMax },
      secondary: { mag: this.operator.secondary.magSize, reserve: this.operator.secondary.reserveMax }
    };
    this.applyOperator(this.operator.id);
  }

  public getCurrentWeapon(): WeaponSpec {
    return this.activeSlot === 'primary' ? this.operator.primary : this.operator.secondary;
  }

  public getCurrentAmmo(): PlayerAmmoSlot {
    return this.ammo[this.activeSlot];
  }

  public applyOperator(operatorId: string): void {
    this.operator = getOperatorById(operatorId);
    this.maxHp = 85 + this.operator.armor * 15; // 100 / 115 / 130
    this.hp = this.maxHp;
    this.activeSlot = 'primary';
    this.ammo = {
      primary: { mag: this.operator.primary.magSize, reserve: this.operator.primary.reserveMax },
      secondary: { mag: this.operator.secondary.magSize, reserve: this.operator.secondary.reserveMax }
    };
    this.gadgetCount = this.operator.gadget.count;
    this.throwableCount = this.operator.throwable.count;
    this.reloading = false;
    this.reloadTimer = 0;
    this.viewmodel.equip(this.operator.primary);
  }

  public spawnAt(pos: THREE.Vector3, lookYaw = 0): void {
    this.applyOperator(this.config.operatorId);
    this.alive = true;
    this.respawnTimer = 0;
    this.yaw = lookYaw;
    this.pitch = 0;
    this.verticalVel = 0;
    this.crouched = false;
    this.crouchBlend = 0;
    this.ads = false;
    this.leanTarget = 0;
    this.leanCurrent = 0;
    this.rappelling = false;
    this.activeRappel = null;
    this.flashIntensity = 0;
    this.bloodFlash = 0;
    this.hitChromatic = 0;
    this.physics.setPlayerCrouch(false);
    this.physics.teleportPlayer(pos);
    this.viewmodel.setVisible(true);
  }

  public switchWeapon(slot: 'primary' | 'secondary'): void {
    if (this.activeSlot === slot || !this.alive) return;
    this.activeSlot = slot;
    this.reloading = false;
    this.reloadTimer = 0;
    this.ads = false;
    this.viewmodel.equip(this.getCurrentWeapon());
    this.audio.playReload();
  }

  public startReload(): void {
    if (this.reloading || !this.alive) return;
    const w = this.getCurrentWeapon();
    const slot = this.getCurrentAmmo();
    if (slot.mag >= w.magSize || slot.reserve <= 0) return;
    this.reloading = true;
    this.reloadDuration = w.reloadTime;
    this.reloadTimer = w.reloadTime;
    this.ads = false;
    this.audio.playReload();
  }

  public onMouseMove(dx: number, dy: number): void {
    if (!this.alive) return;
    const sens =
      this.config.sensitivity * (this.ads ? this.config.adsSensitivity : 1.0) * 0.0021;
    const inv = this.config.invertY ? 1 : -1;
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * sens * inv, -1.48, 1.48);
    this.viewmodel.addLookSway(dx, dy);
  }

  public toggleLean(dir: -1 | 1): void {
    this.leanTarget = this.leanTarget === dir ? 0 : dir;
  }

  public tryToggleRappel(anchors: RappelAnchor[]): boolean {
    if (!this.alive) return false;

    // Exit rappel
    if (this.rappelling && this.activeRappel) {
      if (this.rappelT > 0.72) {
        // Vault straight inside 1st-floor window!
        this.physics.teleportPlayer(this.activeRappel.entryPos);
      } else {
        this.physics.teleportPlayer(this.activeRappel.bottomPos);
      }
      this.rappelling = false;
      this.activeRappel = null;
      this.verticalVel = 0;
      return true;
    }

    // Enter rappel if close to any anchor bottom or top
    const feet = this.physics.getPlayerFeetPosition();
    for (const a of anchors) {
      if (feet.distanceTo(a.bottomPos) < 2.4) {
        this.rappelling = true;
        this.activeRappel = a;
        this.rappelT = 0.08;
        this.crouched = false;
        this.physics.setPlayerCrouch(false);
        this.audio.playMeleeSwing();
        return true;
      }
    }
    return false;
  }

  public getMovementInput(): { forward: number; right: number } {
    // Support BOTH AZERTY (KeyW is Z on physical AZERTY, KeyA is Q) & QWERTY cleanly via event.code!
    // Physical keyboard codes: KeyW = forward, KeyS = back, KeyA = left, KeyD = right on BOTH AZERTY & QWERTY!
    let forward = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    return { forward, right };
  }

  public canFire(): boolean {
    if (!this.alive || this.reloading || this.shootCooldown > 0) return false;
    const w = this.getCurrentWeapon();
    if (!w.automatic && this.semiAutoLock) return false;
    const slot = this.getCurrentAmmo();
    if (slot.mag <= 0) {
      this.startReload();
      return false;
    }
    return true;
  }

  public consumeShot(): WeaponSpec {
    const w = this.getCurrentWeapon();
    const slot = this.getCurrentAmmo();
    slot.mag--;
    this.shootCooldown = 60 / w.rpm;
    if (!w.automatic) this.semiAutoLock = true;

    // Recoil kick on camera + viewmodel
    const adsScale = this.ads ? 0.45 : 1.0;
    const crouchScale = this.crouched ? 0.78 : 1.0;
    const pitchKick = w.recoilPitch * adsScale * crouchScale * (0.85 + Math.random() * 0.3);
    const yawKick = (Math.random() - 0.5) * 2 * w.recoilYaw * adsScale * crouchScale;

    this.pitch = Math.min(1.48, this.pitch + pitchKick);
    this.yaw += yawKick;
    this.viewmodel.triggerShot(pitchKick, yawKick);

    // Eject physical brass shell casing
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const ejectPos = this.camera.position
      .clone()
      .addScaledVector(right, 0.24)
      .addScaledVector(up, -0.11)
      .addScaledVector(fwd, 0.32);
    this.vfx.spawnShellCasing(ejectPos, right, up);

    return w;
  }

  public onLeftMouseUp(): void {
    this.mouseDownLeft = false;
    this.semiAutoLock = false;
  }

  public takeDamage(amount: number): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.bloodFlash = Math.min(1, this.bloodFlash + 0.55);
    this.hitChromatic = Math.min(1, this.hitChromatic + 0.65);
    this.vfx.addCameraShake(0.24);
    if (this.hp <= 0) {
      this.alive = false;
      this.ads = false;
      this.rappelling = false;
      this.activeRappel = null;
      this.respawnTimer = 3.2;
      this.viewmodel.setVisible(false);
      return true;
    }
    return false;
  }

  public applyOverheal(amount: number): void {
    if (!this.alive) return;
    this.hp = Math.min(145, this.hp + amount);
    this.audio.playStim();
  }

  public applyFlash(intensity: number): void {
    if (!this.alive) return;
    this.flashIntensity = Math.min(1.0, Math.max(this.flashIntensity, intensity));
    this.audio.playFlashbangRing(intensity);
  }

  public getFloorLabel(): string {
    const feet = this.physics.getPlayerFeetPosition();
    if (this.config.mapId === 'citadel_bank') {
      if (Math.abs(feet.x) > 16.2 || Math.abs(feet.z) > 12.2) return 'PARVIS BANQUE';
      if (feet.y < -1.5) return 'SOUS-SOL · SALLE DES COFFRES';
      if (feet.y < 2.8) return 'RDC · GRAND ATRIUM';
      return '1ER ÉTAGE · MEZZANINE / PDG';
    }
    if (this.config.mapId === 'port_kraken') {
      if (feet.y > 2.6) return 'PASSERELLE / TOUR DISPATCH';
      if (feet.x < -8 && Math.abs(feet.z) < 12) return 'ENTREPÔT OUEST';
      if (feet.x > 10 && Math.abs(feet.z) < 10) return 'HANGAR EST';
      return 'COUR CARGO · CONTENEURS';
    }
    if (Math.abs(feet.x) > 13.2 || Math.abs(feet.z) > 10.2) {
      if (feet.y < -1.2) return 'RAMPE GARAGE';
      return 'EXTÉRIEUR COUR';
    }
    if (feet.y < -1.5) return 'SOUS-SOL · GARAGE';
    if (feet.y < 2.4) return 'RDC · SALON / CUISINE';
    return '1ER ÉTAGE · OPS / CHAMBRE';
  }

  public update(dt: number, rappelAnchors: RappelAnchor[], droneActive: boolean): void {
    // Decay visual effects
    this.flashIntensity = Math.max(0, this.flashIntensity - dt * 0.28);
    this.bloodFlash = Math.max(0, this.bloodFlash - dt * 1.15);
    this.hitChromatic = Math.max(0, this.hitChromatic - dt * 3.0);

    if (this.shootCooldown > 0) this.shootCooldown = Math.max(0, this.shootCooldown - dt);

    // Reload timer
    if (this.reloading) {
      this.reloadTimer -= dt;
      const p = 1 - Math.max(0, this.reloadTimer) / this.reloadDuration;
      this.viewmodel.setReloadState(true, p);
      if (this.reloadTimer <= 0) {
        const w = this.getCurrentWeapon();
        const slot = this.getCurrentAmmo();
        const needed = w.magSize - slot.mag;
        const load = Math.min(needed, slot.reserve);
        slot.mag += load;
        slot.reserve -= load;
        this.reloading = false;
        this.viewmodel.setReloadState(false, 0);
      }
    } else {
      this.viewmodel.setReloadState(false, 0);
    }

    if (!this.alive || droneActive) return;

    // Movement
    const { forward, right } = this.getMovementInput();
    const wantsSprint = this.keys.has('ShiftLeft') && forward > 0 && !this.ads && !this.crouched && !this.rappelling;
    this.sprinting = wantsSprint;

    this.crouchBlend = THREE.MathUtils.lerp(this.crouchBlend, this.crouched ? 1 : 0, Math.min(1, dt * 12));

    let moveRatio = 0;

    if (this.rappelling && this.activeRappel) {
      // Climb up/down along facade rope!
      this.rappelT = THREE.MathUtils.clamp(this.rappelT + forward * dt * 0.48, 0, 1);
      const pos = this.activeRappel.bottomPos
        .clone()
        .lerp(this.activeRappel.topPos, this.rappelT);
      this.physics.teleportPlayer(pos);
      moveRatio = Math.abs(forward) * 0.4;
    } else {
      // Standard Rapier3D kinematic FPS movement with stair step-climbing
      const speedMult = 0.88 + this.operator.speed * 0.08;
      const baseSpeed = this.crouched ? 3.2 : this.ads ? 3.6 : this.sprinting ? 7.6 : 5.4;
      const moveSpeed = baseSpeed * speedMult;

      const fwdVec = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const wish = new THREE.Vector3()
        .addScaledVector(fwdVec, forward)
        .addScaledVector(rightVec, right);
      if (wish.lengthSq() > 1) wish.normalize();

      // Jump
      if (this.keys.has('Space') && this.grounded && !this.crouched) {
        this.verticalVel = 7.4;
        this.grounded = false;
      }

      // Gravity
      this.verticalVel = Math.max(-28, this.verticalVel - 22.0 * dt);
      const desired = new THREE.Vector3(
        wish.x * moveSpeed * dt,
        this.verticalVel * dt,
        wish.z * moveSpeed * dt
      );

      const res = this.physics.movePlayer(desired);
      this.grounded = res.grounded;
      if (this.grounded && this.verticalVel < 0) {
        this.verticalVel = -1.2; // gentle ground stick
      }

      const horizMoved = Math.hypot(res.moved.x, res.moved.z);
      moveRatio = Math.min(1, horizMoved / Math.max(0.001, moveSpeed * dt));

      // Footstep audio cadence
      if (this.grounded && horizMoved > 0.005 && !this.crouched) {
        this.footstepAccum += horizMoved;
        const stride = this.sprinting ? 2.15 : 1.75;
        if (this.footstepAccum >= stride) {
          this.footstepAccum = 0;
          const feet = this.physics.getPlayerFeetPosition();
          const surf =
            Math.abs(feet.x) > 13 || Math.abs(feet.z) > 10
              ? 'asphalt'
              : feet.y < -1.5
              ? 'concrete'
              : 'wood';
          this.audio.playFootstep(surf, this.sprinting);
        }
      }
    }

    // Check nearby rappel anchors for contextual prompt
    const feetPos = this.physics.getPlayerFeetPosition();
    this.nearbyRappel = null;
    if (!this.rappelling) {
      for (const a of rappelAnchors) {
        if (feetPos.distanceTo(a.bottomPos) < 2.4) {
          this.nearbyRappel = a;
          break;
        }
      }
    }

    // Smooth R6 Leaning with wall-collision clamp!
    this.leanCurrent = THREE.MathUtils.lerp(this.leanCurrent, this.leanTarget, Math.min(1, dt * 12));
    const eyeBase = this.physics.getPlayerEyePosition(this.crouchBlend);

    const rightWorld = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let safeLean = this.leanCurrent * 0.42;
    if (Math.abs(safeLean) > 0.02) {
      const leanDir = rightWorld.clone().multiplyScalar(Math.sign(safeLean));
      const hit = this.physics.castStaticRay(eyeBase, leanDir, Math.abs(safeLean) + 0.16);
      if (hit) {
        safeLean = Math.sign(safeLean) * Math.max(0, hit.distance - 0.16);
      }
    }

    // Apply camera shake
    const shake = this.vfx.cameraShake * 0.045;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    this.camera.position.copy(eyeBase).addScaledVector(rightWorld, safeLean);
    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;

    const roll = -this.leanCurrent * 0.19;
    this.camera.rotation.set(this.pitch + shakeY * 0.4, this.yaw + shakeX * 0.4, roll, 'YXZ');

    // Smooth FOV zoom on ADS
    const w = this.getCurrentWeapon();
    const targetFov = this.ads && !this.reloading ? w.adsFov : this.config.fov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 14));
      this.camera.updateProjectionMatrix();
    }

    // Update 3D weapon viewmodel
    this.viewmodel.update(dt, this.ads, moveRatio, this.sprinting, this.leanCurrent);
  }
}
