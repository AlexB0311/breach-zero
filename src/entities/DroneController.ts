import * as THREE from 'three';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { AudioEngine } from '../audio/AudioEngine';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { BotEntity } from './BotEntity';

export class DroneController {
  public active = false;
  public mesh: THREE.Group;
  public position = new THREE.Vector3(0, 0.25, 18);
  public velocity = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;
  public onGround = true;
  private scanCooldown = 0;

  private physics: PhysicsWorld;
  private audio: AudioEngine;

  constructor(scene: THREE.Scene, mats: MaterialLibrary, physics: PhysicsWorld, audio: AudioEngine) {
    this.physics = physics;
    this.audio = audio;

    this.mesh = new THREE.Group();
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.1, 0.36),
      mats.special.gunPolymer
    );
    this.mesh.add(chassis);

    const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelL = new THREE.Mesh(wheelGeo, mats.special.gunMetal);
    wheelL.position.set(-0.18, 0, 0);
    this.mesh.add(wheelL);
    const wheelR = wheelL.clone();
    wheelR.position.set(0.18, 0, 0);
    this.mesh.add(wheelR);

    const led = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.04, 0.03),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    led.position.set(0, 0.02, -0.19);
    this.mesh.add(led);

    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  public deploy(playerPos: THREE.Vector3, playerYaw: number): void {
    const fwd = new THREE.Vector3(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
    this.position.copy(playerPos).addScaledVector(fwd, 1.1);
    this.position.y = playerPos.y + 0.25;
    this.velocity.set(0, 0, 0);
    this.yaw = playerYaw;
    this.pitch = 0;
    this.mesh.position.copy(this.position);
    this.mesh.visible = true;
    this.active = true;
    this.audio.playSonarPing();
  }

  public exit(): void {
    this.active = false;
  }

  public reset(): void {
    this.active = false;
    this.mesh.visible = false;
  }

  public onMouseMove(dx: number, dy: number, sensitivity: number, invertY: boolean): void {
    this.yaw -= dx * 0.0022 * sensitivity;
    const sign = invertY ? 1 : -1;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + dy * 0.002 * sensitivity * sign,
      -0.65,
      0.85
    );
  }

  public jump(): void {
    if (!this.onGround) return;
    this.velocity.y = 7.4;
    this.onGround = false;
    this.audio.playStim();
  }

  public sonarScan(bots: BotEntity[], onTagged: (count: number) => void): void {
    if (this.scanCooldown > 0) return;
    this.scanCooldown = 1.6;
    this.audio.playSonarPing();
    const now = performance.now() / 1000;
    let count = 0;
    for (const b of bots) {
      if (!b.alive || b.team !== 'bravo') continue;
      if (b.position.distanceTo(this.position) <= 28) {
        b.taggedUntil = Math.max(b.taggedUntil, now + 8.0);
        count++;
      }
    }
    onTagged(count);
  }

  public update(
    dt: number,
    moveForward: number,
    moveRight: number,
    camera: THREE.PerspectiveCamera
  ): void {
    if (this.scanCooldown > 0) this.scanCooldown -= dt;
    if (!this.active) return;

    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3()
      .addScaledVector(fwd, moveForward)
      .addScaledVector(right, moveRight);
    if (wish.lengthSq() > 1) wish.normalize();

    const speed = 7.2;
    const stepX = wish.x * speed * dt;
    const stepZ = wish.z * speed * dt;

    // Horizontal wall collision check using Rapier static ray
    if (Math.hypot(stepX, stepZ) > 0.0005) {
      const dir = new THREE.Vector3(stepX, 0, stepZ).normalize();
      const hit = this.physics.castStaticRay(this.position, dir, 0.35 + Math.hypot(stepX, stepZ));
      if (!hit) {
        this.position.x += stepX;
        this.position.z += stepZ;
      }
    }

    // Gravity + ground check
    this.velocity.y -= 20 * dt;
    const nextY = this.position.y + this.velocity.y * dt;
    const downRay = this.physics.castStaticRay(
      new THREE.Vector3(this.position.x, this.position.y + 0.15, this.position.z),
      new THREE.Vector3(0, -1, 0),
      0.55
    );

    if (downRay && this.velocity.y <= 0 && nextY <= downRay.point.y + 0.18) {
      this.position.y = downRay.point.y + 0.18;
      this.velocity.y = 0;
      this.onGround = true;
    } else {
      this.position.y = Math.max(-4.5, nextY);
      this.onGround = false;
    }

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;

    // Position camera right on drone front lens
    camera.position.set(this.position.x, this.position.y + 0.12, this.position.z);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
