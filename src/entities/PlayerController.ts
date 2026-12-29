import * as THREE from 'three';
import {
  CustomLoadout,
  GadgetType,
  GameConfig,
  OperatorSpec,
  RappelAnchor,
  ThrowableType,
  WeaponSpec
} from '../types';
import { getOperatorById } from '../config/operators';
import { buildCustomizedWeapon } from '../config/loadouts';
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
  public activePrimary: WeaponSpec;
  public activeSecondary: WeaponSpec;
  public activeGadgetType: GadgetType;
  public activeGadgetName: string;
  public activeThrowableType: ThrowableType;
  public activeThrowableName: string;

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
  public leanTarget = 0;
  public leanCurrent = 0;

  // Rappelling state
  public rappelling = false;
  public activeRappel: RappelAnchor | null = null;
  public rappelT = 0;
  public nearbyRappel: RappelAnchor | null = null;

  // Combat timers & effects
  public shootCooldown = 0;
  public reloading = false;
  public reloadTimer = 0;
  public reloadDuration = 2.0;
  public flashIntensity = 0;
  public bloodFlash = 0;
  public hitChromatic = 0;
  public adrenalineTimer = 0;
  public footstepAccum = 0;

  // V4 Tactical Slide & Landing Weight Physics
  public slideTimer = 0;
  public slideBlend = 0;
  private slideDir = new THREE.Vector3();
  private landingDip = 0;
  private wasGrounded = true;

  // Input flags (Keyboard + Mouse + Gamepad + Touch merged cleanly!)
  public keys = new Set<string>();
  public mouseDownLeft = false;
  public analogForward = 0;
  public analogRight = 0;
  public analogSprint = false;
  public jumpQueued = false;
  private semiAutoLock = false;
  private currentLoadout: CustomLoadout | null = null;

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
    this.activePrimary = this.operator.primary;
    this.activeSecondary = this.operator.secondary;
    this.activeGadgetType = this.operator.gadget.type;
    this.activeGadgetName = this.operator.gadget.name;
    this.activeThrowableType = this.operator.throwable.type;
    this.activeThrowableName = this.operator.throwable.name;
    this.ammo = {
      primary: { mag: this.activePrimary.magSize, reserve: this.activePrimary.reserveMax },
      secondary: { mag: this.activeSecondary.magSize, reserve: this.activeSecondary.reserveMax }
    };
    this.applyOperator(this.operator.id);
  }

  public getCurrentWeapon(): WeaponSpec {
    return this.activeSlot === 'primary' ? this.activePrimary : this.activeSecondary;
  }

  public getCurrentAmmo(): PlayerAmmoSlot {
    return this.ammo[this.activeSlot];
  }

  public applyLoadout(loadout: CustomLoadout): void {
    this.currentLoadout = loadout;
    this.operator = getOperatorById(loadout.operatorId);
    this.activePrimary = buildCustomizedWeapon(loadout.primaryId, loadout.primaryCustom);
    this.activeSecondary = buildCustomizedWeapon(loadout.secondaryId, loadout.secondaryCustom);
    this.activeGadgetType = loadout.gadgetOverride ?? this.operator.gadget.type;
    this.activeGadgetName = this.operator.gadget.name;
    this.activeThrowableType = loadout.throwableType;
    this.activeThrowableName =
      loadout.throwableType === 'frag'
        ? 'Grenade Frag'
        : loadout.throwableType === 'flash'
        ? 'Flashbang'
        : 'Fumigène';

    this.maxHp = 85 + this.operator.armor * 15;
    this.hp = this.maxHp;
    this.activeSlot = 'primary';
    this.ammo = {
      primary: { mag: this.activePrimary.magSize, reserve: this.activePrimary.reserveMax },
      secondary: { mag: this.activeSecondary.magSize, reserve: this.activeSecondary.reserveMax }
    };
    this.gadgetCount = this.operator.gadget.count;
    this.throwableCount = this.operator.throwable.count;
    this.reloading = false;
    this.reloadTimer = 0;
    this.viewmodel.equip(this.activePrimary);
  }

  public applyOperator(operatorId: string): void {
    this.currentLoadout = null;
    this.operator = getOperatorById(operatorId);
    this.activePrimary = this.operator.primary;
    this.activeSecondary = this.operator.secondary;
    this.activeGadgetType = this.operator.gadget.type;
    this.activeGadgetName = this.operator.gadget.name;
    this.activeThrowableType = this.operator.throwable.type;
    this.activeThrowableName = this.operator.throwable.name;

    this.maxHp = 85 + this.operator.armor * 15;
    this.hp = this.maxHp;
    this.activeSlot = 'primary';
    this.ammo = {
      primary: { mag: this.activePrimary.magSize, reserve: this.activePrimary.reserveMax },
      secondary: { mag: this.activeSecondary.magSize, reserve: this.activeSecondary.reserveMax }
    };
    this.gadgetCount = this.operator.gadget.count;
    this.throwableCount = this.operator.throwable.count;
    this.reloading = false;
    this.reloadTimer = 0;
    this.viewmodel.equip(this.activePrimary);
  }

  /**
   * Used by Gun Game to seamlessly upgrade player's weapon on every kill!
   */
  public equipDirectWeapon(spec: WeaponSpec): void {
    this.activeSlot = 'primary';
    this.activePrimary = spec;
    this.ammo.primary = { mag: spec.magSize, reserve: spec.reserveMax };
    this.reloading = false;
    this.reloadTimer = 0;
    this.viewmodel.equip(spec);
    this.audio.playReload();
  }

  public spawnAt(pos: THREE.Vector3, lookYaw = 0, loadout?: CustomLoadout | null): void {
    const useLoadout = loadout !== undefined ? loadout : this.currentLoadout;
    if (useLoadout) {
      this.applyLoadout(useLoadout);
    } else {
      this.applyOperator(this.config.operatorId);
    }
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
    this.adrenalineTimer = 0;
    this.slideTimer = 0;
    this.slideBlend = 0;
    this.landingDip = 0;
    this.wasGrounded = true;
    this.jumpQueued = false;
    this.physics.setPlayerCrouch(false);
    this.physics.teleportPlayer(pos);
    this.viewmodel.setVisible(true);
  }

  public resetInputs(): void {
    this.keys.clear();
    this.onLeftMouseUp();
    this.analogForward = 0;
    this.analogRight = 0;
    this.analogSprint = false;
    this.jumpQueued = false;
    this.ads = false;
    this.sprinting = false;
    this.leanTarget = 0;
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

  public applyLookDelta(deltaYaw: number, deltaPitch: number): void {
    if (!this.alive) return;
    this.yaw += deltaYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + deltaPitch, -1.48, 1.48);
    this.viewmodel.addLookSway(-deltaYaw * 240, -deltaPitch * 240);
  }

  public toggleCrouchOrSlide(): void {
    if (!this.alive || this.rappelling) return;
    if (!this.crouched && this.sprinting && this.grounded && this.slideTimer <= 0) {
      // Tactical Combat Slide!
      this.slideTimer = 0.58;
      this.crouched = true;
      this.physics.setPlayerCrouch(true);
      this.slideDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
      this.audio.playFootstep('concrete', true);
      return;
    }
    this.slideTimer = 0;
    this.crouched = !this.crouched;
    this.physics.setPlayerCrouch(this.crouched);
  }

  public queueJump(): void {
    if (!this.alive) return;
    if (this.crouched) {
      this.crouched = false;
      this.slideTimer = 0;
      this.physics.setPlayerCrouch(false);
    }
    this.jumpQueued = true;
  }

  /**
   * Smart Console/Mobile Aim Assist (Rotational Magnetism + Friction — strictly disabled on Mouse!).
   * Uses Rapier static raycast line-of-sight verification so it NEVER pulls through solid walls.
   */
  public applyAimAssist(
    dt: number,
    targets: { alive: boolean; team: string; position: THREE.Vector3; getEyePosition: () => THREE.Vector3 }[],
    playerTeam: string,
    isFfa: boolean,
    isAimingStickOrTouch: boolean
  ): number {
    if (!this.alive || !this.config.aimAssist) return 1.0;
    const eye = this.camera.position;
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const maxAngle = this.ads ? 0.16 : 0.13; // ~9° ADS / 7.5° hipfire cone

    let bestAngle = maxAngle;
    let bestTargetPt: THREE.Vector3 | null = null;
    let bestDist = 42;

    for (const t of targets) {
      if (!t.alive) continue;
      if (!isFfa && t.team === playerTeam) continue;
      const chest = t.getEyePosition().clone();
      chest.y -= 0.28; // Aim assist centers on upper chest (player can still flick up for headshots!)
      const toT = chest.clone().sub(eye);
      const dist = toT.length();
      if (dist < 1.2 || dist > 42) continue;
      const dir = toT.divideScalar(dist);
      const dot = THREE.MathUtils.clamp(look.dot(dir), -1, 1);
      const angle = Math.acos(dot);
      if (angle < bestAngle) {
        // Verify clear line of sight (no tracking through walls!)
        const blocked = this.physics.castStaticRay(eye, dir, dist - 0.35);
        if (!blocked) {
          bestAngle = angle;
          bestTargetPt = chest;
          bestDist = dist;
        }
      }
    }

    if (!bestTargetPt) return 1.0;

    // Gentle rotational magnetism pull when actively steering/aiming
    if (isAimingStickOrTouch || this.ads) {
      const toBest = bestTargetPt.clone().sub(eye);
      const desiredYaw = Math.atan2(-toBest.x, -toBest.z);
      const horizDist = Math.hypot(toBest.x, toBest.z);
      const desiredPitch = Math.atan2(toBest.y, Math.max(0.1, horizDist));

      let dYaw = ((desiredYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const dPitch = desiredPitch - this.pitch;

      const strength = (this.ads ? 4.6 : 2.5) * (1 - bestAngle / maxAngle) * Math.min(1, 22 / bestDist);
      this.yaw += dYaw * Math.min(0.28, dt * strength);
      this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch * Math.min(0.24, dt * strength * 0.85), -1.48, 1.48);
    }

    // Target aim friction slowdown multiplier (0.58 at dead-center -> 1.0 at cone edge)
    return 0.58 + 0.42 * (bestAngle / maxAngle);
  }

  public toggleLean(dir: -1 | 1): void {
    this.leanTarget = this.leanTarget === dir ? 0 : dir;
  }

  public tryToggleRappel(anchors: RappelAnchor[]): boolean {
    if (!this.alive) return false;

    if (this.rappelling && this.activeRappel) {
      if (this.rappelT > 0.72) {
        this.physics.teleportPlayer(this.activeRappel.entryPos);
      } else {
        this.physics.teleportPlayer(this.activeRappel.bottomPos);
      }
      this.rappelling = false;
      this.activeRappel = null;
      this.verticalVel = 0;
      return true;
    }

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
    let forward = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    if (Math.abs(this.analogForward) > 0.01) forward = THREE.MathUtils.clamp(forward + this.analogForward, -1, 1);
    if (Math.abs(this.analogRight) > 0.01) right = THREE.MathUtils.clamp(right + this.analogRight, -1, 1);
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

    const adsScale = this.ads ? 0.45 : 1.0;
    const crouchScale = this.crouched ? 0.78 : 1.0;
    const adrScale = this.adrenalineTimer > 0 ? 0.65 : 1.0;
    const pitchKick = w.recoilPitch * adsScale * crouchScale * adrScale * (0.85 + Math.random() * 0.3);
    const yawKick = (Math.random() - 0.5) * 2 * w.recoilYaw * adsScale * crouchScale * adrScale;

    this.pitch = Math.min(1.48, this.pitch + pitchKick);
    this.yaw += yawKick;
    this.viewmodel.triggerShot(pitchKick, yawKick);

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
      this.adrenalineTimer = 0;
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

  public activateAdrenaline(): void {
    if (!this.alive) return;
    this.adrenalineTimer = 8.5;
    this.hp = Math.min(145, this.hp + 20);
    this.audio.playAdrenalineRush();
  }

  public applyFlash(intensity: number): void {
    if (!this.alive) return;
    this.flashIntensity = Math.min(1.0, Math.max(this.flashIntensity, intensity));
    this.audio.playFlashbangRing(intensity);
  }

  public getFloorLabel(): string {
    const feet = this.physics.getPlayerFeetPosition();
    if (this.config.mapId === 'alpine_chalet') {
      if (Math.abs(feet.x) > 14.2 || Math.abs(feet.z) > 11.2) {
        if (feet.y < -1.2) return 'RAMPE NEIGE GARAGE';
        return 'EXTÉRIEUR · NEIGE ALPINE';
      }
      if (feet.y < -1.5) return 'SOUS-SOL · CAVE & GARAGE';
      if (feet.y < 2.6) return 'RDC · CHEMINÉE & BAR';
      return '1ER ÉTAGE · SUITE & BIBLIOTHÈQUE';
    }
    if (this.config.mapId === 'metro_labs') {
      if (feet.y > 2.8) return 'NIVEAU +1 · PASSERELLE CONTRÔLE';
      if (feet.x > 8.4) return 'NIVEAU 0 · LABO BIO-CONFINEMENT';
      if (feet.x < -8.4) return 'NIVEAU 0 · QUAI OUEST';
      return 'NIVEAU 0 · RAMES MÉTRO CENTRALES';
    }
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
    this.flashIntensity = Math.max(0, this.flashIntensity - dt * 0.28);
    this.bloodFlash = Math.max(0, this.bloodFlash - dt * 1.15);
    this.hitChromatic = Math.max(0, this.hitChromatic - dt * 3.0);
    if (this.adrenalineTimer > 0) this.adrenalineTimer = Math.max(0, this.adrenalineTimer - dt);

    if (this.shootCooldown > 0) this.shootCooldown = Math.max(0, this.shootCooldown - dt);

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

    const { forward, right } = this.getMovementInput();
    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
    }
    this.slideBlend = THREE.MathUtils.lerp(this.slideBlend, this.slideTimer > 0 ? 1 : 0, Math.min(1, dt * 14));

    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.analogSprint) &&
      forward > 0.25 &&
      !this.ads &&
      !this.crouched &&
      !this.rappelling &&
      this.slideTimer <= 0;
    this.sprinting = wantsSprint;

    this.crouchBlend = THREE.MathUtils.lerp(this.crouchBlend, this.crouched ? 1 : 0, Math.min(1, dt * 12));

    let moveRatio = 0;

    if (this.rappelling && this.activeRappel) {
      this.rappelT = THREE.MathUtils.clamp(this.rappelT + forward * dt * 0.48, 0, 1);
      const pos = this.activeRappel.bottomPos
        .clone()
        .lerp(this.activeRappel.topPos, this.rappelT);
      this.physics.teleportPlayer(pos);
      moveRatio = Math.abs(forward) * 0.4;
    } else {
      const speedMult = (0.88 + this.operator.speed * 0.08) * (this.adrenalineTimer > 0 ? 1.28 : 1.0);
      let moveSpeed = (this.crouched ? 3.2 : this.ads ? 3.6 : this.sprinting ? 7.6 : 5.4) * speedMult;

      const fwdVec = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      let wish = new THREE.Vector3()
        .addScaledVector(fwdVec, forward)
        .addScaledVector(rightVec, right);

      if (this.slideTimer > 0) {
        const t = this.slideTimer / 0.58;
        moveSpeed = (4.2 + 5.1 * t) * speedMult;
        wish.copy(this.slideDir);
      } else if (wish.lengthSq() > 1) {
        wish.normalize();
      }

      if ((this.keys.has('Space') || this.jumpQueued) && this.grounded && !this.crouched) {
        this.verticalVel = 7.4;
        this.grounded = false;
      }
      this.jumpQueued = false;

      const prevVelY = this.verticalVel;
      this.verticalVel = Math.max(-28, this.verticalVel - 22.0 * dt);
      const desired = new THREE.Vector3(
        wish.x * moveSpeed * dt,
        this.verticalVel * dt,
        wish.z * moveSpeed * dt
      );

      const res = this.physics.movePlayer(desired);
      this.grounded = res.grounded;
      if (this.grounded && !this.wasGrounded && prevVelY < -3.5) {
        this.landingDip = Math.min(0.14, Math.abs(prevVelY) * 0.011);
        this.audio.playFootstep('concrete', true);
      }
      this.wasGrounded = this.grounded;
      if (this.grounded && this.verticalVel < 0) {
        this.verticalVel = -1.2;
      }

      const horizMoved = Math.hypot(res.moved.x, res.moved.z);
      moveRatio = Math.min(1, horizMoved / Math.max(0.001, moveSpeed * dt));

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

    this.landingDip = THREE.MathUtils.lerp(this.landingDip, 0, Math.min(1, dt * 11));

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

    const shake = this.vfx.getShakeAmount() * 0.055;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    this.camera.position.copy(eyeBase).addScaledVector(rightWorld, safeLean);
    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY - this.landingDip;

    const roll = -this.leanCurrent * 0.19 - this.slideBlend * 0.08;
    this.camera.rotation.set(this.pitch + shakeY * 0.4, this.yaw + shakeX * 0.4, roll, 'YXZ');

    const w = this.getCurrentWeapon();
    const boostFov = (this.adrenalineTimer > 0 ? 5 : 0) + this.slideBlend * 5.5;
    const targetFov = this.ads && !this.reloading ? w.adsFov : this.config.fov + boostFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 14));
      this.camera.updateProjectionMatrix();
    }

    this.viewmodel.update(dt, this.ads, moveRatio, this.sprinting, this.leanCurrent, this.slideBlend);
  }
}
