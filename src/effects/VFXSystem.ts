import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { PhysicsWorld } from '../engine/PhysicsWorld';

export interface SmokeCloud {
  center: THREE.Vector3;
  radius: number;
  expiresAt: number;
  sprites: { sprite: THREE.Sprite; vel: THREE.Vector3; baseScale: number }[];
}

interface TransientParticle {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  gravity: number;
  life: number;
  maxLife: number;
  scaleGrow?: number;
}

interface FlyingTracer {
  mesh: THREE.Mesh;
  dir: THREE.Vector3;
  speed: number;
  remainingDist: number;
}

interface FlashLightSlot {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  startIntensity: number;
}

const MAX_PARTICLES = 100;

export class VFXSystem {
  private scene: THREE.Scene;
  private mats: MaterialLibrary;
  private physics: PhysicsWorld;

  private particles: TransientParticle[] = [];
  private tracers: FlyingTracer[] = [];
  private decals: THREE.Mesh[] = [];
  private flashLightPool: FlashLightSlot[] = [];
  private nextFlashSlot = 0;
  public smokeClouds: SmokeCloud[] = [];
  public cameraShake = 0;
  public reducedMotion = false;

  private sharedUnitBox = new THREE.BoxGeometry(1, 1, 1);
  private sharedDebrisChunk = new THREE.DodecahedronGeometry(0.62, 0);
  private sharedSphere = new THREE.SphereGeometry(0.11, 6, 5);
  private sharedExplosionSphere = new THREE.SphereGeometry(0.55, 10, 8);
  private sharedCasing = new THREE.CylinderGeometry(0.007, 0.007, 0.024, 6);
  private sharedDecalPlane = new THREE.PlaneGeometry(1, 1);
  private sharedRingGeo = new THREE.RingGeometry(0.45, 0.72, 24);
  private sharedTracerGeo: THREE.CylinderGeometry;
  private sharedBloodMat = new THREE.MeshBasicMaterial({ color: 0x8e0808 });
  private sparkMatCache = new Map<number, THREE.MeshBasicMaterial>();

  constructor(scene: THREE.Scene, mats: MaterialLibrary, physics: PhysicsWorld) {
    this.scene = scene;
    this.mats = mats;
    this.physics = physics;

    // Ultra-thin, short realistic supersonic tracer streak (NOT a thick Star Wars laser!)
    this.sharedTracerGeo = new THREE.CylinderGeometry(0.0026, 0.0014, 1.9, 4);
    this.sharedTracerGeo.rotateX(Math.PI / 2);

    // Pre-allocate 2 permanent explosion PointLights at intensity=0 so NUM_POINT_LIGHTS NEVER changes at runtime
    // (eliminates the 300-1500ms Three.js PBR shader recompilation freeze on every grenade detonation!)
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xff9b38, 0, 22, 1.8);
      light.position.set(0, -100, 0);
      this.scene.add(light);
      this.flashLightPool.push({ light, life: 0, maxLife: 0.36, startIntensity: 14 });
    }
  }

  private getSparkMat(color: number): THREE.MeshBasicMaterial {
    let m = this.sparkMatCache.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color });
      this.sparkMatCache.set(color, m);
    }
    return m;
  }

  private pushParticle(p: TransientParticle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      const old = this.particles.shift();
      if (old) this.removeParticleMesh(old.mesh);
    }
    this.particles.push(p);
  }

  private removeParticleMesh(mesh: THREE.Object3D): void {
    this.scene.remove(mesh);
    const mat = (mesh as THREE.Mesh | THREE.Sprite).material as THREE.Material | undefined;
    if (mat && mat.userData?.disposable) {
      mat.dispose();
    }
  }

  public clear(): void {
    for (const p of this.particles) this.removeParticleMesh(p.mesh);
    this.particles = [];
    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      (t.mesh.material as THREE.Material).dispose();
    }
    this.tracers = [];
    for (const d of this.decals) this.scene.remove(d);
    this.decals = [];
    for (const f of this.flashLightPool) {
      f.life = 0;
      f.light.intensity = 0;
      f.light.position.set(0, -100, 0);
    }
    for (const sc of this.smokeClouds) {
      for (const s of sc.sprites) {
        this.scene.remove(s.sprite);
        (s.sprite.material as THREE.Material).dispose();
      }
    }
    this.smokeClouds = [];
    this.cameraShake = 0;
  }

  public addCameraShake(amount: number): void {
    this.cameraShake = Math.min(1.0, this.cameraShake + amount);
  }

  /**
   * Squared trauma curve (per jeu-qualite): subtle hits stay gentle while heavy impacts punch sharply,
   * damped cleanly when reducedMotion comfort mode is enabled.
   */
  public getShakeAmount(): number {
    const t = Math.min(1, Math.max(0, this.cameraShake));
    return t * t * (this.reducedMotion ? 0.15 : 1.0);
  }

  /**
   * Realistic supersonic bullet streak: short, thin, fast-moving, subtle opacity (fixes over-prominent tracers!).
   */
  public spawnTracer(
    start: THREE.Vector3,
    end: THREE.Vector3,
    color = 0xffe49e,
    subtle = true
  ): void {
    const diff = end.clone().sub(start);
    const totalDist = Math.min(diff.length(), 95);
    if (totalDist < 2.2) return;
    const dir = diff.normalize();

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: subtle ? 0.28 : 0.44,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.sharedTracerGeo, mat);
    mesh.position.copy(start).addScaledVector(dir, 1.4);
    mesh.lookAt(end);
    this.scene.add(mesh);

    this.tracers.push({
      mesh,
      dir,
      speed: 245,
      remainingDist: totalDist - 1.4
    });
  }

  public spawnMuzzleSmoke(pos: THREE.Vector3, dir: THREE.Vector3): void {
    const mat = this.mats.special.dustSprite.clone();
    mat.userData.disposable = true;
    mat.opacity = 0.2;
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos).addScaledVector(dir, 0.14);
    sp.scale.setScalar(0.14);
    this.scene.add(sp);
    this.pushParticle({
      mesh: sp,
      vel: dir.clone().multiplyScalar(0.55).add(new THREE.Vector3(0, 0.35, 0)),
      gravity: -0.2,
      life: 0.28,
      maxLife: 0.28,
      scaleGrow: 0.65
    });
  }

  public spawnImpactSparks(pos: THREE.Vector3, normal: THREE.Vector3, count = 6, color = 0xffdc75): void {
    const mat = this.getSparkMat(color);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedUnitBox, mat);
      m.scale.set(0.018, 0.018, 0.075);
      m.position.copy(pos).addScaledVector(normal, 0.025);
      const vel = normal
        .clone()
        .multiplyScalar(2.0 + Math.random() * 3.4)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 3.2,
            (Math.random() - 0.2) * 2.6,
            (Math.random() - 0.5) * 3.2
          )
        );
      m.lookAt(pos.clone().add(vel));
      this.scene.add(m);
      this.pushParticle({
        mesh: m,
        vel,
        gravity: 14,
        life: 0.18 + Math.random() * 0.14,
        maxLife: 0.32
      });
    }
  }

  public spawnDustBurst(pos: THREE.Vector3, normal: THREE.Vector3, count = 4, scale = 0.55): void {
    for (let i = 0; i < count; i++) {
      const mat = this.mats.special.dustSprite.clone();
      mat.userData.disposable = true;
      mat.opacity = 0.42;
      const sp = new THREE.Sprite(mat);
      sp.position.copy(pos).addScaledVector(normal, 0.08);
      sp.scale.setScalar(scale * (0.55 + Math.random() * 0.55));
      this.scene.add(sp);
      const vel = normal
        .clone()
        .multiplyScalar(0.9 + Math.random() * 1.5)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 0.75, (Math.random() - 0.5) * 1.2));
      this.pushParticle({
        mesh: sp,
        vel,
        gravity: -0.35,
        life: 0.5 + Math.random() * 0.45,
        maxLife: 0.95,
        scaleGrow: 1.2
      });
    }
  }

  public spawnPhysicsDebris(
    pos: THREE.Vector3,
    material: THREE.Material,
    count = 6,
    baseSize = 0.15,
    outwardVel = 4.2
  ): void {
    for (let i = 0; i < count; i++) {
      const sx = baseSize * (0.5 + Math.random() * 1.15);
      const sy = baseSize * (0.3 + Math.random() * 0.75);
      const sz = baseSize * (0.5 + Math.random() * 1.05);
      const mesh = new THREE.Mesh(this.sharedDebrisChunk, material);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      const spawn = pos.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 0.32, (Math.random() - 0.5) * 0.32, (Math.random() - 0.5) * 0.32)
      );
      mesh.position.copy(spawn);
      this.scene.add(mesh);

      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * outwardVel * 2,
        1.2 + Math.random() * outwardVel,
        (Math.random() - 0.5) * outwardVel * 2
      );
      const angVel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12
      );

      this.physics.spawnDynamicBox(
        mesh,
        spawn,
        new THREE.Vector3(sx * 0.5, sy * 0.5, sz * 0.5),
        vel,
        angVel,
        2.6 + Math.random() * 1.4,
        0.28
      );
    }
  }

  public spawnShellCasing(origin: THREE.Vector3, rightDir: THREE.Vector3, upDir: THREE.Vector3): void {
    const mesh = new THREE.Mesh(this.sharedCasing, this.mats.special.gunBrass);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    const vel = rightDir
      .clone()
      .multiplyScalar(2.3 + Math.random() * 1.0)
      .addScaledVector(upDir, 1.3 + Math.random() * 0.55);
    this.physics.spawnDynamicBox(
      mesh,
      origin,
      new THREE.Vector3(0.015, 0.015, 0.025),
      vel,
      new THREE.Vector3(14, 22, 10),
      1.8,
      0.45
    );
  }

  public spawnBloodSpray(pos: THREE.Vector3, shotDir: THREE.Vector3, count = 10): void {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedSphere, this.sharedBloodMat);
      m.scale.setScalar(0.22 + Math.random() * 0.42);
      m.position.copy(pos);
      this.scene.add(m);
      const vel = shotDir
        .clone()
        .multiplyScalar(1.7 + Math.random() * 3.6)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.5 + Math.random() * 2.0, (Math.random() - 0.5) * 2.2));
      this.pushParticle({
        mesh: m,
        vel,
        gravity: 15,
        life: 0.32 + Math.random() * 0.28,
        maxLife: 0.6
      });
    }
  }

  public spawnBloodDecal(pos: THREE.Vector3, normal: THREE.Vector3, size = 0.72): void {
    const mesh = new THREE.Mesh(this.sharedDecalPlane, this.mats.special.bloodDecal);
    mesh.scale.setScalar(size * (0.75 + Math.random() * 0.5));
    mesh.position.copy(pos).addScaledVector(normal, 0.018);
    mesh.lookAt(pos.clone().add(normal));
    mesh.rotateZ(Math.random() * Math.PI * 2);
    this.scene.add(mesh);
    this.pushDecal(mesh);
  }

  public spawnBloodPool(floorPos: THREE.Vector3): void {
    const mesh = new THREE.Mesh(this.sharedDecalPlane, this.mats.special.bloodPool);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(1.1 + Math.random() * 0.5);
    mesh.position.set(floorPos.x, floorPos.y + 0.025, floorPos.z);
    this.scene.add(mesh);
    this.pushDecal(mesh);
  }

  public spawnBulletHole(pos: THREE.Vector3, normal: THREE.Vector3): void {
    const mesh = new THREE.Mesh(this.sharedDecalPlane, this.mats.special.bulletHole);
    mesh.scale.setScalar(0.065 + Math.random() * 0.025);
    mesh.position.copy(pos).addScaledVector(normal, 0.011);
    mesh.lookAt(pos.clone().add(normal));
    mesh.rotateZ(Math.random() * Math.PI * 2);
    this.scene.add(mesh);
    this.pushDecal(mesh);
  }

  private pushDecal(mesh: THREE.Mesh): void {
    this.decals.push(mesh);
    if (this.decals.length > 72) {
      const old = this.decals.shift();
      if (old) this.scene.remove(old);
    }
  }

  public spawnExplosion(pos: THREE.Vector3, radius = 5.5): void {
    // Reuse pre-allocated PointLight from pool — ZERO scene.add(light), ZERO shader recompile stall!
    const slot = this.flashLightPool[this.nextFlashSlot % this.flashLightPool.length];
    this.nextFlashSlot++;
    slot.light.position.set(pos.x, pos.y + 0.45, pos.z);
    slot.light.distance = Math.max(16, radius * 3.6);
    slot.light.intensity = 15;
    slot.startIntensity = 15;
    slot.life = 0.36;
    slot.maxLife = 0.36;

    const fireMat = new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, opacity: 0.9 });
    fireMat.userData.disposable = true;
    const fire = new THREE.Mesh(this.sharedExplosionSphere, fireMat);
    fire.position.copy(pos);
    this.scene.add(fire);
    this.pushParticle({
      mesh: fire,
      vel: new THREE.Vector3(0, 0.7, 0),
      gravity: 0,
      life: 0.3,
      maxLife: 0.3,
      scaleGrow: radius * 1.35
    });

    for (let i = 0; i < 8; i++) {
      const sm = this.mats.special.smokeSprite.clone();
      sm.userData.disposable = true;
      sm.color.setHex(i < 3 ? 0xff7b29 : 0x262930);
      const sp = new THREE.Sprite(sm);
      sp.position.copy(pos);
      sp.scale.setScalar(1.1 + Math.random() * 0.85);
      this.scene.add(sp);
      this.pushParticle({
        mesh: sp,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 5.8,
          1.4 + Math.random() * 4.2,
          (Math.random() - 0.5) * 5.8
        ),
        gravity: -0.55,
        life: 0.9 + Math.random() * 0.75,
        maxLife: 1.65,
        scaleGrow: 2.3
      });
    }

    // Expanding blast shockwave ring!
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd28a,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    ringMat.userData.disposable = true;
    const shock = new THREE.Mesh(this.sharedRingGeo, ringMat);
    shock.rotation.x = -Math.PI / 2;
    shock.position.copy(pos).add(new THREE.Vector3(0, 0.15, 0));
    this.scene.add(shock);
    this.pushParticle({
      mesh: shock,
      vel: new THREE.Vector3(0, 0.1, 0),
      gravity: 0,
      life: 0.34,
      maxLife: 0.34,
      scaleGrow: radius * 2.2
    });

    this.spawnImpactSparks(pos, new THREE.Vector3(0, 1, 0), 12, 0xffd166);
  }

  public spawnSmokeGrenadeCloud(pos: THREE.Vector3, duration = 14): void {
    const cloud: SmokeCloud = {
      center: pos.clone().add(new THREE.Vector3(0, 1.3, 0)),
      radius: 4.1,
      expiresAt: performance.now() / 1000 + duration,
      sprites: []
    };

    for (let i = 0; i < 16; i++) {
      const mat = this.mats.special.smokeSprite.clone();
      mat.opacity = 0.72;
      const sp = new THREE.Sprite(mat);
      const angle = (i / 16) * Math.PI * 2 + Math.random() * 0.4;
      const rad = Math.random() * 2.6;
      sp.position.set(
        pos.x + Math.cos(angle) * rad,
        pos.y + 0.6 + Math.random() * 2.4,
        pos.z + Math.sin(angle) * rad
      );
      const baseScale = 3.0 + Math.random() * 2.2;
      sp.scale.setScalar(0.5);
      this.scene.add(sp);
      cloud.sprites.push({
        sprite: sp,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.08 + Math.random() * 0.12, (Math.random() - 0.5) * 0.25),
        baseScale
      });
    }

    this.smokeClouds.push(cloud);
  }

  public isSegmentBlockedBySmoke(a: THREE.Vector3, b: THREE.Vector3): boolean {
    if (this.smokeClouds.length === 0) return false;
    const ab = b.clone().sub(a);
    const abLenSq = ab.lengthSq();
    if (abLenSq < 0.001) return false;

    for (const sc of this.smokeClouds) {
      const ac = sc.center.clone().sub(a);
      const t = Math.max(0, Math.min(1, ac.dot(ab) / abLenSq));
      const closest = a.clone().addScaledVector(ab, t);
      if (closest.distanceToSquared(sc.center) < sc.radius * sc.radius * 0.72) {
        return true;
      }
    }
    return false;
  }

  public update(dt: number): void {
    this.cameraShake = Math.max(0, this.cameraShake - dt * 2.8);

    // Advance fast-flying supersonic tracer streaks
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      const step = tr.speed * dt;
      tr.mesh.position.addScaledVector(tr.dir, step);
      tr.remainingDist -= step;
      if (tr.remainingDist <= 0) {
        this.scene.remove(tr.mesh);
        (tr.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.removeParticleMesh(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.scaleGrow) p.mesh.scale.addScalar(p.scaleGrow * dt);
      const ratio = p.life / p.maxLife;
      const mat = (p.mesh as THREE.Mesh | THREE.Sprite).material as THREE.Material & { opacity?: number };
      if (mat && typeof mat.opacity === 'number') {
        mat.opacity = Math.min(mat.opacity, ratio);
      }
    }

    for (let i = 0; i < this.flashLightPool.length; i++) {
      const f = this.flashLightPool[i];
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.life = 0;
        f.light.intensity = 0;
      } else {
        f.light.intensity = f.startIntensity * (f.life / f.maxLife);
      }
    }

    const now = performance.now() / 1000;
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      const rem = sc.expiresAt - now;
      if (rem <= 0) {
        for (const s of sc.sprites) {
          this.scene.remove(s.sprite);
          (s.sprite.material as THREE.Material).dispose();
        }
        this.smokeClouds.splice(i, 1);
        continue;
      }
      const fadeOut = Math.min(1, rem / 2.8);
      for (const s of sc.sprites) {
        s.sprite.position.addScaledVector(s.vel, dt);
        s.sprite.scale.setScalar(THREE.MathUtils.lerp(s.sprite.scale.x, s.baseScale, dt * 1.9));
        (s.sprite.material as THREE.SpriteMaterial).opacity = 0.72 * fadeOut;
      }
    }
  }
}
