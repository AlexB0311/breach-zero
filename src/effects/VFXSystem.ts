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

interface FlashLightEffect {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  startIntensity: number;
}

export class VFXSystem {
  private scene: THREE.Scene;
  private mats: MaterialLibrary;
  private physics: PhysicsWorld;

  private particles: TransientParticle[] = [];
  private decals: THREE.Mesh[] = [];
  private flashLights: FlashLightEffect[] = [];
  public smokeClouds: SmokeCloud[] = [];
  public cameraShake = 0;

  private sharedUnitBox = new THREE.BoxGeometry(1, 1, 1);
  private sharedSphere = new THREE.SphereGeometry(0.12, 6, 6);
  private sharedCasing = new THREE.CylinderGeometry(0.008, 0.008, 0.026, 6);
  private sharedDecalPlane = new THREE.PlaneGeometry(1, 1);

  constructor(scene: THREE.Scene, mats: MaterialLibrary, physics: PhysicsWorld) {
    this.scene = scene;
    this.mats = mats;
    this.physics = physics;
  }

  public clear(): void {
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
    for (const d of this.decals) this.scene.remove(d);
    this.decals = [];
    for (const f of this.flashLights) this.scene.remove(f.light);
    this.flashLights = [];
    for (const sc of this.smokeClouds) {
      for (const s of sc.sprites) this.scene.remove(s.sprite);
    }
    this.smokeClouds = [];
    this.cameraShake = 0;
  }

  public addCameraShake(amount: number): void {
    this.cameraShake = Math.min(1.2, this.cameraShake + amount);
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, color = 0xffe888): void {
    const dir = end.clone().sub(start);
    const len = Math.min(dir.length(), 80);
    if (len < 0.2) return;
    const geo = new THREE.CylinderGeometry(0.007, 0.007, len, 4);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir.normalize(), len * 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(),
      gravity: 0,
      life: 0.055,
      maxLife: 0.055
    });
  }

  public spawnImpactSparks(pos: THREE.Vector3, normal: THREE.Vector3, count = 8, color = 0xffdc75): void {
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedUnitBox, mat);
      m.scale.set(0.025, 0.025, 0.09);
      m.position.copy(pos).addScaledVector(normal, 0.03);
      const vel = normal
        .clone()
        .multiplyScalar(2.2 + Math.random() * 3.8)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 3.6,
            (Math.random() - 0.2) * 3.0,
            (Math.random() - 0.5) * 3.6
          )
        );
      m.lookAt(pos.clone().add(vel));
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel,
        gravity: 14,
        life: 0.22 + Math.random() * 0.16,
        maxLife: 0.38
      });
    }
  }

  public spawnDustBurst(pos: THREE.Vector3, normal: THREE.Vector3, count = 5, scale = 0.65): void {
    for (let i = 0; i < count; i++) {
      const mat = this.mats.special.dustSprite.clone();
      const sp = new THREE.Sprite(mat);
      sp.position.copy(pos).addScaledVector(normal, 0.1);
      sp.scale.setScalar(scale * (0.6 + Math.random() * 0.6));
      this.scene.add(sp);
      const vel = normal
        .clone()
        .multiplyScalar(1.0 + Math.random() * 1.8)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.4, Math.random() * 0.9, (Math.random() - 0.5) * 1.4));
      this.particles.push({
        mesh: sp,
        vel,
        gravity: -0.4,
        life: 0.6 + Math.random() * 0.5,
        maxLife: 1.1,
        scaleGrow: 1.4
      });
    }
  }

  public spawnPhysicsDebris(
    pos: THREE.Vector3,
    material: THREE.Material,
    count = 6,
    baseSize = 0.16,
    outwardVel = 4.5
  ): void {
    for (let i = 0; i < count; i++) {
      const sx = baseSize * (0.5 + Math.random() * 1.2);
      const sy = baseSize * (0.3 + Math.random() * 0.8);
      const sz = baseSize * (0.5 + Math.random() * 1.1);
      const mesh = new THREE.Mesh(this.sharedUnitBox, material);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      const spawn = pos.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35)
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
        3.2 + Math.random() * 2.0,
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
      .multiplyScalar(2.4 + Math.random() * 1.1)
      .addScaledVector(upDir, 1.4 + Math.random() * 0.6);
    this.physics.spawnDynamicBox(
      mesh,
      origin,
      new THREE.Vector3(0.015, 0.015, 0.025),
      vel,
      new THREE.Vector3(14, 22, 10),
      2.2,
      0.45
    );
  }

  public spawnBloodSpray(pos: THREE.Vector3, shotDir: THREE.Vector3, count = 14): void {
    const mat = new THREE.MeshBasicMaterial({ color: 0x8e0808 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedSphere, mat);
      const s = 0.25 + Math.random() * 0.45;
      m.scale.setScalar(s);
      m.position.copy(pos);
      this.scene.add(m);
      const vel = shotDir
        .clone()
        .multiplyScalar(1.8 + Math.random() * 3.8)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 2.4,
            0.6 + Math.random() * 2.2,
            (Math.random() - 0.5) * 2.4
          )
        );
      this.particles.push({
        mesh: m,
        vel,
        gravity: 15,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65
      });
    }
  }

  public spawnBloodDecal(pos: THREE.Vector3, normal: THREE.Vector3, size = 0.75): void {
    const mesh = new THREE.Mesh(this.sharedDecalPlane, this.mats.special.bloodDecal);
    mesh.scale.setScalar(size * (0.75 + Math.random() * 0.55));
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
    mesh.scale.setScalar(1.15 + Math.random() * 0.55);
    mesh.position.set(floorPos.x, floorPos.y + 0.025, floorPos.z);
    this.scene.add(mesh);
    this.pushDecal(mesh);
  }

  public spawnBulletHole(pos: THREE.Vector3, normal: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x0b0c0e,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    const mesh = new THREE.Mesh(this.sharedDecalPlane, mat);
    mesh.scale.setScalar(0.08 + Math.random() * 0.04);
    mesh.position.copy(pos).addScaledVector(normal, 0.012);
    mesh.lookAt(pos.clone().add(normal));
    this.scene.add(mesh);
    this.pushDecal(mesh);
  }

  private pushDecal(mesh: THREE.Mesh): void {
    this.decals.push(mesh);
    if (this.decals.length > 95) {
      const old = this.decals.shift();
      if (old) this.scene.remove(old);
    }
  }

  public spawnExplosion(pos: THREE.Vector3, radius = 5.5): void {
    // Bright orange-white detonation light
    const light = new THREE.PointLight(0xff9b38, 16, radius * 4);
    light.position.copy(pos).add(new THREE.Vector3(0, 0.4, 0));
    this.scene.add(light);
    this.flashLights.push({ light, life: 0.38, maxLife: 0.38, startIntensity: 16 });

    // Expanding fiery core sphere
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xffa630,
      transparent: true,
      opacity: 0.92
    });
    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 12), fireMat);
    fire.position.copy(pos);
    this.scene.add(fire);
    this.particles.push({
      mesh: fire,
      vel: new THREE.Vector3(0, 0.8, 0),
      gravity: 0,
      life: 0.32,
      maxLife: 0.32,
      scaleGrow: radius * 1.4
    });

    // Dark billowing blast smoke
    for (let i = 0; i < 10; i++) {
      const sm = this.mats.special.smokeSprite.clone();
      sm.color.setHex(i < 4 ? 0xff7b29 : 0x262930);
      const sp = new THREE.Sprite(sm);
      sp.position.copy(pos);
      sp.scale.setScalar(1.1 + Math.random() * 0.9);
      this.scene.add(sp);
      this.particles.push({
        mesh: sp,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6.0,
          1.5 + Math.random() * 4.5,
          (Math.random() - 0.5) * 6.0
        ),
        gravity: -0.6,
        life: 1.1 + Math.random() * 0.9,
        maxLife: 2.0,
        scaleGrow: 2.6
      });
    }

    this.spawnImpactSparks(pos, new THREE.Vector3(0, 1, 0), 20, 0xffd166);
  }

  public spawnSmokeGrenadeCloud(pos: THREE.Vector3, duration = 14): void {
    const cloud: SmokeCloud = {
      center: pos.clone().add(new THREE.Vector3(0, 1.3, 0)),
      radius: 4.1,
      expiresAt: performance.now() / 1000 + duration,
      sprites: []
    };

    for (let i = 0; i < 20; i++) {
      const mat = this.mats.special.smokeSprite.clone();
      mat.opacity = 0.72;
      const sp = new THREE.Sprite(mat);
      const angle = (i / 20) * Math.PI * 2 + Math.random() * 0.4;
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

    // Update transient particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.scaleGrow) {
        p.mesh.scale.addScalar(p.scaleGrow * dt);
      }
      const ratio = p.life / p.maxLife;
      const mat = (p.mesh as THREE.Mesh | THREE.Sprite).material as THREE.Material & { opacity?: number };
      if (mat && typeof mat.opacity === 'number') {
        mat.opacity = Math.min(mat.opacity, ratio);
      }
    }

    // Update detonation lights
    for (let i = this.flashLights.length - 1; i >= 0; i--) {
      const f = this.flashLights[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.scene.remove(f.light);
        this.flashLights.splice(i, 1);
        continue;
      }
      f.light.intensity = f.startIntensity * (f.life / f.maxLife);
    }

    // Update volumetric smoke clouds
    const now = performance.now() / 1000;
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      const rem = sc.expiresAt - now;
      if (rem <= 0) {
        for (const s of sc.sprites) this.scene.remove(s.sprite);
        this.smokeClouds.splice(i, 1);
        continue;
      }
      const fadeOut = Math.min(1, rem / 2.8);
      for (const s of sc.sprites) {
        s.sprite.position.addScaledVector(s.vel, dt);
        const cur = s.sprite.scale.x;
        const next = THREE.MathUtils.lerp(cur, s.baseScale, dt * 1.9);
        s.sprite.scale.setScalar(next);
        (s.sprite.material as THREE.SpriteMaterial).opacity = 0.72 * fadeOut;
      }
    }
  }
}
