import * as THREE from 'three';
import { BotEntity } from '../entities/BotEntity';
import { NavGraph } from '../map/NavGraph';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { VFXSystem } from '../effects/VFXSystem';
import { AudioEngine } from '../audio/AudioEngine';
import { Difficulty, DominationZone, GameMode, PingMarker, Team } from '../types';

export interface AIDamageCallbacks {
  onBotHitPlayer: (damage: number, sourcePos: THREE.Vector3, bot: BotEntity) => void;
  onBotHitBot: (
    attacker: BotEntity,
    victim: BotEntity,
    damage: number,
    hitPoint: THREE.Vector3,
    dir: THREE.Vector3,
    headshot: boolean
  ) => void;
  getRespawnPoint: (team: Team) => THREE.Vector3;
}

export class TacticalAI {
  private nav: NavGraph;
  private physics: PhysicsWorld;
  private destruction: DestructionSystem;
  private vfx: VFXSystem;
  private audio: AudioEngine;
  private callbacks: AIDamageCallbacks;

  constructor(
    nav: NavGraph,
    physics: PhysicsWorld,
    destruction: DestructionSystem,
    vfx: VFXSystem,
    audio: AudioEngine,
    callbacks: AIDamageCallbacks
  ) {
    this.nav = nav;
    this.physics = physics;
    this.destruction = destruction;
    this.vfx = vfx;
    this.audio = audio;
    this.callbacks = callbacks;
  }

  /**
   * Alert nearby bots when gunshots or breach explosions occur.
   */
  public notifySound(pos: THREE.Vector3, radius: number, bots: BotEntity[], sourceTeam?: Team): void {
    for (const b of bots) {
      if (!b.alive) continue;
      if (sourceTeam && b.team === sourceTeam) continue;
      if (b.position.distanceTo(pos) <= radius) {
        b.alertPos = pos.clone();
        b.alertTimer = 5.5;
      }
    }
  }

  private hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
    // Smoke grenade clouds block AI sight!
    if (this.vfx.isSegmentBlockedBySmoke(from, to)) return false;

    const diff = to.clone().sub(from);
    const dist = diff.length();
    if (dist < 0.25) return true;
    const dir = diff.divideScalar(dist);
    const hit = this.physics.castStaticRay(from, dir, dist - 0.22);
    return !hit;
  }

  private pickObjectivePosition(
    bot: BotEntity,
    mode: GameMode,
    domZones: DominationZone[],
    pings: PingMarker[],
    playerPos: THREE.Vector3
  ): THREE.Vector3 {
    // 1. Allied squad obeys player's tactical ping!
    if (bot.team === 'alpha') {
      const activePing = pings.find((p) => p.team === 'alpha' && p.kind === 'order');
      if (activePing) return activePing.position.clone();
    }

    // 2. Domination mode: smart capture / defend allocation!
    if (mode === 'domination' && domZones.length > 0) {
      const notOwned = domZones.filter((z) => z.owner !== bot.team);
      const contested = domZones.filter((z) => z.contested);

      // Prioritize contested zones or unowned zones
      if (contested.length > 0 && Math.random() < 0.65) {
        return contested[0].position.clone();
      }
      if (notOwned.length > 0) {
        // Pick weighted closest unowned zone so squads spread across A, B, C
        notOwned.sort(
          (a, b) => a.position.distanceTo(bot.position) - b.position.distanceTo(bot.position)
        );
        const pickIdx = Math.random() < 0.65 ? 0 : Math.floor(Math.random() * notOwned.length);
        const z = notOwned[pickIdx];
        return z.position.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 3.2, 0, (Math.random() - 0.5) * 3.2)
        );
      }
      // All zones owned -> patrol/defend random zone
      const z = domZones[Math.floor(Math.random() * domZones.length)];
      return z.position.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 3.5, 0, (Math.random() - 0.5) * 3.5)
      );
    }

    // 3. TDM mode: investigate alert sound, sweep interior rooms, or flank player
    if (bot.alertPos && bot.alertTimer > 0) {
      return bot.alertPos.clone();
    }

    const interiorNodes = Array.from(this.nav.nodes.values()).filter((n) => n.floor !== 'ext');
    if (bot.team === 'bravo' && Math.random() < 0.35) {
      return playerPos.clone();
    }
    if (interiorNodes.length > 0) {
      const chosen = interiorNodes[Math.floor(Math.random() * interiorNodes.length)];
      return chosen.pos.clone();
    }
    return new THREE.Vector3(0, 0, 0);
  }

  public update(
    dt: number,
    bots: BotEntity[],
    mode: GameMode,
    difficulty: Difficulty,
    domZones: DominationZone[],
    pings: PingMarker[],
    playerPos: THREE.Vector3,
    playerEye: THREE.Vector3,
    playerAlive: boolean
  ): void {
    const diffAccuracy = difficulty === 0 ? 0.14 : difficulty === 1 ? 0.082 : 0.046;
    const diffReaction = difficulty === 0 ? 0.42 : difficulty === 1 ? 0.26 : 0.14;
    const diffDmgScale = difficulty === 0 ? 0.45 : difficulty === 1 ? 0.68 : 0.92;

    for (const bot of bots) {
      // Handle Respawn
      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          bot.spawnAt(this.callbacks.getRespawnPoint(bot.team));
        }
        continue;
      }

      if (bot.flashBlindTimer > 0) {
        bot.flashBlindTimer = Math.max(0, bot.flashBlindTimer - dt);
        bot.updateVisuals(dt, 0);
        continue;
      }

      if (bot.alertTimer > 0) bot.alertTimer -= dt;
      if (bot.shootCooldown > 0) bot.shootCooldown -= dt;
      if (bot.repathTimer > 0) bot.repathTimer -= dt;
      if (bot.strafeTimer > 0) {
        bot.strafeTimer -= dt;
      } else {
        bot.strafeDir = Math.random() < 0.5 ? -1 : 1;
        bot.strafeTimer = 1.2 + Math.random() * 1.4;
      }

      const eye = bot.getEyePosition();

      // 1. Target Acquisition (check enemy bots + player if bot is Bravo)
      let enemyTarget: { pos: THREE.Vector3; isPlayer: boolean; bot?: BotEntity; dist: number } | null = null;
      let bestDist = 42;

      if (bot.team === 'bravo' && playerAlive) {
        const d = eye.distanceTo(playerEye);
        if (d < bestDist && this.hasLineOfSight(eye, playerEye)) {
          bestDist = d;
          enemyTarget = { pos: playerEye.clone(), isPlayer: true, dist: d };
        }
      }

      for (const other of bots) {
        if (!other.alive || other.team === bot.team) continue;
        const otherEye = other.getEyePosition();
        const d = eye.distanceTo(otherEye);
        if (d < bestDist && this.hasLineOfSight(eye, otherEye)) {
          bestDist = d;
          enemyTarget = { pos: otherEye, isPlayer: false, bot: other, dist: d };
        }
      }

      // 2. Combat Engagement vs Objective Pathfinding
      let movedSpeed = 0;

      if (enemyTarget) {
        // Face target smoothly
        const dx = enemyTarget.pos.x - bot.position.x;
        const dz = enemyTarget.pos.z - bot.position.z;
        const desiredYaw = Math.atan2(-dx, -dz);
        bot.yaw = lerpAngle(bot.yaw, desiredYaw, Math.min(1, dt * 11));
        bot.crouched = enemyTarget.dist > 14 && Math.random() < 0.02 ? !bot.crouched : bot.crouched;

        // Tactical combat strafe
        const right = new THREE.Vector3(Math.cos(bot.yaw), 0, -Math.sin(bot.yaw));
        const strafeStep = right.multiplyScalar(bot.strafeDir * 1.9 * dt);
        const testOrigin = new THREE.Vector3(bot.position.x, bot.position.y + 0.9, bot.position.z);
        if (!this.physics.castStaticRay(testOrigin, strafeStep.clone().normalize(), 0.55)) {
          bot.position.add(strafeStep);
          movedSpeed = 1.9;
        }

        // Fire burst
        if (bot.shootCooldown <= 0) {
          this.fireBotWeapon(
            bot,
            eye,
            enemyTarget,
            diffAccuracy,
            diffDmgScale,
            playerEye
          );
          if (bot.burstRemaining <= 0) {
            bot.burstRemaining = 3 + Math.floor(Math.random() * 4);
            bot.shootCooldown = diffReaction + Math.random() * 0.25;
          } else {
            bot.burstRemaining--;
            bot.shootCooldown = Math.max(0.09, 60 / bot.weapon.rpm);
          }
        }
      } else {
        bot.crouched = false;

        // Refresh path periodically
        if (bot.repathTimer <= 0 || bot.pathIndex >= bot.path.length) {
          const goal = this.pickObjectivePosition(bot, mode, domZones, pings, playerPos);
          bot.path = this.nav.findPath(bot.position, goal);
          bot.pathIndex = 0;
          bot.repathTimer = 2.8 + Math.random() * 1.8;
        }

        // Follow waypoints
        if (bot.pathIndex < bot.path.length) {
          const wp = bot.path[bot.pathIndex];
          const toWp = wp.clone().sub(bot.position);
          const horizDist = Math.hypot(toWp.x, toWp.z);
          const vertDist = Math.abs(toWp.y);

          if (horizDist < 0.95 && vertDist < 1.2) {
            bot.pathIndex++;
          } else {
            const desiredYaw = Math.atan2(-toWp.x, -toWp.z);
            bot.yaw = lerpAngle(bot.yaw, desiredYaw, Math.min(1, dt * 8));

            const moveSpeed = 3.85;
            const dir = toWp.clone().normalize();
            const step = dir.multiplyScalar(moveSpeed * dt);

            // Check if a destructible barricade is blocking this bot -> breach it!
            const aheadOrigin = new THREE.Vector3(bot.position.x, bot.position.y + 1.0, bot.position.z);
            const horizDir = new THREE.Vector3(dir.x, 0, dir.z);
            if (horizDir.lengthSq() > 0.01) {
              horizDir.normalize();
              for (const bar of this.destruction.barricades) {
                if (!bar.broken && bar.center.distanceTo(aheadOrigin) < 1.95) {
                  this.destruction.collapseBarricade(bar);
                  break;
                }
              }

              // Wall-slide check so bots never clip through walls/furniture
              const wallHit = this.physics.castStaticRay(aheadOrigin, horizDir, 0.55);
              if (wallHit) {
                // Slide along tangent perpendicular to blocking wall
                const sideA = new THREE.Vector3(-horizDir.z, 0, horizDir.x);
                const sideB = new THREE.Vector3(horizDir.z, 0, -horizDir.x);
                const useDir = !this.physics.castStaticRay(aheadOrigin, sideA, 0.65) ? sideA : sideB;
                bot.position.x += useDir.x * moveSpeed * 0.7 * dt;
                bot.position.z += useDir.z * moveSpeed * 0.7 * dt;
              } else {
                bot.position.add(step);
              }
            } else {
              bot.position.add(step);
            }
            movedSpeed = moveSpeed;

            // Gently snap Y to floor/stairs below
            const down = this.physics.castStaticRay(
              new THREE.Vector3(bot.position.x, bot.position.y + 1.1, bot.position.z),
              new THREE.Vector3(0, -1, 0),
              2.2
            );
            if (down) {
              bot.position.y = THREE.MathUtils.lerp(bot.position.y, down.point.y, Math.min(1, dt * 14));
            }
          }
        }
      }

      bot.updateVisuals(dt, movedSpeed);
    }
  }

  private fireBotWeapon(
    bot: BotEntity,
    eye: THREE.Vector3,
    target: { pos: THREE.Vector3; isPlayer: boolean; bot?: BotEntity; dist: number },
    spread: number,
    dmgScale: number,
    playerEye: THREE.Vector3
  ): void {
    bot.triggerMuzzleFlash();
    if (!bot.weapon.suppressed) {
      bot.lastLoudShotTime = performance.now() / 1000;
    }
    const muzzle = bot.getMuzzleWorldPosition();

    // Spatial occluded audio
    const occluded = !this.hasLineOfSight(muzzle, playerEye);
    this.audio.playGunshot(bot.weapon.category, bot.weapon.suppressed, muzzle, occluded);

    const aimDir = target.pos
      .clone()
      .sub(eye)
      .normalize()
      .add(
        new THREE.Vector3(
          (Math.random() - 0.5) * spread * 2,
          (Math.random() - 0.5) * spread * 2,
          (Math.random() - 0.5) * spread * 2
        )
      )
      .normalize();

    const endPt = eye.clone().addScaledVector(aimDir, target.dist);
    this.vfx.spawnTracer(muzzle, endPt, bot.team === 'alpha' ? 0x7dd3fc : 0xffaa55);

    // Accuracy hit check against target radius
    const toTarget = target.pos.clone().sub(eye);
    const proj = toTarget.dot(aimDir);
    if (proj > 0) {
      const closest = eye.clone().addScaledVector(aimDir, proj);
      const missDist = closest.distanceTo(target.pos);

      if (missDist < 0.42) {
        const isHeadshot = missDist < 0.13 && Math.random() < 0.35;
        const rawDmg = Math.round(bot.weapon.damage * dmgScale * (isHeadshot ? 1.65 : 0.72));

        if (target.isPlayer) {
          this.callbacks.onBotHitPlayer(rawDmg, muzzle, bot);
        } else if (target.bot && target.bot.alive) {
          this.callbacks.onBotHitBot(bot, target.bot, rawDmg, target.pos, aimDir, isHeadshot);
        }
      }
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
