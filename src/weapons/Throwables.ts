import * as THREE from 'three';
import { PhysicsWorld, DynamicBodyEntry } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { VFXSystem } from '../effects/VFXSystem';
import { AudioEngine } from '../audio/AudioEngine';
import { ThrowableType, Team } from '../types';
import { BotEntity } from '../entities/BotEntity';

interface ActiveGrenade {
  kind: ThrowableType | 'impact' | 'breach_rocket';
  ownerTeam: Team;
  ownerName: string;
  isPlayer: boolean;
  entry: DynamicBodyEntry;
  fuse: number;
  detonated: boolean;
  impactArmed: boolean;
}

interface ActiveProximityMine {
  pos: THREE.Vector3;
  ownerTeam: Team;
  ownerName: string;
  isPlayer: boolean;
  mesh: THREE.Group;
  armTimer: number;
  triggered: boolean;
}

export interface ExplosionCallback {
  onExplosionDamage: (
    center: THREE.Vector3,
    radius: number,
    maxDamage: number,
    ownerTeam: Team,
    ownerName: string,
    weaponLabel: string,
    isPlayer: boolean
  ) => void;
  onFlashbangDetonate: (center: THREE.Vector3, radius: number) => void;
}

export class ThrowablesSystem {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private destruction: DestructionSystem;
  private vfx: VFXSystem;
  private audio: AudioEngine;
  private callbacks: ExplosionCallback;

  private active: ActiveGrenade[] = [];
  private mines: ActiveProximityMine[] = [];

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    destruction: DestructionSystem,
    vfx: VFXSystem,
    audio: AudioEngine,
    callbacks: ExplosionCallback
  ) {
    this.scene = scene;
    this.physics = physics;
    this.destruction = destruction;
    this.vfx = vfx;
    this.audio = audio;
    this.callbacks = callbacks;
  }

  public clear(): void {
    for (const g of this.active) {
      this.physics.removeDynamicBody(g.entry, this.scene);
    }
    this.active = [];
    for (const m of this.mines) {
      this.scene.remove(m.mesh);
    }
    this.mines = [];
  }

  public throwGrenade(
    kind: ThrowableType | 'impact',
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    ownerTeam: Team,
    ownerName: string,
    isPlayer: boolean
  ): void {
    const color =
      kind === 'frag'
        ? 0x3f4f3a
        : kind === 'flash'
        ? 0xdbeafe
        : kind === 'smoke'
        ? 0x94a3b8
        : 0xf97316;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10),
      new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.65 })
    );
    const spawnPos = origin.clone().addScaledVector(dir, 0.65);
    mesh.position.copy(spawnPos);
    this.scene.add(mesh);

    const speed = kind === 'impact' ? 21 : 15.5;
    const vel = dir.clone().multiplyScalar(speed).add(new THREE.Vector3(0, 3.2, 0));

    const gObj: ActiveGrenade = {
      kind,
      ownerTeam,
      ownerName,
      isPlayer,
      entry: null as unknown as DynamicBodyEntry,
      fuse: kind === 'frag' ? 2.2 : kind === 'flash' ? 1.45 : kind === 'smoke' ? 1.35 : 4.0,
      detonated: false,
      impactArmed: kind === 'impact'
    };

    const entry = this.physics.spawnProjectileSphere(
      mesh,
      spawnPos,
      0.08,
      vel,
      5.0,
      kind === 'impact' ? 0.1 : 0.48,
      (pos) => {
        if (gObj.impactArmed && !gObj.detonated) {
          this.detonate(gObj, pos);
        } else {
          this.audio.playGrenadeBounce(pos);
        }
      }
    );
    gObj.entry = entry;
    this.active.push(gObj);
  }

  public fireBreachRound(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    ownerTeam: Team,
    ownerName: string,
    isPlayer: boolean
  ): void {
    const hit = this.physics.castStaticRay(origin, dir, 55);
    const target = hit ? hit.point : origin.clone().addScaledVector(dir, 30);

    this.vfx.spawnTracer(origin.clone().addScaledVector(dir, 0.4), target, 0xff7b29, false);

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff5500 })
    );
    marker.position.copy(target);
    this.scene.add(marker);
    this.audio.playSonarPing();

    setTimeout(() => {
      this.scene.remove(marker);
      this.destruction.blastRadius(target, 2.35, 300);
      this.vfx.spawnExplosion(target, 4.8);
      this.vfx.addCameraShake(0.6);
      this.audio.playExplosion(target, false);
      this.callbacks.onExplosionDamage(
        target,
        5.2,
        135,
        ownerTeam,
        ownerName,
        'M120 BREACH',
        isPlayer
      );
    }, 420);
  }

  /**
   * Hard-Breach Thermite Charge: sticks to walls/floors, sizzles with molten sparks, then blasts right through REINFORCED STEEL!
   */
  public deployThermiteCharge(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    ownerTeam: Team,
    ownerName: string,
    isPlayer: boolean
  ): boolean {
    const hit = this.physics.castStaticRay(origin, dir, 4.8);
    if (!hit) return false;
    const target = hit.point.clone();

    const charge = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.42, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0xff5a1f,
        emissive: new THREE.Color(0xff4500),
        emissiveIntensity: 2.2,
        roughness: 0.35
      })
    );
    charge.position.copy(target);
    charge.lookAt(origin);
    this.scene.add(charge);

    this.audio.playThermiteSizzle(target);
    const sparkInterval = window.setInterval(() => {
      this.vfx.spawnImpactSparks(target, dir.clone().negate(), 6, 0xffae33);
    }, 140);

    setTimeout(() => {
      window.clearInterval(sparkInterval);
      this.scene.remove(charge);
      // 1200 blast power cuts clean through reinforced steel (hp 420 * 0.45 resistance = 540 dmg!)
      this.destruction.blastRadius(target, 2.75, 1200);
      this.vfx.spawnExplosion(target, 6.4);
      this.vfx.addCameraShake(0.85);
      this.audio.playExplosion(target, false);
      this.callbacks.onExplosionDamage(
        target,
        5.8,
        160,
        ownerTeam,
        ownerName,
        'CHARGE THERMITE',
        isPlayer
      );
    }, 920);
    return true;
  }

  /**
   * Proximity Tactical Mine (FROST-K / defensive trap): arms in 1.1s and detonates when any enemy steps within 2.3m!
   */
  public deployProximityMine(
    feetPos: THREE.Vector3,
    ownerTeam: Team,
    ownerName: string,
    isPlayer: boolean
  ): void {
    const grp = new THREE.Group();
    grp.position.set(feetPos.x, feetPos.y + 0.05, feetPos.z);

    const puck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.21, 0.08, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e2530, metalness: 0.72, roughness: 0.35 })
    );
    grp.add(puck);

    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 8, 8),
      new THREE.MeshBasicMaterial({ color: ownerTeam === 'alpha' ? 0x38bdf8 : 0xf97316 })
    );
    led.position.y = 0.055;
    grp.add(led);

    this.scene.add(grp);
    this.audio.playSonarPing();

    this.mines.push({
      pos: feetPos.clone(),
      ownerTeam,
      ownerName,
      isPlayer,
      mesh: grp,
      armTimer: 1.1,
      triggered: false
    });
  }

  private detonate(g: ActiveGrenade, pos: THREE.Vector3): void {
    if (g.detonated) return;
    g.detonated = true;
    this.physics.removeDynamicBody(g.entry, this.scene);

    if (g.kind === 'frag') {
      this.destruction.blastRadius(pos, 2.5, 260);
      this.vfx.spawnExplosion(pos, 5.8);
      this.vfx.addCameraShake(0.75);
      this.audio.playExplosion(pos, false);
      this.callbacks.onExplosionDamage(
        pos,
        6.5,
        155,
        g.ownerTeam,
        g.ownerName,
        'GRENADE FRAG',
        g.isPlayer
      );
    } else if (g.kind === 'impact') {
      this.destruction.blastRadius(pos, 2.15, 260);
      this.vfx.spawnExplosion(pos, 4.0);
      this.vfx.addCameraShake(0.5);
      this.audio.playExplosion(pos, false);
      this.callbacks.onExplosionDamage(
        pos,
        4.4,
        85,
        g.ownerTeam,
        g.ownerName,
        'IMPACT C4',
        g.isPlayer
      );
    } else if (g.kind === 'flash') {
      this.vfx.spawnExplosion(pos, 2.2);
      this.audio.playExplosion(pos, false);
      this.callbacks.onFlashbangDetonate(pos, 15.0);
    } else if (g.kind === 'smoke') {
      this.vfx.spawnSmokeGrenadeCloud(pos, 15.0);
      this.audio.playStim();
    }
  }

  public update(
    dt: number,
    bots?: BotEntity[],
    playerPos?: THREE.Vector3,
    playerAlive?: boolean,
    playerTeam?: Team,
    isFfa = false
  ): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const g = this.active[i];
      if (g.detonated) {
        this.active.splice(i, 1);
        continue;
      }
      g.fuse -= dt;
      if (g.fuse <= 0) {
        const t = g.entry.body.translation();
        this.detonate(g, new THREE.Vector3(t.x, t.y, t.z));
        this.active.splice(i, 1);
      }
    }

    // Check armed proximity mines
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (m.armTimer > 0) {
        m.armTimer -= dt;
        continue;
      }
      let trigger = false;
      if (bots) {
        for (const b of bots) {
          if (!b.alive) continue;
          if (!isFfa && b.team === m.ownerTeam) continue;
          if (b.position.distanceTo(m.pos) < 2.45) {
            trigger = true;
            break;
          }
        }
      }
      if (!trigger && playerPos && playerAlive && !m.isPlayer && (isFfa || playerTeam !== m.ownerTeam)) {
        if (playerPos.distanceTo(m.pos) < 2.45) trigger = true;
      }
      if (trigger) {
        this.scene.remove(m.mesh);
        this.mines.splice(i, 1);
        this.destruction.blastRadius(m.pos, 2.0, 220);
        this.vfx.spawnExplosion(m.pos, 4.4);
        this.vfx.addCameraShake(0.55);
        this.audio.playExplosion(m.pos, false);
        this.callbacks.onExplosionDamage(
          m.pos,
          4.8,
          145,
          m.ownerTeam,
          m.ownerName,
          'MINE PROXIMITÉ',
          m.isPlayer
        );
      }
    }
  }
}
