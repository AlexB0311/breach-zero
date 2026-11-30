import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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
  private lastSafePos = new THREE.Vector3(0, 0.25, 18);
  private minFloorY = -4.2;
  private wheelL!: THREE.Group;
  private wheelR!: THREE.Group;

  private physics: PhysicsWorld;
  private audio: AudioEngine;

  constructor(scene: THREE.Scene, mats: MaterialLibrary, physics: PhysicsWorld, audio: AudioEngine) {
    this.physics = physics;
    this.audio = audio;

    // Sculpted R6 Tactical Recon Drone (rounded polymer shell, twin spoked wheels, optic lens, rollbar, whip antenna!)
    this.mesh = new THREE.Group();
    const chassis = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.095, 0.22, 3, 0.025),
      mats.special.gunPolymer
    );
    this.mesh.add(chassis);

    // Cylindrical central camera core
    const camCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 0.26, 16),
      mats.special.gunMetal
    );
    camCore.rotation.z = Math.PI / 2;
    this.mesh.add(camCore);

    // Recessed glowing green optic camera lens
    const lensBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.03, 14),
      mats.special.lightCasing
    );
    lensBezel.rotation.x = Math.PI / 2;
    lensBezel.position.set(0, 0.005, -0.11);
    this.mesh.add(lensBezel);

    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.026, 14),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    lens.position.set(0, 0.005, -0.126);
    lens.rotation.y = Math.PI;
    this.mesh.add(lens);

    // Protective rear tail stabilizer + whip antenna
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.14, 4, 8), mats.special.gunPolymer);
    tail.rotation.x = Math.PI / 2 + 0.12;
    tail.position.set(0, -0.02, 0.16);
    this.mesh.add(tail);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.13, 6), mats.special.gunMetal);
    antenna.position.set(0.07, 0.09, 0.07);
    antenna.rotation.x = -0.25;
    this.mesh.add(antenna);

    // Detailed spoked treaded rubber wheels
    const buildWheel = (xOff: number) => {
      const wg = new THREE.Group();
      wg.position.set(xOff, 0, 0);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.024, 10, 20), mats.special.tireRubber);
      tire.rotation.y = Math.PI / 2;
      wg.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.044, 12), mats.special.gunMetal);
      hub.rotation.z = Math.PI / 2;
      wg.add(hub);
      for (let i = 0; i < 3; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.16, 0.018), mats.special.gunMetal);
        spoke.rotation.x = (i / 3) * Math.PI;
        wg.add(spoke);
      }
      return wg;
    };

    this.wheelL = buildWheel(-0.155);
    this.wheelR = buildWheel(0.155);
    this.mesh.add(this.wheelL, this.wheelR);

    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  public setMapFloorLimit(minFloorY: number): void {
    this.minFloorY = minFloorY;
  }

  public deploy(playerPos: THREE.Vector3, playerYaw: number): void {
    const fwd = new THREE.Vector3(-Math.sin(playerYaw), 0, -Math.cos(playerYaw)).normalize();
    // Wall-safe spawn raycast so drone NEVER spawns inside or behind a wall!
    const probeOrigin = new THREE.Vector3(playerPos.x, playerPos.y + 0.3, playerPos.z);
    const wallHit = this.physics.castStaticRay(probeOrigin, fwd, 1.25);
    const safeDist = wallHit ? Math.max(0.18, wallHit.distance - 0.34) : 0.95;

    this.position.set(
      playerPos.x + fwd.x * safeDist,
      playerPos.y + 0.2,
      playerPos.z + fwd.z * safeDist
    );

    // Snap accurately onto ground beneath spawn point
    const groundHit = this.physics.castStaticRay(
      new THREE.Vector3(this.position.x, playerPos.y + 0.55, this.position.z),
      new THREE.Vector3(0, -1, 0),
      2.2
    );
    if (groundHit) {
      this.position.y = groundHit.point.y + 0.14;
    }

    this.lastSafePos.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.yaw = playerYaw;
    this.pitch = 0;
    this.onGround = true;
    this.mesh.position.copy(this.position);
    this.mesh.visible = false; // Hide own chassis while piloting FPV lens (zero self-clipping!)
    this.active = true;
    this.audio.playSonarPing();
  }

  public exit(): void {
    this.active = false;
    this.mesh.visible = true;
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

  public sonarScan(bots: BotEntity[], onTagged: (count: number) => void, playerTeam?: string, isFfa = false): void {
    if (this.scanCooldown > 0) return;
    this.scanCooldown = 1.6;
    this.audio.playSonarPing();
    const now = performance.now() / 1000;
    let count = 0;
    for (const b of bots) {
      if (!b.alive) continue;
      if (!isFfa && playerTeam && b.team === playerTeam) continue;
      if (!playerTeam && b.team !== 'bravo') continue;
      if (b.position.distanceTo(this.position) <= 30) {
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

    const speed = 7.4;
    const droneRadius = 0.24;
    const droneEyeY = 0.14;
    const subSteps = 2;
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      let stepX = wish.x * speed * subDt;
      let stepZ = wish.z * speed * subDt;
      const moveLen = Math.hypot(stepX, stepZ);

      if (moveLen > 0.0004) {
        const moveDir = new THREE.Vector3(stepX / moveLen, 0, stepZ / moveLen);
        // Check 3 whisker angles (center, -32 deg, +32 deg) at drone body height (0.14m -> passes right under 0.34m door gap!)
        let blocked = false;
        let hitNormal: THREE.Vector3 | null = null;
        let stepTargetY: number | null = null;

        for (const ang of [0, -0.52, 0.52]) {
          const c = Math.cos(ang);
          const sn = Math.sin(ang);
          const rayDir = new THREE.Vector3(
            moveDir.x * c - moveDir.z * sn,
            0,
            moveDir.x * sn + moveDir.z * c
          );
          const checkDist = droneRadius + moveLen;
          const hit = this.physics.castStaticRayWithNormal(
            new THREE.Vector3(this.position.x, this.position.y + 0.02, this.position.z),
            rayDir,
            checkDist
          );
          if (hit) {
            // Precision stair-tread step-up: only climb if wall is vertical, clear at +0.36m, AND a solid horizontal tread exists within +0.04..0.34m!
            if (ang === 0 && this.onGround && Math.abs(hit.normal.y) < 0.35) {
              const highHit = this.physics.castStaticRay(
                new THREE.Vector3(this.position.x, this.position.y + 0.36, this.position.z),
                rayDir,
                checkDist + 0.16
              );
              if (!highHit) {
                const probeX = this.position.x + moveDir.x * (droneRadius + 0.12);
                const probeZ = this.position.z + moveDir.z * (droneRadius + 0.12);
                const treadRay = this.physics.castStaticRay(
                  new THREE.Vector3(probeX, this.position.y + 0.36, probeZ),
                  new THREE.Vector3(0, -1, 0),
                  0.38
                );
                const currentFloorY = this.position.y - droneEyeY;
                if (treadRay) {
                  const rise = treadRay.point.y - currentFloorY;
                  if (rise >= 0.04 && rise <= 0.34) {
                    stepTargetY = treadRay.point.y + droneEyeY;
                    continue;
                  }
                }
              }
            }
            blocked = true;
            if (!hitNormal || ang === 0) hitNormal = hit.normal;
          }
        }

        if (stepTargetY !== null && !blocked) {
          this.position.x += stepX;
          this.position.z += stepZ;
          this.position.y = stepTargetY;
        } else if (!blocked) {
          this.position.x += stepX;
          this.position.z += stepZ;
        } else if (hitNormal) {
          // Smooth wall-slide along horizontal normal (never snags or clips through corners!)
          const slide = new THREE.Vector3(stepX, 0, stepZ);
          const nFlat = new THREE.Vector3(hitNormal.x, 0, hitNormal.z);
          if (nFlat.lengthSq() > 0.01) {
            nFlat.normalize();
            const dot = slide.dot(nFlat);
            if (dot < 0) slide.addScaledVector(nFlat, -dot);
            const sLen = slide.length();
            if (sLen > 0.0005) {
              const sDir = slide.clone().divideScalar(sLen);
              const verify = this.physics.castStaticRay(
                new THREE.Vector3(this.position.x, this.position.y + 0.02, this.position.z),
                sDir,
                droneRadius + sLen
              );
              if (!verify) {
                this.position.x += slide.x;
                this.position.z += slide.z;
              }
            }
          }
        }

        // Spin drone wheels visually
        const wheelSpin = (moveLen / 0.11) * (moveForward < -0.1 ? -1 : 1);
        this.wheelL.rotation.x -= wheelSpin;
        this.wheelR.rotation.x -= wheelSpin;
      }

      // Ceiling check when jumping upward
      if (this.velocity.y > 0) {
        const upDist = this.velocity.y * subDt + 0.24;
        const ceilHit = this.physics.castStaticRay(
          new THREE.Vector3(this.position.x, this.position.y + 0.05, this.position.z),
          new THREE.Vector3(0, 1, 0),
          upDist
        );
        if (ceilHit) {
          this.velocity.y = 0;
        }
      }

      // Anti-tunneling continuous vertical sweep!
      const prevY = this.position.y;
      this.velocity.y = Math.max(-24, this.velocity.y - 20 * subDt);
      const nextY = prevY + this.velocity.y * subDt;
      const sweepLen = Math.max(0.75, prevY - nextY + 0.45);
      const downRay = this.physics.castStaticRay(
        new THREE.Vector3(this.position.x, prevY + 0.24, this.position.z),
        new THREE.Vector3(0, -1, 0),
        sweepLen
      );

      if (downRay && this.velocity.y <= 0 && nextY <= downRay.point.y + droneEyeY + 0.05) {
        this.position.y = downRay.point.y + droneEyeY;
        this.velocity.y = 0;
        this.onGround = true;
        // Record valid safe grounded position for out-of-bounds rescue
        if (
          this.position.y >= this.minFloorY - 0.2 &&
          Math.abs(this.position.x) < 35 &&
          Math.abs(this.position.z) < 35
        ) {
          this.lastSafePos.copy(this.position);
        }
      } else {
        this.position.y = nextY;
        this.onGround = false;
      }

      // Hard safety recovery: NEVER let drone fall underneath the building or leave map perimeter!
      if (
        this.position.y < this.minFloorY - 0.65 ||
        Math.abs(this.position.x) > 36.5 ||
        Math.abs(this.position.z) > 36.5
      ) {
        this.position.copy(this.lastSafePos);
        this.velocity.set(0, 0, 0);
        this.onGround = true;
      }
    }

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;

    // Position camera cleanly on drone front lens (low enough to roll & see right under barricaded doors!)
    camera.position.set(
      this.position.x + fwd.x * 0.1,
      this.position.y + 0.05,
      this.position.z + fwd.z * 0.1
    );
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
