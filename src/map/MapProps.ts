import * as THREE from 'three';
import { MaterialLibrary, TextureSetKey } from '../engine/MaterialLibrary';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { BombSite, CtfFlag, DominationZone, HardpointSpot, Team } from '../types';

export interface WallOpening {
  offset: number;
  width: number;
  bottom: number;
  height: number;
  barricade?: boolean;
  glass?: boolean;
  isGarage?: boolean;
  portalId?: string;
}

export class MapContext {
  public root: THREE.Group;
  public staticMeshes: THREE.Object3D[] = [];
  public domZones: DominationZone[] = [];
  public hardpointSpots: HardpointSpot[] = [];
  public bombSites: BombSite[] = [];
  public ctfFlags: CtfFlag[] = [];
  public rainLines?: THREE.LineSegments;
  public snowPoints?: THREE.Points;
  public radarRects: { x: number; z: number; w: number; d: number }[] = [];

  constructor(
    public scene: THREE.Scene,
    public mats: MaterialLibrary,
    public physics: PhysicsWorld,
    public destruction: DestructionSystem,
    name: string
  ) {
    this.root = new THREE.Group();
    this.root.name = name;
    this.scene.add(this.root);
  }

  public addStaticBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    surface: 'concrete' | 'wood' | 'plaster' | 'metal' | 'asphalt' = 'concrete',
    withCollider = true,
    castShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.surface = surface;
    this.root.add(mesh);
    this.staticMeshes.push(mesh);
    if (withCollider) {
      this.physics.addStaticBox(x, y, z, w, h, d);
    }
    return mesh;
  }

  public addPBRBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tex: TextureSetKey,
    tileScale = 3.2,
    surface: 'concrete' | 'wood' | 'plaster' | 'metal' | 'asphalt' = 'concrete',
    opts?: { color?: number; roughness?: number; metalness?: number; castShadow?: boolean; withCollider?: boolean }
  ): THREE.Mesh {
    const spanU = Math.max(w, d) / tileScale;
    const spanV = Math.max(h, Math.min(w, d)) / tileScale;
    const mat = this.mats.getPBR(tex, Math.max(0.5, spanU), Math.max(0.5, spanV), opts);
    return this.addStaticBox(
      x,
      y,
      z,
      w,
      h,
      d,
      mat,
      surface,
      opts?.withCollider ?? true,
      opts?.castShadow ?? true
    );
  }

  public buildWallWithOpenings(
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    height: number,
    thickness: number,
    axis: 'x' | 'z',
    tex: TextureSetKey,
    openings: WallOpening[],
    idPrefix: string,
    tintColor?: number
  ): void {
    const sorted = [...openings].sort((a, b) => a.offset - b.offset);
    let cursor = -length * 0.5;
    const end = length * 0.5;
    const surface = tex === 'brick' || tex === 'concrete' || tex === 'stone_tile' ? 'concrete' : 'plaster';

    const placeSeg = (segStart: number, segEnd: number, yLow: number, yHigh: number) => {
      const segLen = segEnd - segStart;
      const segH = yHigh - yLow;
      if (segLen <= 0.05 || segH <= 0.05) return;
      const midAlong = (segStart + segEnd) * 0.5;
      const sx = axis === 'x' ? cx + midAlong : cx;
      const sz = axis === 'z' ? cz + midAlong : cz;
      const w = axis === 'x' ? segLen : thickness;
      const d = axis === 'z' ? segLen : thickness;
      this.addPBRBox(sx, baseY + yLow + segH * 0.5, sz, w, segH, d, tex, 3.0, surface, {
        color: tintColor
      });
    };

    sorted.forEach((op, idx) => {
      const opStart = op.offset - op.width * 0.5;
      const opEnd = op.offset + op.width * 0.5;
      placeSeg(cursor, opStart, 0, height);
      if (op.bottom > 0.04) placeSeg(opStart, opEnd, 0, op.bottom);
      if (op.bottom + op.height < height - 0.04) placeSeg(opStart, opEnd, op.bottom + op.height, height);

      const ox = axis === 'x' ? cx + op.offset : cx;
      const oz = axis === 'z' ? cz + op.offset : cz;
      const frameMat = this.mats.special.darkFurniture;
      const ft = 0.09;

      if (axis === 'x') {
        this.addStaticBox(ox - op.width * 0.5, baseY + op.bottom + op.height * 0.5, oz, ft, op.height, thickness + 0.08, frameMat, 'wood', false);
        this.addStaticBox(ox + op.width * 0.5, baseY + op.bottom + op.height * 0.5, oz, ft, op.height, thickness + 0.08, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height, oz, op.width + ft, ft, thickness + 0.08, frameMat, 'wood', false);
        if (op.bottom > 0.04) {
          this.addStaticBox(ox, baseY + op.bottom, oz, op.width + ft, ft, thickness + 0.14, frameMat, 'wood', false);
        }
      } else {
        this.addStaticBox(ox, baseY + op.bottom + op.height * 0.5, oz - op.width * 0.5, thickness + 0.08, op.height, ft, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height * 0.5, oz + op.width * 0.5, thickness + 0.08, op.height, ft, frameMat, 'wood', false);
        this.addStaticBox(ox, baseY + op.bottom + op.height, oz, thickness + 0.08, ft, op.width + ft, frameMat, 'wood', false);
        if (op.bottom > 0.04) {
          this.addStaticBox(ox, baseY + op.bottom, oz, thickness + 0.14, ft, op.width + ft, frameMat, 'wood', false);
        }
      }

      if (op.glass) {
        const gOff = axis === 'x' ? { x: 0, z: 0.14 } : { x: 0.14, z: 0 };
        this.destruction.addGlassPane(
          `${idPrefix}_glass_${idx}`,
          ox + gOff.x,
          baseY + op.bottom,
          oz + gOff.z,
          op.width - 0.08,
          op.height - 0.08,
          axis
        );
      }

      if (op.barricade) {
        this.destruction.addBarricade(
          `${idPrefix}_bar_${idx}`,
          ox,
          baseY + op.bottom,
          oz,
          op.width - 0.06,
          op.height - 0.06,
          axis,
          op.isGarage ?? false,
          op.portalId
        );
      }

      cursor = opEnd;
    });

    placeSeg(cursor, end, 0, height);
  }

  public addStaircase(
    x: number,
    yStart: number,
    zStart: number,
    width: number,
    rise: number,
    zEnd: number,
    steps: number,
    tex: TextureSetKey,
    axis: 'z' | 'x' = 'z'
  ): void {
    const stepH = rise / steps;
    const delta = axis === 'z' ? zEnd - zStart : zEnd - x;
    const stepD = Math.abs(delta) / steps;
    const dir = Math.sign(delta);
    const surf = tex === 'wood' ? 'wood' : 'concrete';

    for (let i = 0; i < steps; i++) {
      const sy = yStart + (i + 0.5) * stepH;
      if (axis === 'z') {
        const sz = zStart + (i + 0.5) * stepD * dir;
        this.addPBRBox(x, sy, sz, width, stepH, stepD + 0.04, tex, 2.0, surf, { castShadow: false });
      } else {
        const sx = x + (i + 0.5) * stepD * dir;
        this.addPBRBox(sx, sy, zStart, stepD + 0.04, stepH, width, tex, 2.0, surf, { castShadow: false });
      }
    }
  }

  /**
   * Detailed Tactical Armored SWAT Van with wheels, hood, tinted cab windshield, headlights & strobe bar!
   */
  public addArmoredVan(cx: number, baseY: number, cz: number, rotY = 0): void {
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const bodyMat = this.mats.getPBR('metal', 2, 1, { color: 0x1b2433, metalness: 0.7, roughness: 0.36 });
    const trimMat = this.mats.special.lightCasing;

    // Lower hull & cabin
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.35, 5.6), bodyMat);
    hull.position.set(0, 1.05, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;
    grp.add(hull);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.85, 4.1), bodyMat);
    cabin.position.set(0, 2.05, 0.55);
    cabin.castShadow = true;
    grp.add(cabin);

    // Armored windshield
    const shield = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.62, 0.14), this.mats.special.glass);
    shield.position.set(0, 2.0, -1.52);
    shield.rotation.x = -0.22;
    grp.add(shield);

    // Front bumper bullbar
    const bull = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.45, 0.25), trimMat);
    bull.position.set(0, 0.72, -2.9);
    grp.add(bull);

    // 4 Rubber Tires + Alloy Rims
    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.34, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 10);
    rimGeo.rotateZ(Math.PI / 2);
    for (const wx of [-1.2, 1.2]) {
      for (const wz of [-1.8, 1.75]) {
        const tire = new THREE.Mesh(wheelGeo, this.mats.special.tireRubber);
        tire.position.set(wx, 0.48, wz);
        grp.add(tire);
        const rim = new THREE.Mesh(rimGeo, this.mats.special.gunMetal);
        rim.position.set(wx, 0.48, wz);
        grp.add(rim);
      }
    }

    // Glowing headlights + dual-color roof strobe bar
    for (const hx of [-0.88, 0.88]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.1), this.mats.special.headlightGlow);
      hl.position.set(hx, 1.15, -2.82);
      grp.add(hl);
    }
    const barL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.3), this.mats.special.visorGlowAlpha);
    barL.position.set(-0.42, 2.56, -0.75);
    grp.add(barL);
    const barR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.3), this.mats.special.redEmergency);
    barR.position.set(0.42, 2.56, -0.75);
    grp.add(barR);

    // Solid Rapier box collider matching van footprint
    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const bw = 2.6 * cos + 5.8 * sin;
    const bd = 5.8 * cos + 2.6 * sin;
    this.physics.addStaticBox(cx, baseY + 1.25, cz, bw, 2.5, bd);
    this.staticMeshes.push(hull, cabin);
  }

  /**
   * Courtyard / Industrial Floodlight Tower with Translucent Volumetric Light Shaft!
   */
  public addFloodlightTower(
    x: number,
    z: number,
    targetX: number,
    targetZ: number,
    height = 7.0,
    withPointLight = true,
    warm = false
  ): void {
    this.addStaticBox(x, height * 0.5, z, 0.24, height, 0.24, this.mats.getPBR('metal'), 'metal');
    const head = this.addStaticBox(
      x,
      height,
      z,
      1.05,
      0.34,
      0.42,
      this.mats.special.lightCasing,
      'metal',
      false,
      false
    );
    head.lookAt(targetX, 1.2, targetZ);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.08), this.mats.special.lampEmissiveOn);
    bulb.position.set(0, 0, 0.22);
    head.add(bulb);

    // Soft additive volumetric cone projecting downward!
    const coneGeo = new THREE.ConeGeometry(3.8, height * 1.15, 16, 1, true);
    const cone = new THREE.Mesh(
      coneGeo,
      warm ? this.mats.special.volumetricBeamWarm : this.mats.special.volumetricBeamBlue
    );
    cone.position.set((x + targetX) * 0.18 + x * 0.82, height * 0.5, (z + targetZ) * 0.18 + z * 0.82);
    this.root.add(cone);

    if (withPointLight) {
      const l = new THREE.PointLight(warm ? 0xffd194 : 0xa3ccff, 9.0, 30, 1.55);
      l.position.set(x, height - 0.3, z);
      this.root.add(l);
    }
  }

  /**
   * Distant skyline / pine forest / harbor cranes / snowy alpine mountains / dark metro surround!
   */
  public addSurroundingBackdrop(style: 'suburbs' | 'urban' | 'harbor' | 'alpine' | 'metro'): void {
    const outerColor = style === 'alpine' ? 0xcad9e6 : style === 'metro' ? 0x05070c : 0x0b0f17;
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 360),
      new THREE.MeshStandardMaterial({ color: outerColor, roughness: style === 'alpine' ? 0.85 : 0.96 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.45;
    this.root.add(outerGround);

    if (style === 'metro') {
      // Dark cavernous concrete shell enclosing subterranean metro complex
      const shell = new THREE.Mesh(
        new THREE.BoxGeometry(115, 22, 115),
        new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.95, side: THREE.BackSide })
      );
      shell.position.set(0, 6.5, 0);
      this.root.add(shell);
      return;
    }

    if (style === 'alpine') {
      // Snow-dusted pine forest ring
      const trunkMat = this.mats.getPBR('bark', 1, 2, { color: 0x4b382a });
      const foliageMat = this.mats.special.snowPineFoliage;
      const snowCapMat = this.mats.getPBR('snow', 1, 1, { roughness: 0.72 });
      for (let i = 0; i < 52; i++) {
        const ang = (i / 52) * Math.PI * 2 + (i % 3) * 0.04;
        const rad = 39 + (i % 5) * 6.5;
        const tx = Math.cos(ang) * rad;
        const tz = Math.sin(ang) * rad;
        const h = 8.5 + (i % 4) * 3.4;

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, h * 0.34, 6), trunkMat);
        trunk.position.set(tx, h * 0.17, tz);
        this.root.add(trunk);

        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.8 + (i % 3) * 0.65, h * 0.84, 7), foliageMat);
        cone.position.set(tx, h * 0.6, tz);
        this.root.add(cone);

        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.5 + (i % 3) * 0.35, h * 0.32, 7), snowCapMat);
        cap.position.set(tx, h * 0.88, tz);
        this.root.add(cap);
      }

      // Dramatic snow-capped Alpine peaks on the far horizon
      const peakRockMat = new THREE.MeshStandardMaterial({ color: 0x3b4856, roughness: 0.92 });
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + 0.15;
        const rad = 110 + (i % 3) * 18;
        const px = Math.cos(ang) * rad;
        const pz = Math.sin(ang) * rad;
        const ph = 42 + (i % 5) * 14;
        const pr = 26 + (i % 4) * 8;
        const mtn = new THREE.Mesh(new THREE.ConeGeometry(pr, ph, 6), peakRockMat);
        mtn.position.set(px, ph * 0.48 - 1, pz);
        this.root.add(mtn);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(pr * 0.45, ph * 0.42, 6), snowCapMat);
        cap.position.set(px, ph * 0.77 - 1, pz);
        this.root.add(cap);
      }
      return;
    }

    if (style === 'suburbs') {
      // Pine trees & distant suburban roofline silhouettes
      const trunkMat = this.mats.special.darkFurniture;
      const foliageMat = this.mats.special.pineFoliage;
      for (let i = 0; i < 42; i++) {
        const ang = (i / 42) * Math.PI * 2 + (i % 3) * 0.04;
        const rad = 41 + (i % 5) * 6.5;
        const tx = Math.cos(ang) * rad;
        const tz = Math.sin(ang) * rad;
        const h = 7.5 + (i % 4) * 3.2;

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, h * 0.35, 6), trunkMat);
        trunk.position.set(tx, h * 0.17, tz);
        this.root.add(trunk);

        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6 + (i % 3) * 0.6, h * 0.85, 7), foliageMat);
        cone.position.set(tx, h * 0.62, tz);
        this.root.add(cone);
      }
    }

    // Distant lit urban/industrial skyline towers on the far horizon
    const towerCount = style === 'urban' ? 38 : style === 'harbor' ? 22 : 18;
    const winMatWarm = new THREE.MeshBasicMaterial({ color: 0xffd280 });
    const winMatBlue = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
    for (let i = 0; i < towerCount; i++) {
      const ang = (i / towerCount) * Math.PI * 2;
      const rad = style === 'urban' ? 56 + (i % 4) * 14 : 74 + (i % 3) * 16;
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad;
      const bw = 7 + (i % 4) * 3.5;
      const bd = 7 + ((i + 2) % 4) * 3.5;
      const bh = style === 'urban' ? 24 + (i % 6) * 11 : 14 + (i % 5) * 7;

      const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), this.mats.special.cityTower);
      bldg.position.set(bx, bh * 0.5 - 0.5, bz);
      this.root.add(bldg);

      // Aviation beacon / lit window band
      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.6, 0.45, bd * 0.6),
        i % 3 === 0 ? this.mats.special.redEmergency : i % 2 === 0 ? winMatWarm : winMatBlue
      );
      beacon.position.set(bx, bh - 2.0, bz);
      this.root.add(beacon);
    }

    if (style === 'harbor') {
      // Giant silhouette shipyard container cranes
      const craneMat = this.mats.getPBR('rust_metal', 2, 2, { color: 0x3b4856 });
      for (const cx of [-44, 44]) {
        const leg1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 24, 1.4), craneMat);
        leg1.position.set(cx, 12, -16);
        this.root.add(leg1);
        const leg2 = leg1.clone();
        leg2.position.z = 16;
        this.root.add(leg2);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 42), craneMat);
        boom.position.set(cx, 22, 0);
        this.root.add(boom);
        const warn = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), this.mats.special.redEmergency);
        warn.position.set(cx, 24.5, 0);
        this.root.add(warn);
      }
    }
  }

  /**
   * Elongated vertical rain streak lines (much more realistic than square point sprites!).
   */
  public addRainStreaks(
    count = 950,
    areaW = 68,
    areaD = 68,
    excludeIndoor?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      let x = (Math.random() - 0.5) * areaW;
      let z = (Math.random() - 0.5) * areaD;
      if (
        excludeIndoor &&
        x > excludeIndoor.minX &&
        x < excludeIndoor.maxX &&
        z > excludeIndoor.minZ &&
        z < excludeIndoor.maxZ
      ) {
        x = x < 0 ? excludeIndoor.minX - 1.2 - Math.random() * 14 : excludeIndoor.maxX + 1.2 + Math.random() * 14;
      }
      const y = Math.random() * 20;
      const len = 0.55 + Math.random() * 0.45;
      positions[i * 6 + 0] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x + 0.06;
      positions[i * 6 + 4] = y - len;
      positions[i * 6 + 5] = z + 0.04;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xaad0f5,
      transparent: true,
      opacity: 0.28
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.root.add(this.rainLines);
  }

  /**
   * Gentle drifting winter snowfall particles outside Alpine Chalet!
   */
  public addSnowfall(
    count = 1200,
    areaW = 72,
    areaD = 72,
    excludeIndoor?: { minX: number; maxX: number; minZ: number; maxZ: number }
  ): void {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      let x = (Math.random() - 0.5) * areaW;
      let z = (Math.random() - 0.5) * areaD;
      if (
        excludeIndoor &&
        x > excludeIndoor.minX &&
        x < excludeIndoor.maxX &&
        z > excludeIndoor.minZ &&
        z < excludeIndoor.maxZ
      ) {
        x = x < 0 ? excludeIndoor.minX - 1.5 - Math.random() * 16 : excludeIndoor.maxX + 1.5 + Math.random() * 16;
      }
      positions[i * 3 + 0] = x;
      positions[i * 3 + 1] = Math.random() * 22;
      positions[i * 3 + 2] = z;
    }

    // Soft circular radial snowflake texture (eliminates harsh white square pixels!)
    const sfCanvas = document.createElement('canvas');
    sfCanvas.width = 32;
    sfCanvas.height = 32;
    const sctx = sfCanvas.getContext('2d')!;
    const grad = sctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(240, 248, 255, 0.95)');
    grad.addColorStop(0.45, 'rgba(220, 236, 252, 0.55)');
    grad.addColorStop(1, 'rgba(220, 236, 252, 0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 32, 32);
    const sfTex = new THREE.CanvasTexture(sfCanvas);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xeef6ff,
      map: sfTex,
      size: 0.22,
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.root.add(this.snowPoints);
  }

  /**
   * Iconic Alpine Chalet Stone Hearth Fireplace with Glowing Embers & Warm Flickering Light!
   */
  public addFireplace(cx: number, baseY: number, cz: number, rotY = 0): void {
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const stone = this.mats.getPBR('stone_tile', 1.6, 2.2, { roughness: 0.85 });
    // Hearth plinth & pillars + chimney shaft
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 1.4), stone);
    plinth.position.set(0, 0.175, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    grp.add(plinth);

    for (const px of [-1.25, 1.25]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.8, 1.2), stone);
      pil.position.set(px, 1.15, 0);
      pil.castShadow = true;
      grp.add(pil);
    }

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.4, 1.2), stone);
    chimney.position.set(0, 4.7, 0);
    chimney.castShadow = true;
    grp.add(chimney);

    const mantel = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 1.55), this.mats.special.darkFurniture);
    mantel.position.set(0, 2.05, 0.08);
    grp.add(mantel);

    // Logs + Glowing Ember Firebox!
    const ember = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.38, 0.65), this.mats.special.fireGlow);
    ember.position.set(0, 0.56, 0);
    grp.add(ember);

    const fireLight = new THREE.PointLight(0xff8433, 12.0, 18, 1.5);
    fireLight.position.set(0, 1.1, 0.45);
    grp.add(fireLight);

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    this.physics.addStaticBox(cx, baseY + 3.5, cz, 3.4 * cos + 1.4 * sin, 7.0, 1.4 * cos + 3.4 * sin);
    this.staticMeshes.push(plinth, chimney);
  }

  /**
   * Walk-through Underground Metro Subway Car with Open Side Boarding Doors, Interior Benches & Shattering Windows!
   */
  public addSubwayCar(
    cx: number,
    baseY: number,
    cz: number,
    length = 15.0,
    stripeHex = 0x0284c7,
    idPrefix = 'train'
  ): void {
    const w = 3.1;
    const h = 2.95;
    const bodyMat = this.mats.getPBR('metal', 3, 1.2, { color: 0xc2cbd4, metalness: 0.72, roughness: 0.34 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: stripeHex, roughness: 0.42, metalness: 0.3 });
    const floorMat = this.mats.getPBR('painted_concrete', 2, 4, { color: 0x3b444f });

    // Train floor & roof
    this.addStaticBox(cx, baseY + 0.14, cz, w, 0.28, length, floorMat, 'metal', true, false);
    this.addStaticBox(cx, baseY + h - 0.12, cz, w + 0.1, 0.24, length, bodyMat, 'metal', true, true);

    // Front & Back closed bulkheads with glowing transit headlamps
    this.addStaticBox(cx, baseY + h * 0.5, cz - length * 0.5, w, h, 0.25, bodyMat, 'metal', true, true);
    this.addStaticBox(cx, baseY + h * 0.5, cz + length * 0.5, w, h, 0.25, bodyMat, 'metal', true, true);
    for (const hx of [-0.9, 0.9]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.08), this.mats.special.headlightGlow);
      lamp.position.set(cx + hx, baseY + 1.15, cz + length * 0.5 + 0.14);
      this.root.add(lamp);
    }

    // Side walls with 2 wide open boarding doorways + breakable windows!
    const doorOffsets = [-length * 0.27, length * 0.27];
    for (const side of [-1, 1]) {
      const sx = cx + side * (w * 0.5 - 0.08);
      // Lower skirt & upper header + stripe
      this.addStaticBox(sx, baseY + h - 0.32, cz, 0.16, 0.36, length, stripeMat, 'metal', false, false);
      // Solid pillar segments between doors (center & ends)
      const segs: [number, number][] = [
        [-length * 0.5, doorOffsets[0] - 1.1],
        [doorOffsets[0] + 1.1, doorOffsets[1] - 1.1],
        [doorOffsets[1] + 1.1, length * 0.5]
      ];
      segs.forEach(([z0, z1], sIdx) => {
        const sl = z1 - z0;
        const zm = (z0 + z1) * 0.5;
        if (sl < 0.2) return;
        // Lower waist wall
        this.addStaticBox(sx, baseY + 0.65, cz + zm, 0.18, 1.05, sl, bodyMat, 'metal', true, true);
        // Breakable window glass above waist
        if (sl > 1.2) {
          this.destruction.addGlassPane(
            `${idPrefix}_g_${side > 0 ? 'e' : 'w'}_${sIdx}`,
            sx,
            baseY + 1.18,
            cz + zm,
            sl - 0.15,
            1.28,
            'z'
          );
        }
      });
    }

    // Interior transit light strip
    const l = new THREE.PointLight(0xd9f2ff, 6.5, 14, 1.5);
    l.position.set(cx, baseY + h - 0.45, cz);
    this.root.add(l);
  }

  /**
   * Glowing Cyan Bio-Lab Containment Cylinder with Steel Caps & Point Light!
   */
  public addBioTank(cx: number, baseY: number, cz: number, height = 3.2): void {
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);
    this.root.add(grp);

    const capMat = this.mats.special.lightCasing;
    const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.82, 0.42, 16), capMat);
    bot.position.y = 0.21;
    grp.add(bot);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.42, 16), capMat);
    top.position.y = height - 0.21;
    grp.add(top);

    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.64, 0.64, height - 0.8, 16),
      this.mats.special.bioTubeGlow
    );
    tube.position.y = height * 0.5;
    grp.add(tube);

    const light = new THREE.PointLight(0x22d3ee, 5.5, 11, 1.6);
    light.position.y = height * 0.55;
    grp.add(light);

    this.physics.addStaticBox(cx, baseY + height * 0.5, cz, 1.5, height, 1.5);
    this.staticMeshes.push(bot, tube);
  }

  public registerHardpointSpot(
    id: string,
    name: string,
    floorLabel: string,
    pos: THREE.Vector3,
    radius = 4.0
  ): void {
    this.hardpointSpots.push({
      id,
      name,
      floorLabel,
      position: pos.clone(),
      radius
    });
  }

  public addSofa(cx: number, baseY: number, cz: number, rotY = 0): void {
    const g = new THREE.Group();
    g.position.set(cx, baseY, cz);
    g.rotation.y = rotY;
    this.root.add(g);

    const fab = this.mats.special.sofaFabric;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.46, 3.2), fab);
    seat.position.set(0, 0.24, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    g.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.88, 3.2), fab);
    back.position.set(-0.4, 0.56, 0);
    back.castShadow = true;
    g.add(back);

    for (const az of [-1.48, 1.48]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.64, 0.24), fab);
      arm.position.set(0, 0.34, az);
      g.add(arm);
    }

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    this.physics.addStaticBox(cx, baseY + 0.5, cz, 1.1 * cos + 3.2 * sin, 1.0, 3.2 * cos + 1.1 * sin);
    this.staticMeshes.push(seat, back);
  }

  public addTacticalDeskWithMonitors(cx: number, baseY: number, cz: number, rotY = 0): void {
    const g = new THREE.Group();
    g.position.set(cx, baseY, cz);
    g.rotation.y = rotY;
    this.root.add(g);

    const wood = this.mats.special.darkFurniture;
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 1.25), wood);
    top.position.set(0, 0.88, 0);
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    for (const lx of [-1.4, 1.4]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.86, 1.15), this.mats.special.lightCasing);
      leg.position.set(lx, 0.43, 0);
      g.add(leg);
    }

    // Triple glowing tactical command monitors
    for (const mx of [-0.95, 0, 0.95]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.08), this.mats.special.lightCasing);
      stand.position.set(mx, 1.05, -0.35);
      g.add(stand);
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.48, 0.05), this.mats.special.screenGlow);
      mon.position.set(mx, 1.32, -0.35);
      mon.rotation.y = mx * -0.18;
      g.add(mon);
    }

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    this.physics.addStaticBox(cx, baseY + 0.48, cz, 3.2 * cos + 1.25 * sin, 0.96, 1.25 * cos + 3.2 * sin);
    this.staticMeshes.push(top);
  }

  public addShippingContainer(
    cx: number,
    baseY: number,
    cz: number,
    length: number,
    axis: 'x' | 'z',
    colorHex: number,
    openThrough = false
  ): void {
    const w = axis === 'x' ? length : 2.6;
    const d = axis === 'z' ? length : 2.6;
    const h = 2.75;
    const mat = this.mats.getPBR('container', length / 2.2, 1.1, {
      color: colorHex,
      roughness: 0.56,
      metalness: 0.24
    });

    if (!openThrough) {
      this.addStaticBox(cx, baseY + h * 0.5, cz, w, h, d, mat, 'metal', true, true);
    } else {
      // Walk-through open shipping container (floor, roof, 2 side walls)
      this.addStaticBox(cx, baseY + 0.08, cz, w, 0.16, d, this.mats.getPBR('wood', 2, 1), 'wood', true, false);
      this.addStaticBox(cx, baseY + h - 0.08, cz, w, 0.16, d, mat, 'metal', true, true);
      if (axis === 'x') {
        this.addStaticBox(cx, baseY + h * 0.5, cz - 1.22, length, h, 0.16, mat, 'metal', true, true);
        this.addStaticBox(cx, baseY + h * 0.5, cz + 1.22, length, h, 0.16, mat, 'metal', true, true);
      } else {
        this.addStaticBox(cx - 1.22, baseY + h * 0.5, cz, 0.16, h, length, mat, 'metal', true, true);
        this.addStaticBox(cx + 1.22, baseY + h * 0.5, cz, 0.16, h, length, mat, 'metal', true, true);
      }
    }
  }

  public registerDominationZone(
    id: 'A' | 'B' | 'C',
    name: string,
    floorLabel: string,
    pos: THREE.Vector3,
    radius: number
  ): void {
    const ringGeo = new THREE.RingGeometry(radius - 0.16, radius, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.copy(pos);
    this.root.add(ringMesh);

    const colGeo = new THREE.CylinderGeometry(radius, radius, 2.3, 32, 1, true);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.08,
      depthWrite: false
    });
    const beaconMesh = new THREE.Mesh(colGeo, colMat);
    beaconMesh.position.set(pos.x, pos.y + 1.15, pos.z);
    this.root.add(beaconMesh);

    const light = new THREE.PointLight(0xe2e8f0, 2.8, 9);
    light.position.set(pos.x, pos.y + 1.2, pos.z);
    this.root.add(light);

    this.domZones.push({
      id,
      name,
      floorLabel,
      position: pos.clone(),
      radius,
      owner: 'neutral',
      capturingTeam: null,
      progress: 0,
      contested: false,
      ringMesh,
      beaconMesh,
      light
    });
  }

  public registerBombSite(
    id: 'A' | 'B',
    name: string,
    floorLabel: string,
    pos: THREE.Vector3,
    radius = 3.6
  ): void {
    const grp = new THREE.Group();
    grp.position.copy(pos);
    this.root.add(grp);

    // Armored R6 Biohazard Bomb Chassis + Twin Glowing Chemical Vials!
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.78), this.mats.special.bombCase);
    base.position.y = 0.36;
    base.castShadow = true;
    grp.add(base);

    const topUnit = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 0.56), this.mats.special.lightCasing);
    topUnit.position.y = 0.88;
    grp.add(topUnit);

    const vialMat = this.mats.special.bombBioGlow.clone();
    for (const vx of [-0.24, 0.24]) {
      const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.52, 12), vialMat);
      vial.position.set(vx, 0.85, 0.14);
      grp.add(vial);
    }

    // Yellow hazard perimeter ring on floor
    const ringGeo = new THREE.RingGeometry(radius - 0.12, radius, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    ring.position.y = 0.04;
    grp.add(ring);

    const light = new THREE.PointLight(0x4ade80, 4.5, 9);
    light.position.set(0, 1.3, 0);
    grp.add(light);

    grp.visible = false; // toggled visible in Bomb mode!

    this.bombSites.push({
      id,
      name,
      floorLabel,
      position: pos.clone(),
      radius,
      group: grp,
      vialMat,
      light
    });
  }

  public registerCtfFlag(team: Team, name: string, homePos: THREE.Vector3): void {
    const grp = new THREE.Group();
    grp.position.copy(homePos);
    this.root.add(grp);

    // Metallic tactical flagpole + weighted base plate
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.75, 0.1, 20),
      this.mats.special.lightCasing
    );
    plate.position.y = 0.05;
    grp.add(plate);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.045, 2.75, 10),
      this.mats.special.gunMetal
    );
    pole.position.y = 1.38;
    grp.add(pole);

    // Segmented cloth banner (animated wave in loop!)
    const clothGeo = new THREE.PlaneGeometry(1.15, 0.68, 8, 2);
    clothGeo.translate(0.58, 0, 0);
    const clothMesh = new THREE.Mesh(
      clothGeo,
      team === 'alpha' ? this.mats.special.flagAlpha : this.mats.special.flagBravo
    );
    clothMesh.position.set(0, 2.32, 0);
    grp.add(clothMesh);

    const light = new THREE.PointLight(team === 'alpha' ? 0x38bdf8 : 0xf97316, 4.5, 10);
    light.position.set(0, 2.2, 0);
    grp.add(light);

    grp.visible = false; // toggled visible in CTF mode!

    this.ctfFlags.push({
      team,
      name,
      homePos: homePos.clone(),
      position: homePos.clone(),
      state: 'home',
      carrierId: null,
      carrierName: null,
      dropTimer: 0,
      group: grp,
      clothMesh,
      light
    });
  }
}
