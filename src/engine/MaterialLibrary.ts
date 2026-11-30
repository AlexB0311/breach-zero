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
  arm?: THREE.Texture;
  rough?: THREE.Texture;
}

export class MaterialLibrary {
  private loader = new THREE.TextureLoader();
  private sets = new Map<TextureSetKey, LoadedTextureSet>();
  private cache = new Map<string, THREE.Material>();
  private camoCache = new Map<CamoId, THREE.MeshPhysicalMaterial>();
  private maxAniso = 8;

  // Procedural micro-detail normal/bump maps shared across weapons, gloves & gear
  private stippleBump!: THREE.CanvasTexture;
  private brushedBump!: THREE.CanvasTexture;
  private fabricBump!: THREE.CanvasTexture;

  public special!: {
    barricadePlank: THREE.MeshStandardMaterial;
    barricadeTape: THREE.MeshStandardMaterial;
    glass: THREE.MeshPhysicalMaterial;
    opticGlass: THREE.MeshPhysicalMaterial;
    studWood: THREE.MeshStandardMaterial;
    hatchSteel: THREE.MeshStandardMaterial;
    reinforcedSteel: THREE.MeshStandardMaterial;
    gunMetal: THREE.MeshPhysicalMaterial;
    gunBarrelSteel: THREE.MeshPhysicalMaterial;
    gunPolymer: THREE.MeshStandardMaterial;
    gunGripRubber: THREE.MeshStandardMaterial;
    gunBrass: THREE.MeshPhysicalMaterial;
    gunChrome: THREE.MeshPhysicalMaterial;
    sofaFabric: THREE.MeshStandardMaterial;
    sofaPillow: THREE.MeshStandardMaterial;
    darkFurniture: THREE.MeshStandardMaterial;
    whiteCounter: THREE.MeshStandardMaterial;
    tacticalCrate: THREE.MeshStandardMaterial;
    gloveDark: THREE.MeshStandardMaterial;
    gloveCarbon: THREE.MeshPhysicalMaterial;
    sleeveTac: THREE.MeshStandardMaterial;
    watchFace: THREE.MeshStandardMaterial;
    screenGlow: THREE.MeshStandardMaterial;
    lightCasing: THREE.MeshStandardMaterial;
    goldBullion: THREE.MeshPhysicalMaterial;
    bombBioGlow: THREE.MeshStandardMaterial;
    bombCase: THREE.MeshStandardMaterial;
    flagAlpha: THREE.MeshStandardMaterial;
    flagBravo: THREE.MeshStandardMaterial;
    tireRubber: THREE.MeshStandardMaterial;
    vehiclePaint: THREE.MeshPhysicalMaterial;
    headlightGlow: THREE.MeshStandardMaterial;
    redEmergency: THREE.MeshStandardMaterial;
    fireGlow: THREE.MeshStandardMaterial;
    charredWood: THREE.MeshStandardMaterial;
    bioTubeGlow: THREE.MeshPhysicalMaterial;
    pineFoliage: THREE.MeshStandardMaterial;
    snowPineFoliage: THREE.MeshStandardMaterial;
    alpineRock: THREE.MeshStandardMaterial;
    cityTower: THREE.MeshStandardMaterial;
    volumetricBeamBlue: THREE.MeshBasicMaterial;
    volumetricBeamWarm: THREE.MeshBasicMaterial;
    muzzleFlashMat: THREE.MeshBasicMaterial;
    muzzleFlashSupMat: THREE.MeshBasicMaterial;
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
    balaclava: THREE.MeshStandardMaterial;
    helmetShellAlpha: THREE.MeshPhysicalMaterial;
    helmetShellBravo: THREE.MeshPhysicalMaterial;
    visorGlowAlpha: THREE.MeshStandardMaterial;
    visorGlowBravo: THREE.MeshStandardMaterial;
    nvgLens: THREE.MeshPhysicalMaterial;
    skinTone: THREE.MeshStandardMaterial;
  };

  async init(maxAnisotropy: number, onProgress?: (p: number) => void): Promise<void> {
    const isTouch = typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    this.maxAniso = isTouch ? Math.min(maxAnisotropy, 2) : Math.min(maxAnisotropy, 8);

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
              tex.channel = 0;
              return tex;
            } catch {
              return undefined;
            }
          };
          // Load ARM (R=AO, G=Roughness, B=Metalness) in place of separate rough map for rich crevice AO + lower VRAM
          const [diff, nor, arm] = await Promise.all([
            loadTex(entry.diff, true),
            loadTex(entry.nor, false),
            loadTex(entry.arm ?? entry.rough, false)
          ]);
          set.diff = diff;
          set.nor = nor;
          set.arm = entry.arm ? arm : undefined;
          set.rough = arm;
        }
        this.sets.set(key, set);
        done++;
        onProgress?.(done / keys.length);
      })
    );

    this.buildProceduralMicroMaps();
    this.buildSpecialMaterials();
  }

  private buildProceduralMicroMaps(): void {
    // 1. Tactical polymer stipple bump map
    const stCanvas = document.createElement('canvas');
    stCanvas.width = 128;
    stCanvas.height = 128;
    const stx = stCanvas.getContext('2d')!;
    stx.fillStyle = '#808080';
    stx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 3) {
      for (let x = 0; x < 128; x += 3) {
        const v = 90 + (((x * 37 + y * 91) ^ (x * y)) & 95);
        stx.fillStyle = `rgb(${v},${v},${v})`;
        stx.fillRect(x, y, 2, 2);
      }
    }
    this.stippleBump = new THREE.CanvasTexture(stCanvas);
    this.stippleBump.wrapS = THREE.RepeatWrapping;
    this.stippleBump.wrapT = THREE.RepeatWrapping;
    this.stippleBump.repeat.set(5, 5);

    // 2. Machined brushed CNC gunmetal grain
    const brCanvas = document.createElement('canvas');
    brCanvas.width = 128;
    brCanvas.height = 128;
    const brx = brCanvas.getContext('2d')!;
    brx.fillStyle = '#808080';
    brx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      const v = 112 + ((y * 53 + (y % 7) * 17) % 34);
      brx.fillStyle = `rgb(${v},${v},${v})`;
      brx.fillRect(0, y, 128, 1);
    }
    this.brushedBump = new THREE.CanvasTexture(brCanvas);
    this.brushedBump.wrapS = THREE.RepeatWrapping;
    this.brushedBump.wrapT = THREE.RepeatWrapping;
    this.brushedBump.repeat.set(3, 3);

    // 3. Tactical Ripstop Cordura fabric weave
    const fbCanvas = document.createElement('canvas');
    fbCanvas.width = 128;
    fbCanvas.height = 128;
    const fbx = fbCanvas.getContext('2d')!;
    fbx.fillStyle = '#787878';
    fbx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        const alt = ((x + y) / 4) % 2 === 0;
        fbx.fillStyle = alt ? '#969696' : '#5e5e5e';
        fbx.fillRect(x, y, 3, 2);
        fbx.fillStyle = alt ? '#666666' : '#909090';
        fbx.fillRect(x, y + 2, 2, 2);
      }
    }
    this.fabricBump = new THREE.CanvasTexture(fbCanvas);
    this.fabricBump.wrapS = THREE.RepeatWrapping;
    this.fabricBump.wrapT = THREE.RepeatWrapping;
    this.fabricBump.repeat.set(6, 6);
  }

  public getCamoMaterial(camoId: CamoId = 'carbon'): THREE.MeshPhysicalMaterial {
    const existing = this.camoCache.get(camoId);
    if (existing) return existing;

    const def = CAMOS.find((c) => c.id === camoId) || CAMOS[0];
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = def.primary;
    ctx.fillRect(0, 0, 512, 512);

    if (camoId === 'carbon') {
      // High-res woven 2x2 twill carbon fiber
      for (let y = 0; y < 512; y += 12) {
        for (let x = 0; x < 512; x += 12) {
          const shift = ((y / 12) % 2) * 6;
          const gr = ctx.createLinearGradient(x + shift, y, x + shift + 6, y + 12);
          gr.addColorStop(0, '#2a303b');
          gr.addColorStop(0.5, '#171b22');
          gr.addColorStop(1, '#0e1116');
          ctx.fillStyle = gr;
          ctx.fillRect((x + shift) % 512, y, 6, 11);
        }
      }
    } else if (camoId === 'cyber') {
      const bg = ctx.createLinearGradient(0, 0, 512, 512);
      bg.addColorStop(0, '#17153b');
      bg.addColorStop(0.5, '#0b0c18');
      bg.addColorStop(1, '#261447');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = 3;
      for (let i = 0; i < 36; i++) {
        const x = (i * 61) % 480;
        const y = (i * 89) % 480;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 68, y);
        ctx.lineTo(x + 90, y + 22);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (camoId === 'gold') {
      // Damascus-etched brushed Prestige Gold
      const gr = ctx.createLinearGradient(0, 0, 512, 512);
      gr.addColorStop(0, '#a87914');
      gr.addColorStop(0.32, '#f5d46e');
      gr.addColorStop(0.55, '#c4921e');
      gr.addColorStop(0.78, '#fbe48e');
      gr.addColorStop(1, '#8c620d');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = 'rgba(255,248,215,0.22)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 48; i++) {
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 16) {
          const y = i * 11 + Math.sin(x * 0.03 + i * 0.6) * 9;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else {
      // Organic angled Multicam / tactical hexagonal splinter camo (NOT blocky squares!)
      for (let i = 0; i < 72; i++) {
        ctx.fillStyle = i % 4 === 0 ? def.accent : def.secondary;
        ctx.globalAlpha = i % 3 === 0 ? 0.55 : 0.82;
        const cx = (i * 97 + 31) % 512;
        const cy = (i * 139 + 19) % 512;
        const rad = 22 + ((i * 29) % 44);
        ctx.beginPath();
        const sides = 5 + (i % 3);
        for (let s = 0; s < sides; s++) {
          const a = (s / sides) * Math.PI * 2 + i * 0.4;
          const rr = rad * (0.65 + ((s * 17 + i) % 10) * 0.06);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAniso;

    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      normalMap: this.sets.get('metal')?.nor,
      normalScale: new THREE.Vector2(0.18, 0.18),
      bumpMap: this.brushedBump,
      bumpScale: 0.004,
      metalness: def.metalness,
      roughness: def.roughness,
      clearcoat: camoId === 'gold' || camoId === 'cyber' ? 0.65 : 0.22,
      clearcoatRoughness: camoId === 'gold' ? 0.16 : 0.32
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
      clearcoat?: number;
    }
  ): THREE.MeshStandardMaterial {
    const cacheKey = `${key}_${repeatX.toFixed(2)}_${repeatY.toFixed(2)}_${opts?.color ?? 'd'}_${opts?.roughness ?? 'd'}_${opts?.metalness ?? 'd'}_${opts?.clearcoat ?? 'd'}`;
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
      t.channel = 0;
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
    const isReflectiveFloor = key === 'marble' || key === 'terrazzo' || key === 'lab_tile' || key === 'parquet';
    const armClone = cloneWithRepeat(set?.arm ?? set?.rough);

    const baseProps: THREE.MeshStandardMaterialParameters = {
      color: opts?.color ?? (set?.diff ? 0xffffff : fallbackColors[key]),
      map: cloneWithRepeat(set?.diff),
      normalMap: cloneWithRepeat(set?.nor),
      normalScale: new THREE.Vector2(opts?.normalScale ?? 1.25, opts?.normalScale ?? 1.25),
      roughnessMap: armClone,
      aoMap: set?.arm ? armClone : undefined,
      aoMapIntensity: set?.arm ? 0.68 : 0,
      roughness: opts?.roughness ?? (set?.rough ? 0.92 : 0.78),
      metalness: opts?.metalness ?? (isMetallic ? 0.56 : 0.06)
    };

    let mat: THREE.MeshStandardMaterial;
    if (opts?.clearcoat || isReflectiveFloor) {
      mat = new THREE.MeshPhysicalMaterial({
        ...baseProps,
        clearcoat: opts?.clearcoat ?? (key === 'marble' ? 0.42 : key === 'lab_tile' ? 0.35 : 0.18),
        clearcoatRoughness: key === 'marble' ? 0.22 : 0.35
      });
    } else {
      mat = new THREE.MeshStandardMaterial(baseProps);
    }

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
    for (let i = 0; i < 75; i++) {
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

    // Radial Bullet Hole Scorch Texture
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

    // Realistic Multi-Ray Star Muzzle Flash Texture (replaces boxy low-poly cone!)
    const mfCanvas = document.createElement('canvas');
    mfCanvas.width = 128;
    mfCanvas.height = 128;
    const mfx = mfCanvas.getContext('2d')!;
    mfx.translate(64, 64);
    const core = mfx.createRadialGradient(0, 0, 2, 0, 0, 56);
    core.addColorStop(0, 'rgba(255, 255, 245, 1.0)');
    core.addColorStop(0.24, 'rgba(255, 214, 110, 0.92)');
    core.addColorStop(0.55, 'rgba(255, 128, 28, 0.42)');
    core.addColorStop(1, 'rgba(255, 80, 0, 0)');
    mfx.fillStyle = core;
    mfx.fillRect(-64, -64, 128, 128);
    // 6 hot gas spikes
    for (let i = 0; i < 6; i++) {
      mfx.save();
      mfx.rotate((i / 6) * Math.PI * 2 + 0.15);
      const rg = mfx.createLinearGradient(0, 0, 62, 0);
      rg.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
      rg.addColorStop(0.45, 'rgba(255, 180, 65, 0.65)');
      rg.addColorStop(1, 'rgba(255, 110, 15, 0)');
      mfx.fillStyle = rg;
      mfx.beginPath();
      mfx.moveTo(0, -6);
      mfx.lineTo(60, 0);
      mfx.lineTo(0, 6);
      mfx.closePath();
      mfx.fill();
      mfx.restore();
    }
    const mfTex = new THREE.CanvasTexture(mfCanvas);
    mfTex.colorSpace = THREE.SRGBColorSpace;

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
        roughness: 0.05,
        metalness: 0.08,
        transmission: 0.52,
        transparent: true,
        opacity: 0.34,
        ior: 1.5,
        reflectivity: 0.94
      }),
      opticGlass: new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x0b3a4a),
        emissiveIntensity: 0.35,
        roughness: 0.04,
        metalness: 0.15,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.42
      }),
      studWood: this.getPBR('wood', 1, 2, { color: 0xb08b62, roughness: 0.88 }),
      hatchSteel: this.getPBR('plywood', 1.5, 1.5, { color: 0x9c7b53, roughness: 0.8 }),
      reinforcedSteel: new THREE.MeshStandardMaterial({
        map: reinfTex,
        normalMap: this.sets.get('metal')?.nor,
        roughness: 0.4,
        metalness: 0.84
      }),
      gunMetal: new THREE.MeshPhysicalMaterial({
        color: 0x262c36,
        normalMap: this.sets.get('metal')?.nor,
        normalScale: new THREE.Vector2(0.18, 0.18),
        bumpMap: this.brushedBump,
        bumpScale: 0.005,
        roughness: 0.3,
        metalness: 0.88,
        clearcoat: 0.25,
        clearcoatRoughness: 0.35
      }),
      gunBarrelSteel: new THREE.MeshPhysicalMaterial({
        color: 0x1a1e25,
        bumpMap: this.brushedBump,
        bumpScale: 0.006,
        roughness: 0.24,
        metalness: 0.94,
        clearcoat: 0.35,
        clearcoatRoughness: 0.24
      }),
      gunPolymer: new THREE.MeshStandardMaterial({
        color: 0x171a20,
        bumpMap: this.stippleBump,
        bumpScale: 0.007,
        roughness: 0.72,
        metalness: 0.12
      }),
      gunGripRubber: new THREE.MeshStandardMaterial({
        color: 0x121418,
        bumpMap: this.stippleBump,
        bumpScale: 0.012,
        roughness: 0.88,
        metalness: 0.05
      }),
      gunBrass: new THREE.MeshPhysicalMaterial({
        color: 0xdfb142,
        roughness: 0.2,
        metalness: 0.95,
        clearcoat: 0.4
      }),
      gunChrome: new THREE.MeshPhysicalMaterial({
        color: 0xcbd5e1,
        roughness: 0.14,
        metalness: 0.96,
        clearcoat: 0.5
      }),
      sofaFabric: this.getPBR('carpet', 2.4, 2.4, { color: 0x3b4454, roughness: 0.92 }),
      sofaPillow: this.getPBR('carpet', 1.6, 1.6, { color: 0x7b4c3a, roughness: 0.94 }),
      darkFurniture: this.getPBR('wood', 1.2, 1.2, { color: 0x453224, roughness: 0.46, clearcoat: 0.18 }),
      whiteCounter: this.getPBR('marble', 2, 1, { color: 0x868f9c, roughness: 0.36, metalness: 0.1, clearcoat: 0.35 }),
      tacticalCrate: this.getPBR('metal', 1, 1, { color: 0x384934, roughness: 0.56, metalness: 0.38 }),
      gloveDark: new THREE.MeshStandardMaterial({
        color: 0x1a1e25,
        bumpMap: this.fabricBump,
        bumpScale: 0.008,
        roughness: 0.84,
        metalness: 0.08
      }),
      gloveCarbon: new THREE.MeshPhysicalMaterial({
        color: 0x12161c,
        bumpMap: this.stippleBump,
        bumpScale: 0.006,
        roughness: 0.34,
        metalness: 0.42,
        clearcoat: 0.6
      }),
      sleeveTac: new THREE.MeshStandardMaterial({
        color: 0x1c2838,
        bumpMap: this.fabricBump,
        bumpScale: 0.012,
        roughness: 0.86,
        metalness: 0.06
      }),
      watchFace: new THREE.MeshStandardMaterial({
        color: 0x101820,
        emissive: new THREE.Color(0xe5a93b),
        emissiveIntensity: 0.85,
        roughness: 0.15
      }),
      screenGlow: new THREE.MeshStandardMaterial({
        map: scrTex,
        emissive: new THREE.Color(0x38bdf8),
        emissiveMap: scrTex,
        emissiveIntensity: 1.4,
        roughness: 0.18
      }),
      lightCasing: new THREE.MeshStandardMaterial({ color: 0x181d26, roughness: 0.5, metalness: 0.72 }),
      goldBullion: new THREE.MeshPhysicalMaterial({
        color: 0xf2be33,
        roughness: 0.18,
        metalness: 0.96,
        clearcoat: 0.45
      }),
      bombBioGlow: new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: new THREE.Color(0x22c55e),
        emissiveIntensity: 1.9,
        roughness: 0.2
      }),
      bombCase: new THREE.MeshStandardMaterial({
        color: 0x1d2229,
        bumpMap: this.stippleBump,
        bumpScale: 0.006,
        roughness: 0.46,
        metalness: 0.74
      }),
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
      tireRubber: new THREE.MeshStandardMaterial({
        color: 0x131518,
        bumpMap: this.stippleBump,
        bumpScale: 0.01,
        roughness: 0.92,
        metalness: 0.06
      }),
      vehiclePaint: new THREE.MeshPhysicalMaterial({
        color: 0x1b2433,
        normalMap: this.sets.get('metal')?.nor,
        normalScale: new THREE.Vector2(0.16, 0.16),
        roughness: 0.34,
        metalness: 0.62,
        clearcoat: 0.55,
        clearcoatRoughness: 0.22
      }),
      headlightGlow: new THREE.MeshStandardMaterial({
        color: 0xfff8e1,
        emissive: new THREE.Color(0xffefc2),
        emissiveIntensity: 2.2
      }),
      redEmergency: new THREE.MeshStandardMaterial({
        color: 0xff3b3b,
        emissive: new THREE.Color(0xef4444),
        emissiveIntensity: 2.2
      }),
      fireGlow: new THREE.MeshStandardMaterial({
        color: 0xff9433,
        emissive: new THREE.Color(0xff6b1a),
        emissiveIntensity: 2.5,
        roughness: 0.38
      }),
      charredWood: this.getPBR('bark', 1.5, 1.5, { color: 0x261d17, roughness: 0.95 }),
      bioTubeGlow: new THREE.MeshPhysicalMaterial({
        color: 0x22d3ee,
        emissive: new THREE.Color(0x06b6d4),
        emissiveIntensity: 1.85,
        transparent: true,
        opacity: 0.72,
        roughness: 0.1,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08
      }),
      pineFoliage: new THREE.MeshStandardMaterial({
        color: 0x182b21,
        bumpMap: this.fabricBump,
        bumpScale: 0.03,
        roughness: 0.94
      }),
      snowPineFoliage: new THREE.MeshStandardMaterial({
        color: 0x2b424c,
        bumpMap: this.fabricBump,
        bumpScale: 0.03,
        roughness: 0.9
      }),
      alpineRock: this.getPBR('stone_tile', 2, 2, { color: 0x525c68, roughness: 0.92 }),
      cityTower: new THREE.MeshStandardMaterial({ color: 0x0e1422, roughness: 0.82, metalness: 0.25 }),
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
      muzzleFlashMat: new THREE.MeshBasicMaterial({
        map: mfTex,
        color: 0xffefba,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      muzzleFlashSupMat: new THREE.MeshBasicMaterial({
        map: mfTex,
        color: 0x8cc8ff,
        transparent: true,
        opacity: 0.34,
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
      alphaSuit: new THREE.MeshStandardMaterial({
        color: 0x1c314d,
        bumpMap: this.fabricBump,
        bumpScale: 0.015,
        roughness: 0.84,
        metalness: 0.06
      }),
      alphaVest: new THREE.MeshStandardMaterial({
        color: 0x131c29,
        bumpMap: this.fabricBump,
        bumpScale: 0.01,
        roughness: 0.68,
        metalness: 0.24
      }),
      bravoSuit: new THREE.MeshStandardMaterial({
        color: 0x3b2d24,
        bumpMap: this.fabricBump,
        bumpScale: 0.015,
        roughness: 0.86,
        metalness: 0.06
      }),
      bravoVest: new THREE.MeshStandardMaterial({
        color: 0x1f1916,
        bumpMap: this.fabricBump,
        bumpScale: 0.01,
        roughness: 0.68,
        metalness: 0.24
      }),
      balaclava: new THREE.MeshStandardMaterial({
        color: 0x15181e,
        bumpMap: this.fabricBump,
        bumpScale: 0.01,
        roughness: 0.9,
        metalness: 0.04
      }),
      helmetShellAlpha: new THREE.MeshPhysicalMaterial({
        color: 0x162233,
        bumpMap: this.stippleBump,
        bumpScale: 0.005,
        roughness: 0.48,
        metalness: 0.18,
        clearcoat: 0.2
      }),
      helmetShellBravo: new THREE.MeshPhysicalMaterial({
        color: 0x29231e,
        bumpMap: this.stippleBump,
        bumpScale: 0.005,
        roughness: 0.5,
        metalness: 0.16,
        clearcoat: 0.2
      }),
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
      nvgLens: new THREE.MeshPhysicalMaterial({
        color: 0x22d3ee,
        emissive: new THREE.Color(0x0ea5e9),
        emissiveIntensity: 0.7,
        roughness: 0.05,
        metalness: 0.2,
        clearcoat: 1.0
      }),
      skinTone: new THREE.MeshStandardMaterial({ color: 0xb98c72, roughness: 0.72 })
    };
  }
}
