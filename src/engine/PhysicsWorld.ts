import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface DynamicBodyEntry {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  onBounce?: (pos: THREE.Vector3, speed: number) => void;
  lastSpeed?: number;
}

export class PhysicsWorld {
  public world!: RAPIER.World;
  public rapier!: typeof RAPIER;

  private staticColliders = new Map<number, RAPIER.Collider>();
  private nextStaticId = 1;
  private dynamicBodies: DynamicBodyEntry[] = [];

  // Player kinematic body + controller
  public playerBody!: RAPIER.RigidBody;
  public playerCollider!: RAPIER.Collider;
  public charController!: RAPIER.KinematicCharacterController;
  private currentHalfHeight = 0.56;
  private currentRadius = 0.34;

  async init(): Promise<void> {
    await RAPIER.init();
    this.rapier = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -22.0, z: 0 });
    this.setupPlayerBody(new THREE.Vector3(0, 1.5, 22));
  }

  public resetWorld(): void {
    this.staticColliders.clear();
    this.dynamicBodies = [];
    if (this.world) {
      this.world.free();
    }
    this.world = new RAPIER.World({ x: 0, y: -22.0, z: 0 });
    this.setupPlayerBody(new THREE.Vector3(0, 1.5, 22));
  }

  private setupPlayerBody(pos: THREE.Vector3): void {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      pos.x,
      pos.y,
      pos.z
    );
    this.playerBody = this.world.createRigidBody(bodyDesc);
    this.currentHalfHeight = 0.56; // total height = 2*0.56 + 2*0.34 = 1.80m
    this.currentRadius = 0.34;
    const colDesc = RAPIER.ColliderDesc.capsule(this.currentHalfHeight, this.currentRadius);
    this.playerCollider = this.world.createCollider(colDesc, this.playerBody);

    this.charController = this.world.createCharacterController(0.025);
    this.charController.enableAutostep(0.46, 0.24, true);
    this.charController.enableSnapToGround(0.32);
    this.charController.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.charController.setMinSlopeSlideAngle((58 * Math.PI) / 180);
    this.charController.setApplyImpulsesToDynamicBodies(true);
  }

  public setPlayerCrouch(crouched: boolean): void {
    const targetHalf = crouched ? 0.26 : 0.56; // crouched total height = 1.20m, standing = 1.80m
    if (Math.abs(targetHalf - this.currentHalfHeight) < 0.01) return;

    const p = this.playerBody.translation();
    // If standing up, check headroom above
    if (!crouched) {
      const ray = new RAPIER.Ray({ x: p.x, y: p.y + 0.3, z: p.z }, { x: 0, y: 1, z: 0 });
      const hit = this.world.castRay(
        ray,
        0.95,
        true,
        undefined,
        undefined,
        this.playerCollider
      );
      if (hit) return; // Blocked overhead! Stay crouched
    }

    const deltaY = targetHalf - this.currentHalfHeight;
    this.world.removeCollider(this.playerCollider, true);
    this.currentHalfHeight = targetHalf;
    const colDesc = RAPIER.ColliderDesc.capsule(this.currentHalfHeight, this.currentRadius);
    this.playerCollider = this.world.createCollider(colDesc, this.playerBody);
    this.playerBody.setNextKinematicTranslation({ x: p.x, y: p.y + deltaY, z: p.z });
    this.playerBody.setTranslation({ x: p.x, y: p.y + deltaY, z: p.z }, true);
  }

  public teleportPlayer(feetPos: THREE.Vector3): void {
    const centerY = feetPos.y + this.currentHalfHeight + this.currentRadius + 0.04;
    this.playerBody.setTranslation({ x: feetPos.x, y: centerY, z: feetPos.z }, true);
    this.playerBody.setNextKinematicTranslation({ x: feetPos.x, y: centerY, z: feetPos.z });
  }

  public getPlayerFeetPosition(): THREE.Vector3 {
    const t = this.playerBody.translation();
    return new THREE.Vector3(t.x, t.y - this.currentHalfHeight - this.currentRadius, t.z);
  }

  public getPlayerEyePosition(crouchBlend = 0): THREE.Vector3 {
    const feet = this.getPlayerFeetPosition();
    const eyeH = THREE.MathUtils.lerp(1.66, 1.06, crouchBlend);
    return new THREE.Vector3(feet.x, feet.y + eyeH, feet.z);
  }

  public movePlayer(desiredDelta: THREE.Vector3): { moved: THREE.Vector3; grounded: boolean } {
    this.charController.computeColliderMovement(
      this.playerCollider,
      { x: desiredDelta.x, y: desiredDelta.y, z: desiredDelta.z },
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
    );
    const corrected = this.charController.computedMovement();
    const cur = this.playerBody.translation();
    const nx = cur.x + corrected.x;
    const ny = cur.y + corrected.y;
    const nz = cur.z + corrected.z;
    this.playerBody.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    this.playerBody.setTranslation({ x: nx, y: ny, z: nz }, true);
    return {
      moved: new THREE.Vector3(corrected.x, corrected.y, corrected.z),
      grounded: this.charController.computedGrounded()
    };
  }

  public addStaticBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number
  ): number {
    const desc = RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5)
      .setTranslation(x, y, z)
      .setFriction(0.75)
      .setRestitution(0.25);
    const col = this.world.createCollider(desc);
    const id = this.nextStaticId++;
    this.staticColliders.set(id, col);
    return id;
  }

  public removeStaticBox(id: number): void {
    const col = this.staticColliders.get(id);
    if (col) {
      this.world.removeCollider(col, true);
      this.staticColliders.delete(id);
    }
  }

  public spawnDynamicBox(
    mesh: THREE.Object3D,
    pos: THREE.Vector3,
    halfExtents: THREE.Vector3,
    vel: THREE.Vector3,
    angVel: THREE.Vector3,
    life: number,
    restitution = 0.35
  ): DynamicBodyEntry {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setLinvel(vel.x, vel.y, vel.z)
      .setAngvel(angVel)
      .setLinearDamping(0.35)
      .setAngularDamping(0.45);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setRestitution(restitution)
      .setFriction(0.6)
      .setDensity(1.5)
      .setCollisionGroups(0x00020001); // collides with static world (group 1), not blocking player
    const collider = this.world.createCollider(colDesc, body);
    const entry: DynamicBodyEntry = { body, collider, mesh, life, maxLife: life };
    this.dynamicBodies.push(entry);
    return entry;
  }

  public spawnProjectileSphere(
    mesh: THREE.Object3D,
    pos: THREE.Vector3,
    radius: number,
    vel: THREE.Vector3,
    life: number,
    restitution = 0.52,
    onBounce?: (pos: THREE.Vector3, speed: number) => void
  ): DynamicBodyEntry {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setLinvel(vel.x, vel.y, vel.z)
      .setCcdEnabled(true)
      .setLinearDamping(0.25)
      .setAngularDamping(0.3);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.ball(radius)
      .setRestitution(restitution)
      .setFriction(0.45)
      .setDensity(2.5);
    const collider = this.world.createCollider(colDesc, body);
    const entry: DynamicBodyEntry = {
      body,
      collider,
      mesh,
      life,
      maxLife: life,
      onBounce,
      lastSpeed: vel.length()
    };
    this.dynamicBodies.push(entry);
    return entry;
  }

  public removeDynamicBody(entry: DynamicBodyEntry, scene: THREE.Scene): void {
    const idx = this.dynamicBodies.indexOf(entry);
    if (idx >= 0) {
      this.dynamicBodies.splice(idx, 1);
      if (this.world.bodies.contains(entry.body.handle)) {
        this.world.removeRigidBody(entry.body);
      }
      scene.remove(entry.mesh);
    }
  }

  public castStaticRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): { distance: number; point: THREE.Vector3 } | null {
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z }
    );
    const hit = this.world.castRay(
      ray,
      maxDist,
      true,
      RAPIER.QueryFilterFlags.ONLY_FIXED
    );
    if (!hit) return null;
    const pt = origin.clone().addScaledVector(dir, hit.timeOfImpact);
    return { distance: hit.timeOfImpact, point: pt };
  }

  public castStaticRayWithNormal(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): { distance: number; point: THREE.Vector3; normal: THREE.Vector3 } | null {
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z }
    );
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDist,
      true,
      RAPIER.QueryFilterFlags.ONLY_FIXED
    );
    if (!hit) return null;
    const pt = origin.clone().addScaledVector(dir, hit.timeOfImpact);
    const normal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
    return { distance: hit.timeOfImpact, point: pt, normal };
  }

  public step(dt: number, scene: THREE.Scene): void {
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();

    for (let i = this.dynamicBodies.length - 1; i >= 0; i--) {
      const e = this.dynamicBodies[i];
      e.life -= dt;
      if (e.life <= 0) {
        if (this.world.bodies.contains(e.body.handle)) {
          this.world.removeRigidBody(e.body);
        }
        scene.remove(e.mesh);
        this.dynamicBodies.splice(i, 1);
        continue;
      }

      const t = e.body.translation();
      const r = e.body.rotation();
      e.mesh.position.set(t.x, t.y, t.z);
      e.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      if (e.onBounce) {
        const lv = e.body.linvel();
        const spd = Math.hypot(lv.x, lv.y, lv.z);
        if (e.lastSpeed !== undefined && e.lastSpeed - spd > 2.2) {
          e.onBounce(new THREE.Vector3(t.x, t.y, t.z), e.lastSpeed);
        }
        e.lastSpeed = spd;
      }
    }
  }
}
