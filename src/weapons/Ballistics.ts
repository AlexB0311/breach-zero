import * as THREE from 'three';
import { WeaponSpec, Team } from '../types';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { VFXSystem } from '../effects/VFXSystem';
import { BotEntity } from '../entities/BotEntity';

export interface ShotOutcome {
  hitBot?: BotEntity;
  headshot: boolean;
  killed: boolean;
  wallbang: boolean;
  hitPoint?: THREE.Vector3;
}

export class Ballistics {
  private raycaster = new THREE.Raycaster();
  private destruction: DestructionSystem;
  private vfx: VFXSystem;

  constructor(destruction: DestructionSystem, vfx: VFXSystem) {
    this.destruction = destruction;
    this.vfx = vfx;
  }

  /**
   * Fires a player weapon (single bullet or multi-pellet shotgun) with:
   * - True soft-wall/barricade micro-destruction
   * - Bullet penetration (Wallbang!) with damage scaling
   * - Exact Head / Body / Limb hitbox detection
   */
  public firePlayerWeapon(
    origin: THREE.Vector3,
    muzzleWorldPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    weapon: WeaponSpec,
    isAds: boolean,
    isCrouched: boolean,
    bots: BotEntity[],
    staticMeshes: THREE.Object3D[],
    onDamageBot: (
      bot: BotEntity,
      damage: number,
      hitPoint: THREE.Vector3,
      dir: THREE.Vector3,
      headshot: boolean,
      wallbang: boolean
    ) => boolean // returns true if killed
  ): ShotOutcome {
    const pellets = weapon.pellets ?? 1;
    const baseSpread = (isAds ? weapon.spreadAds : weapon.spreadHip) * (isCrouched ? 0.72 : 1.0);

    const summary: ShotOutcome = { headshot: false, killed: false, wallbang: false };

    // Collect enemy bot meshes + destructibles + static map geometry
    const botRoots = bots.filter((b) => b.alive && b.team === 'bravo').map((b) => b.root);
    const targets: THREE.Object3D[] = [
      ...botRoots,
      ...this.destruction.raycastTargets,
      ...staticMeshes
    ];

    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(forwardDir, up).normalize();
    const realUp = new THREE.Vector3().crossVectors(right, forwardDir).normalize();

    for (let p = 0; p < pellets; p++) {
      const rx = (Math.random() - 0.5) * 2 * baseSpread;
      const ry = (Math.random() - 0.5) * 2 * baseSpread;
      const dir = forwardDir
        .clone()
        .addScaledVector(right, rx)
        .addScaledVector(realUp, ry)
        .normalize();

      this.raycaster.set(origin, dir);
      this.raycaster.near = 0.08;
      this.raycaster.far = 110;

      const hits = this.raycaster.intersectObjects(targets, true);
      let dmgMult = 1.0;
      let passedWall = false;
      let endPoint = origin.clone().addScaledVector(dir, 75);

      for (const hit of hits) {
        const obj = hit.object;
        const normal = hit.face
          ? hit.face.normal.clone().transformDirection(obj.matrixWorld).normalize()
          : dir.clone().negate();

        // 1. Check Bot Hit
        if (obj.userData?.botId) {
          const bot = bots.find((b) => b.id === obj.userData.botId);
          if (bot && bot.alive && bot.team === 'bravo') {
            const zone = obj.userData.hitZone as 'head' | 'body' | 'limb';
            const mult = zone === 'head' ? weapon.headshotMult : zone === 'limb' ? 0.8 : 1.0;
            const finalDmg = Math.round(weapon.damage * mult * dmgMult);
            const isHs = zone === 'head';
            const killed = onDamageBot(bot, finalDmg, hit.point, dir, isHs, passedWall);

            summary.hitBot = bot;
            if (isHs) summary.headshot = true;
            if (killed) summary.killed = true;
            if (passedWall) summary.wallbang = true;

            this.vfx.spawnBloodSpray(hit.point, dir, isHs ? 20 : 12);
            // Project blood splatter onto wall behind bot!
            this.projectBloodBehind(hit.point, dir, staticMeshes);
            endPoint = hit.point.clone();
            break;
          }
          continue;
        }

        // 2. Check Destructible (Soft Wall Cell / Barricade Plank / Glass / Hatch / Light)
        if (obj.userData?.destructible) {
          const res = this.destruction.handleHit(
            obj,
            hit.point,
            normal,
            weapon.destructionPower * (pellets > 1 ? 0.42 : 1.0)
          );
          if (res.handled) {
            if (res.canPenetrate && weapon.penetration > 0.25) {
              // WALLBANG! Continue ray past soft wall / barricade with reduced damage!
              dmgMult *= weapon.penetration;
              passedWall = true;
              continue;
            }
            endPoint = hit.point.clone();
            break;
          }
        }

        // 3. Solid World Impact (Concrete / Brick / Metal / Wood)
        const surf = obj.userData?.surface ?? 'concrete';
        this.vfx.spawnBulletHole(hit.point, normal);
        if (surf === 'metal') {
          this.vfx.spawnImpactSparks(hit.point, normal, 9, 0xffe588);
        } else if (surf === 'wood') {
          this.vfx.spawnDustBurst(hit.point, normal, 2, 0.35);
        } else {
          this.vfx.spawnImpactSparks(hit.point, normal, 5, 0xffd180);
          this.vfx.spawnDustBurst(hit.point, normal, 2, 0.4);
        }
        endPoint = hit.point.clone();
        break;
      }

      // Draw crisp glowing tracer for visible tactical feedback
      if (p === 0 || p % 2 === 0) {
        this.vfx.spawnTracer(muzzleWorldPos, endPoint, passedWall ? 0xff9a3c : 0xffe888);
      }
    }

    return summary;
  }

  private projectBloodBehind(
    hitPoint: THREE.Vector3,
    shotDir: THREE.Vector3,
    staticMeshes: THREE.Object3D[]
  ): void {
    const r = new THREE.Raycaster(hitPoint, shotDir, 0.1, 3.8);
    const wallHits = r.intersectObjects(
      [...staticMeshes, ...this.destruction.raycastTargets],
      false
    );
    if (wallHits.length > 0) {
      const wh = wallHits[0];
      const n = wh.face
        ? wh.face.normal.clone().transformDirection(wh.object.matrixWorld).normalize()
        : shotDir.clone().negate();
      this.vfx.spawnBloodDecal(wh.point, n, 0.8);
    }
  }
}
