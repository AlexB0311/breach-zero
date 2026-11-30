import * as THREE from 'three';
import { BotEntity } from '../entities/BotEntity';
import { NavGraph } from '../map/NavGraph';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { VFXSystem } from '../effects/VFXSystem';
import { AudioEngine } from '../audio/AudioEngine';
import {
  BombPhase,
  BombSite,
  CtfFlag,
  Difficulty,
  DominationZone,
  GameMode,
  HardpointSpot,
  PingMarker,
  Team
} from '../types';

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

  public notifySound(pos: THREE.Vector3, radius: number, bots: BotEntity[], sourceTeam?: Team): void {
    for (const b of bots) {
      if (!b.alive || b.isRemotePlayer) continue;
      if (sourceTeam && b.team === sourceTeam) continue;
      if (b.position.distanceTo(pos) <= radius) {
        b.alertPos = pos.clone();
        b.alertTimer = 5.5;
      }
    }
  }

  private hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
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
    bombPhase: BombPhase,
    plantedSite: BombSite | null,
    domZones: DominationZone[],
    activeHardpoint: HardpointSpot | null,
    bombSites: BombSite[],
    ctfFlags: CtfFlag[],
    pings: PingMarker[],
    playerPos: THREE.Vector3,
    playerTeam: Team
  ): THREE.Vector3 {
    // 1. Allied bots obey player's tactical ping (non-FFA modes)
    if (mode !== 'gungame' && bot.team === playerTeam) {
      const activePing = pings.find((p) => p.team === playerTeam && p.kind === 'order');
      if (activePing) return activePing.position.clone();
    }

    // 2. BOMB MODE (R6 Siege)
    if (mode === 'bomb' && bombSites.length > 0) {
      if (plantedSite) {
        return plantedSite.position.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 3.0, 0, (Math.random() - 0.5) * 3.0)
        );
      }
      if (bot.team === 'bravo') {
        const site = bombSites[bot.id.charCodeAt(bot.id.length - 1) % bombSites.length];
        return site.position.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 4.5, 0, (Math.random() - 0.5) * 4.5)
        );
      } else {
        if (bombPhase === 'prep') return bot.position.clone();
        const site = bombSites[Math.random() < 0.55 ? 0 : 1];
        return site.position.clone();
      }
    }

    // 3. HARDPOINT (COD Rotating Capture Point)
    if (mode === 'hardpoint' && activeHardpoint) {
      return activeHardpoint.position.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 3.2, 0, (Math.random() - 0.5) * 3.2)
      );
    }

    // 4. CAPTURE THE FLAG (CTF)
    if (mode === 'ctf' && ctfFlags.length === 2) {
      const ownFlag = ctfFlags.find((f) => f.team === bot.team)!;
      const enemyFlag = ctfFlags.find((f) => f.team !== bot.team)!;
      if (enemyFlag.carrierId === bot.id) return ownFlag.homePos.clone();
      if (ownFlag.state !== 'home' && Math.random() < 0.65) return ownFlag.position.clone();
      return enemyFlag.position.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 2.5, 0, (Math.random() - 0.5) * 2.5)
      );
    }

    // 5. DOMINATION
    if (mode === 'domination' && domZones.length > 0) {
      const notOwned = domZones.filter((z) => z.owner !== bot.team);
      const contested = domZones.filter((z) => z.contested);
      if (contested.length > 0 && Math.random() < 0.65) {
        return contested[0].position.clone();
      }
      if (notOwned.length > 0) {
        notOwned.sort((a, b) => a.position.distanceTo(bot.position) - b.position.distanceTo(bot.position));
        const pick = Math.random() < 0.65 ? 0 : Math.floor(Math.random() * notOwned.length);
        return notOwned[pick].position.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 3.0, 0, (Math.random() - 0.5) * 3.0)
        );
      }
      const z = domZones[Math.floor(Math.random() * domZones.length)];
      return z.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3.5, 0, (Math.random() - 0.5) * 3.5));
    }

    // 6. TDM & GUN GAME (FFA)
    if (bot.alertPos && bot.alertTimer > 0) return bot.alertPos.clone();
    const interiorNodes = Array.from(this.nav.nodes.values()).filter((n) => n.floor !== 'ext');
    if ((mode === 'gungame' || bot.team !== playerTeam) && Math.random() < 0.35) return playerPos.clone();
    if (interiorNodes.length > 0) {
      return interiorNodes[Math.floor(Math.random() * interiorNodes.length)].pos.clone();
    }
    return new THREE.Vector3(0, 0, 0);
  }

  public update(
    dt: number,
    bots: BotEntity[],
    mode: GameMode,
    bombPhase: BombPhase,
    plantedSite: BombSite | null,
    difficulty: Difficulty,
    domZones: DominationZone[],
    activeHardpoint: HardpointSpot | null,
    bombSites: BombSite[],
    ctfFlags: CtfFlag[],
    pings: PingMarker[],
    playerPos: THREE.Vector3,
    playerEye: THREE.Vector3,
    playerAlive: boolean,
    playerTeam: Team
  ): void {
    const diffAccuracy = difficulty === 0 ? 0.14 : difficulty === 1 ? 0.082 : 0.046;
    const diffReaction = difficulty === 0 ? 0.42 : difficulty === 1 ? 0.26 : 0.14;
    const diffDmgScale = difficulty === 0 ? 0.45 : difficulty === 1 ? 0.68 : 0.92;
    const allowRespawn = mode !== 'bomb';
    const isFfa = mode === 'gungame';

    for (const bot of bots) {
      if (bot.isRemotePlayer) {
        bot.updateVisuals(dt, 0);
        continue;
      }

      if (!bot.alive) {
        bot.updateVisuals(dt, 0);
        if (allowRespawn) {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) {
            bot.spawnAt(this.callbacks.getRespawnPoint(bot.team));
          }
        }
        continue;
      }

      if (bot.flashBlindTimer > 0) {
        bot.flashBlindTimer = Math.max(0, bot.flashBlindTimer - dt);
        bot.updateVisuals(dt, 0);
        continue;
      }

      if (mode === 'bomb' && bombPhase === 'prep' && bot.team === 'alpha') {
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
      let enemyTarget: { pos: THREE.Vector3; isPlayer: boolean; bot?: BotEntity; dist: number } | null = null;
      let bestDist = 44;

      const combatEnabled = !(mode === 'bomb' && bombPhase === 'prep');

      if (combatEnabled) {
        if ((isFfa || bot.team !== playerTeam) && playerAlive) {
          const d = eye.distanceTo(playerEye);
          if (d < bestDist && this.hasLineOfSight(eye, playerEye)) {
            bestDist = d;
            enemyTarget = { pos: playerEye.clone(), isPlayer: true, dist: d };
          }
        }

        for (const other of bots) {
          if (!other.alive || other.id === bot.id) continue;
          if (!isFfa && other.team === bot.team) continue;
          const otherEye = other.getEyePosition();
          const d = eye.distanceTo(otherEye);
          if (d < bestDist && this.hasLineOfSight(eye, otherEye)) {
            bestDist = d;
            enemyTarget = { pos: otherEye, isPlayer: false, bot: other, dist: d };
          }
        }
      }

      let movedSpeed = 0;

      if (enemyTarget) {
        const dx = enemyTarget.pos.x - bot.position.x;
        const dz = enemyTarget.pos.z - bot.position.z;
        const desiredYaw = Math.atan2(-dx, -dz);
        bot.yaw = lerpAngle(bot.yaw, desiredYaw, Math.min(1, dt * 11));
        bot.crouched = enemyTarget.dist > 14 && Math.random() < 0.02 ? !bot.crouched : bot.crouched;

        const right = new THREE.Vector3(Math.cos(bot.yaw), 0, -Math.sin(bot.yaw));
        const strafeStep = right.multiplyScalar(bot.strafeDir * 1.9 * dt);
        const testOrigin = new THREE.Vector3(bot.position.x, bot.position.y + 0.9, bot.position.z);
        if (!this.physics.castStaticRay(testOrigin, strafeStep.clone().normalize(), 0.55)) {
          bot.position.add(strafeStep);
          movedSpeed = 1.9;
        }

        if (bot.shootCooldown <= 0) {
          this.fireBotWeapon(bot, eye, enemyTarget, diffAccuracy, diffDmgScale, playerEye);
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

        if (bot.repathTimer <= 0 || bot.pathIndex >= bot.path.length) {
          const goal = this.pickObjectivePosition(
            bot,
            mode,
            bombPhase,
            plantedSite,
            domZones,
            activeHardpoint,
            bombSites,
            ctfFlags,
            pings,
            playerPos,
            playerTeam
          );
          bot.path = this.nav.findPath(bot.position, goal);
          bot.pathIndex = 0;
          bot.repathTimer = 2.6 + Math.random() * 1.6;
        }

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

            const moveSpeed = 3.95;
            const dir = toWp.clone().normalize();
            const step = dir.multiplyScalar(moveSpeed * dt);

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

              const wallHit = this.physics.castStaticRay(aheadOrigin, horizDir, 0.55);
              if (wallHit) {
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
    // Subtle realistic bot tracer frequency (~28%, NEVER on suppressed weapons!)
    if (!bot.weapon.suppressed && Math.random() < 0.28) {
      this.vfx.spawnTracer(muzzle, endPt, bot.team === 'alpha' ? 0x93c5fd : 0xffbd75, true);
    }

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
