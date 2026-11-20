import * as THREE from 'three';
import { PhysicsWorld, DynamicBodyEntry } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { VFXSystem } from '../effects/VFXSystem';
import { AudioEngine } from '../audio/AudioEngine';
import { ThrowableType, Team } from '../types';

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
    // High-velocity Ash M120 breach projectile: raycast immediate impact + short delay detonation!
    const hit = this.physics.castStaticRay(origin, dir, 55);
    const target = hit ? hit.point : origin.clone().addScaledVector(dir, 30);

    this.vfx.spawnTracer(origin.clone().addScaledVector(dir, 0.4), target, 0xff7b29);

    // Visual drill/fuse glowing marker before boom (0.45s signature R6 drill sound!)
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

  public update(dt: number): void {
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
  }
}
