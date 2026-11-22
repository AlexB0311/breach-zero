import * as THREE from 'three';
import { CamoId } from '../types';
import { CAMOS } from '../config/loadouts';

export type TextureSetKey =
  | 'brick'
  | 'plaster'
  | 'concrete'
  | 'parquet'
  | 'wood'
  | 'plywood'
  | 'metal'
  | 'garage_metal'
  | 'asphalt'
  | 'tile'
  | 'roof'
  | 'marble'
  | 'container'
  | 'carpet'
  | 'stone_tile'
  | 'rust_metal'
  | 'snow'
  | 'asphalt_snow'
  | 'lab_tile'
  | 'terrazzo'
  | 'painted_concrete'
  | 'bark';

interface LoadedTextureSet {
  diff?: THREE.Texture;
  nor?: THREE.Texture;
  rough?: THREE.Texture;
}

export class MaterialLibrary {
  private loader = new THREE.TextureLoader();
  private sets = new Map<TextureSetKey, LoadedTextureSet>();
  private cache = new Map<string, THREE.Material>();
  private camoCache = new Map<CamoId, THREE.MeshStandardMaterial>();
  private maxAniso = 8;

  public special!: {
    barricadePlank: THREE.MeshStandardMaterial;
    barricadeTape: THREE.MeshStandardMaterial;
    glass: THREE.MeshPhysicalMaterial;
    studWood: THREE.MeshStandardMaterial;
    hatchSteel: THREE.MeshStandardMaterial;
    reinforcedSteel: THREE.MeshStandardMaterial;
    gunMetal: THREE.MeshStandardMaterial;
    gunPolymer: THREE.MeshStandardMaterial;
    gunBrass: THREE.MeshStandardMaterial;
    sofaFabric: THREE.MeshStandardMaterial;
    darkFurniture: THREE.MeshStandardMaterial;
    whiteCounter: THREE.MeshStandardMaterial;
    tacticalCrate: THREE.MeshStandardMaterial;
    gloveDark: THREE.MeshStandardMaterial;
    sleeveTac: THREE.MeshStandardMaterial;
    screenGlow: THREE.MeshStandardMaterial;
    lightCasing: THREE.MeshStandardMaterial;
    goldBullion: THREE.MeshStandardMaterial;
    bombBioGlow: THREE.MeshStandardMaterial;
    bombCase: THREE.MeshStandardMaterial;
    flagAlpha: THREE.MeshStandardMaterial;
    flagBravo: THREE.MeshStandardMaterial;
    tireRubber: THREE.MeshStandardMaterial;
    headlightGlow: THREE.MeshStandardMaterial;
    redEmergency: THREE.MeshStandardMaterial;
    fireGlow: THREE.MeshStandardMaterial;
    bioTubeGlow: THREE.MeshStandardMaterial;
    pineFoliage: THREE.MeshStandardMaterial;
    snowPineFoliage: THREE.MeshStandardMaterial;
    cityTower: THREE.MeshStandardMaterial;
    volumetricBeamBlue: THREE.MeshBasicMaterial;
    volumetricBeamWarm: THREE.MeshBasicMaterial;
    bulletHole: THREE.MeshBasicMaterial;
    bloodDecal: THREE.MeshBasicMaterial;
    bloodPool: THREE.MeshBasicMaterial;
    smokeSprite: THREE.SpriteMaterial;
    dustSprite: THREE.SpriteMaterial;
    lampEmissiveOn: THREE.MeshStandardMaterial;
    lampEmissiveOff: THREE.MeshStandardMaterial;
    alphaSuit: THREE.MeshStandardMaterial;
    alphaVest: THREE.MeshStandardMaterial;
    bravoSuit: THREE.MeshStandardMaterial;
    bravoVest: THREE.MeshStandardMaterial;
    visorGlowAlpha: THREE.MeshStandardMaterial;
    visorGlowBravo: THREE.MeshStandardMaterial;
    skinTone: THREE.MeshStandardMaterial;
  };

  async init(maxAnisotropy: number, onProgress?: (p: number) => void): Promise<void> {
    this.maxAniso = Math.min(maxAnisotropy, 16);

    let manifest: { textures?: Record<string, Record<string, string>> } = {};
    try {
      const res = await fetch('./assets/manifest.json');
      if (res.ok) manifest = await res.json();
    } catch {
      // fallback
    }

    const keys: TextureSetKey[] = [
      'brick',
      'plaster',
      'concrete',
      'parquet',
      'wood',
      'plywood',
      'metal',
      'garage_metal',
      'asphalt',
      'tile',
      'roof',
      'marble',
      'container',
      'carpet',
      'stone_tile',
      'rust_metal',
      'snow',
      'asphalt_snow',
      'lab_tile',
      'terrazzo',
      'painted_concrete',
      'bark'
    ];

    let done = 0;
    await Promise.all(
      keys.map(async (key) => {
        const entry = manifest.textures?.[key];
        const set: LoadedTextureSet = {};
        if (entry) {
          const loadTex = async (relUrl: string | undefined, isColor: boolean) => {
            if (!relUrl) return undefined;
            try {
              const tex = await this.loader.loadAsync(`./${relUrl}`);
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              tex.anisotropy = this.maxAniso;
              tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
              return tex;
            } catch {
              return undefined;
            }
          };
          const [diff, nor, rough] = await Promise.all([
            loadTex(entry.diff, true),
            loadTex(entry.nor, false),
            loadTex(entry.rough, false)
          ]);
          set.diff = diff;
          set.nor = nor;
          set.rough = rough;
        }
        this.sets.set(key, set);
        done++;
        onProgress?.(done / keys.length);
      })
    );

    this.buildSpecialMaterials();
  }

  public getCamoMaterial(camoId: CamoId = 'carbon'): THREE.MeshStandardMaterial {
    const existing = this.camoCache.get(camoId);
    if (existing) return existing;

    const def = CAMOS.find((c) => c.id === camoId) || CAMOS[0];
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = def.primary;
    ctx.fillRect(0, 0, 256, 256);

    if (camoId === 'carbon') {
      ctx.fillStyle = def.secondary;
      for (let y = 0; y < 256; y += 8) {
        for (let x = (y % 16 === 0 ? 0 : 4); x < 256; x += 8) {
          ctx.fillRect(x, y, 4, 4);
        }
      }
    } else if (camoId === 'cyber') {
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = 2;
      for (let i = 0; i < 24; i++) {
        const x = (i * 37) % 240;
        const y = (i * 53) % 240;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 42, y);
        ctx.lineTo(x + 56, y + 14);
        ctx.stroke();
      }
    } else if (camoId === 'gold') {
      const gr = ctx.createLinearGradient(0, 0, 256, 256);
      gr.addColorStop(0, '#c6921d');
      gr.addColorStop(0.5, '#f6d365');
      gr.addColorStop(1, '#9c6f12');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      for (let y = 0; y < 256; y += 4) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
    } else {
      // Digital tactical splinter camo blocks (Arctic / Desert / Crimson / Emerald)
      for (let i = 0; i < 55; i++) {
        ctx.fillStyle = i % 4 === 0 ? def.accent : def.secondary;
        const w = 16 + ((i * 19) % 44);
        const h = 10 + ((i * 23) % 28);
        ctx.fillRect((i * 47) % 240, (i * 71) % 240, w, h);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAniso;

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: this.sets.get('metal')?.nor,
      normalScale: new THREE.Vector2(0.22, 0.22),
      metalness: def.metalness,
      roughness: def.roughness
    });
    this.camoCache.set(camoId, mat);
    return mat;
  }

  public getPBR(
    key: TextureSetKey,
    repeatX = 1,
    repeatY = 1,
    opts?: {
      color?: number;
      roughness?: number;
      metalness?: number;
      normalScale?: number;
    }
  ): THREE.MeshStandardMaterial {
    const cacheKey = `${key}_${repeatX.toFixed(2)}_${repeatY.toFixed(2)}_${opts?.color ?? 'd'}_${opts?.roughness ?? 'd'}_${opts?.metalness ?? 'd'}`;
    const existing = this.cache.get(cacheKey);
    if (existing) return existing as THREE.MeshStandardMaterial;

    const set = this.sets.get(key);
    const cloneWithRepeat = (tex?: THREE.Texture) => {
      if (!tex) return undefined;
      const t = tex.clone();
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
      t.anisotropy = this.maxAniso;
      t.needsUpdate = true;
      return t;
    };

    const fallbackColors: Record<TextureSetKey, number> = {
      brick: 0x6b3a2c,
      plaster: 0xc2beb6,
      concrete: 0x5c6066,
      parquet: 0x6e4e35,
      wood: 0x7c5838,
      plywood: 0x9b7a52,
      metal: 0x3b414a,
      garage_metal: 0x454d58,
      asphalt: 0x22252b,
      tile: 0x867d73,
      roof: 0x2c3038,
      marble: 0xb8bec6,
      container: 0x2c4b68,
      carpet: 0x383230,
      stone_tile: 0x6e7175,
      rust_metal: 0x543b30,
      snow: 0xdbe6f0,
      asphalt_snow: 0x56606b,
      lab_tile: 0xcad3db,
      terrazzo: 0x8b929a,
      painted_concrete: 0x49535e,
      bark: 0x4e3927
    };

    const isMetallic = key === 'metal' || key === 'garage_metal' || key === 'container' || key === 'rust_metal';

    const mat = new THREE.MeshStandardMaterial({
      color: opts?.color ?? (set?.diff ? 0xffffff : fallbackColors[key]),
      map: cloneWithRepeat(set?.diff),
      normalMap: cloneWithRepeat(set?.nor),
      normalScale: new THREE.Vector2(opts?.normalScale ?? 1.15, opts?.normalScale ?? 1.15),
      roughnessMap: cloneWithRepeat(set?.rough),
      roughness: opts?.roughness ?? (set?.rough ? 0.9 : 0.78),
      metalness: opts?.metalness ?? (isMetallic ? 0.52 : 0.06)
    });

    this.cache.set(cacheKey, mat);
    return mat;
  }

  private buildSpecialMaterials(): void {
    // Barricade plank texture
    const barricadeCanvas = document.createElement('canvas');
    barricadeCanvas.width = 512;
    barricadeCanvas.height = 128;
    const ctx = barricadeCanvas.getContext('2d')!;
    ctx.fillStyle = '#8b633a';
    ctx.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(35,20,8,0.25)' : 'rgba(215,175,120,0.12)';
      ctx.fillRect(0, Math.random() * 128, 512, 2 + Math.random() * 4);
    }
    ctx.fillStyle = '#eab308';
    ctx.fillRect(190, 0, 132, 128);
    ctx.fillStyle = '#18181b';
    for (let x = 190; x < 322; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 13, 0);
      ctx.lineTo(x - 12, 128);
      ctx.lineTo(x - 25, 128);
      ctx.closePath();
      ctx.fill();
    }
    const barTex = new THREE.CanvasTexture(barricadeCanvas);
    barTex.colorSpace = THREE.SRGBColorSpace;
    barTex.anisotropy = this.maxAniso;

    // Reinforced Steel Wall Canvas
    const reinfCanvas = document.createElement('canvas');
    reinfCanvas.width = 256;
    reinfCanvas.height = 256;
    const rctx = reinfCanvas.getContext('2d')!;
    rctx.fillStyle = '#252b34';
    rctx.fillRect(0, 0, 256, 256);
    rctx.strokeStyle = '#11151b';
    rctx.lineWidth = 6;
    for (let y = 32; y < 256; y += 64) {
      rctx.beginPath();
      rctx.moveTo(0, y);
      rctx.lineTo(256, y);
      rctx.stroke();
    }
    rctx.fillStyle = '#94a3b8';
    for (let x = 24; x < 256; x += 64) {
      for (let y = 16; y < 256; y += 64) {
        rctx.beginPath();
        rctx.arc(x, y, 4.5, 0, Math.PI * 2);
        rctx.fill();
      }
    }
    const reinfTex = new THREE.CanvasTexture(reinfCanvas);
    reinfTex.wrapS = THREE.RepeatWrapping;
    reinfTex.wrapT = THREE.RepeatWrapping;
    reinfTex.colorSpace = THREE.SRGBColorSpace;

    // Radial Bullet Hole Scorch Texture (crisp round chip instead of square black box!)
    const bhCanvas = document.createElement('canvas');
    bhCanvas.width = 64;
    bhCanvas.height = 64;
    const bhx = bhCanvas.getContext('2d')!;
    const bhg = bhx.createRadialGradient(32, 32, 3, 32, 32, 28);
    bhg.addColorStop(0, 'rgba(5, 6, 8, 0.96)');
    bhg.addColorStop(0.32, 'rgba(24, 24, 26, 0.85)');
    bhg.addColorStop(0.6, 'rgba(90, 86, 80, 0.35)');
    bhg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    bhx.fillStyle = bhg;
    bhx.fillRect(0, 0, 64, 64);
    const bhTex = new THREE.CanvasTexture(bhCanvas);

    // Volumetric light gradient
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 64;
    beamCanvas.height = 256;
    const lctx = beamCanvas.getContext('2d')!;
    const lg = lctx.createLinearGradient(0, 0, 0, 256);
    lg.addColorStop(0, 'rgba(255,255,255,0.42)');
    lg.addColorStop(0.55, 'rgba(255,255,255,0.12)');
    lg.addColorStop(1, 'rgba(255,255,255,0.0)');
    lctx.fillStyle = lg;
    lctx.fillRect(0, 0, 64, 256);
    const beamTex = new THREE.CanvasTexture(beamCanvas);

    // Blood splatter
    const bloodCanvas = document.createElement('canvas');
    bloodCanvas.width = 256;
    bloodCanvas.height = 256;
    const bctx = bloodCanvas.getContext('2d')!;
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = Math.random() * 88;
      const r = 6 + Math.random() * (i < 6 ? 34 : 16);
      const gx = 128 + Math.cos(a) * dist;
      const gy = 128 + Math.sin(a) * dist;
      const g = bctx.createRadialGradient(gx, gy, 1, gx, gy, r);
      g.addColorStop(0, 'rgba(92, 4, 4, 0.96)');
      g.addColorStop(0.7, 'rgba(135, 8, 8, 0.85)');
      g.addColorStop(1, 'rgba(70, 0, 0, 0)');
      bctx.fillStyle = g;
      bctx.beginPath();
      bctx.arc(gx, gy, r, 0, Math.PI * 2);
      bctx.fill();
    }
    const bloodTex = new THREE.CanvasTexture(bloodCanvas);
    bloodTex.colorSpace = THREE.SRGBColorSpace;

    // Smoke sprite
    const smokeCanvas = document.createElement('canvas');
    smokeCanvas.width = 256;
    smokeCanvas.height = 256;
    const sctx = smokeCanvas.getContext('2d')!;
    const sg = sctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    sg.addColorStop(0, 'rgba(215, 222, 232, 0.85)');
    sg.addColorStop(0.5, 'rgba(165, 174, 188, 0.45)');
    sg.addColorStop(1, 'rgba(120, 130, 145, 0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 256, 256);
    const smokeTex = new THREE.CanvasTexture(smokeCanvas);
    smokeTex.colorSpace = THREE.SRGBColorSpace;

    // Tactical Monitor Screen
    const scrCanvas = document.createElement('canvas');
    scrCanvas.width = 256;
    scrCanvas.height = 128;
    const scx = scrCanvas.getContext('2d')!;
    scx.fillStyle = '#041221';
    scx.fillRect(0, 0, 256, 128);
    scx.strokeStyle = '#0ea5e9';
    scx.lineWidth = 2;
    scx.strokeRect(8, 8, 110, 112);
    scx.strokeRect(126, 8, 122, 54);
    scx.strokeRect(126, 70, 122, 50);
    scx.fillStyle = '#38bdf8';
    scx.fillRect(16, 18, 80, 6);
    scx.fillStyle = '#f59e0b';
    scx.beginPath();
    scx.arc(62, 68, 22, 0, Math.PI * 2);
    scx.stroke();
    scx.fillStyle = '#22c55e';
    for (let i = 0; i < 6; i++) scx.fillRect(134 + i * 18, 92 - Math.random() * 14, 10, 22);
    const scrTex = new THREE.CanvasTexture(scrCanvas);
    scrTex.colorSpace = THREE.SRGBColorSpace;

    this.special = {
      barricadePlank: new THREE.MeshStandardMaterial({
        map: barTex,
        normalMap: this.sets.get('wood')?.nor,
        roughness: 0.82,
        metalness: 0.05
      }),
      barricadeTape: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.1 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0xaad4eb,
        roughness: 0.06,
        metalness: 0.1,
        transmission: 0.45,
        transparent: true,
        opacity: 0.36,
        reflectivity: 0.92
      }),
      studWood: this.getPBR('wood', 1, 2, { color: 0xb08b62, roughness: 0.88 }),
      hatchSteel: this.getPBR('plywood', 1.5, 1.5, { color: 0x9c7b53, roughness: 0.8 }),
      reinforcedSteel: new THREE.MeshStandardMaterial({
        map: reinfTex,
        normalMap: this.sets.get('metal')?.nor,
        roughness: 0.42,
        metalness: 0.82
      }),
      gunMetal: new THREE.MeshStandardMaterial({
        color: 0x222730,
        normalMap: this.sets.get('metal')?.nor,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughness: 0.28,
        metalness: 0.88
      }),
      gunPolymer: new THREE.MeshStandardMaterial({ color: 0x13161b, roughness: 0.78, metalness: 0.12 }),
      gunBrass: new THREE.MeshStandardMaterial({ color: 0xd9a738, roughness: 0.24, metalness: 0.94 }),
      sofaFabric: this.getPBR('carpet', 2, 2, { color: 0x3b4454, roughness: 0.94 }),
      darkFurniture: this.getPBR('wood', 1, 1, { color: 0x3b2c22, roughness: 0.52 }),
      whiteCounter: this.getPBR('marble', 2, 1, { color: 0x7c8591, roughness: 0.42, metalness: 0.12 }),
      tacticalCrate: this.getPBR('metal', 1, 1, { color: 0x3a4a36, roughness: 0.58, metalness: 0.35 }),
      gloveDark: new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.88, metalness: 0.06 }),
      sleeveTac: new THREE.MeshStandardMaterial({ color: 0x1a2636, roughness: 0.84, metalness: 0.08 }),
      screenGlow: new THREE.MeshStandardMaterial({
        map: scrTex,
        emissive: new THREE.Color(0x38bdf8),
        emissiveMap: scrTex,
        emissiveIntensity: 1.4,
        roughness: 0.2
      }),
      lightCasing: new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.55, metalness: 0.7 }),
      goldBullion: new THREE.MeshStandardMaterial({ color: 0xf0b92b, roughness: 0.2, metalness: 0.95 }),
      bombBioGlow: new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: new THREE.Color(0x22c55e),
        emissiveIntensity: 1.9,
        roughness: 0.2
      }),
      bombCase: new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.48, metalness: 0.72 }),
      flagAlpha: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x0284c7),
        emissiveIntensity: 0.9,
        side: THREE.DoubleSide,
        roughness: 0.65
      }),
      flagBravo: new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: new THREE.Color(0xea580c),
        emissiveIntensity: 0.9,
        side: THREE.DoubleSide,
        roughness: 0.65
      }),
      tireRubber: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.92, metalness: 0.05 }),
      headlightGlow: new THREE.MeshStandardMaterial({
        color: 0xfff8e1,
        emissive: new THREE.Color(0xffefc2),
        emissiveIntensity: 2.0
      }),
      redEmergency: new THREE.MeshStandardMaterial({
        color: 0xff3b3b,
        emissive: new THREE.Color(0xef4444),
        emissiveIntensity: 2.0
      }),
      fireGlow: new THREE.MeshStandardMaterial({
        color: 0xff8c2b,
        emissive: new THREE.Color(0xff6b1a),
        emissiveIntensity: 2.3,
        roughness: 0.4
      }),
      bioTubeGlow: new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: new THREE.Color(0x06b6d4),
        emissiveIntensity: 1.85,
        transparent: true,
        opacity: 0.78,
        roughness: 0.15
      }),
      pineFoliage: new THREE.MeshStandardMaterial({ color: 0x15221c, roughness: 0.95 }),
      snowPineFoliage: new THREE.MeshStandardMaterial({ color: 0x4b626c, roughness: 0.9 }),
      cityTower: new THREE.MeshStandardMaterial({ color: 0x0d1320, roughness: 0.85, metalness: 0.2 }),
      volumetricBeamBlue: new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0x90c8ff,
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      volumetricBeamWarm: new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0xffcf88,
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      bulletHole: new THREE.MeshBasicMaterial({
        map: bhTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      }),
      bloodDecal: new THREE.MeshBasicMaterial({
        map: bloodTex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      }),
      bloodPool: new THREE.MeshBasicMaterial({
        map: bloodTex,
        color: 0x5c0505,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      }),
      smokeSprite: new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0.75,
        depthWrite: false
      }),
      dustSprite: new THREE.SpriteMaterial({
        map: smokeTex,
        color: 0xcfc4b4,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      }),
      lampEmissiveOn: new THREE.MeshStandardMaterial({
        color: 0xfff5dc,
        emissive: new THREE.Color(0xffe4b5),
        emissiveIntensity: 1.5,
        roughness: 0.4
      }),
      lampEmissiveOff: new THREE.MeshStandardMaterial({
        color: 0x1a1e24,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.65
      }),
      alphaSuit: new THREE.MeshStandardMaterial({ color: 0x1a2d47, roughness: 0.82, metalness: 0.08 }),
      alphaVest: new THREE.MeshStandardMaterial({ color: 0x101824, roughness: 0.62, metalness: 0.28 }),
      bravoSuit: new THREE.MeshStandardMaterial({ color: 0x332720, roughness: 0.85, metalness: 0.08 }),
      bravoVest: new THREE.MeshStandardMaterial({ color: 0x1b1614, roughness: 0.62, metalness: 0.28 }),
      visorGlowAlpha: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 2.0,
        roughness: 0.15
      }),
      visorGlowBravo: new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: new THREE.Color(0xf97316),
        emissiveIntensity: 2.0,
        roughness: 0.15
      }),
      skinTone: new THREE.MeshStandardMaterial({ color: 0xb98c72, roughness: 0.75 })
    };
  }
}
