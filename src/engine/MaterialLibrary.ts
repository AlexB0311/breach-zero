import * as THREE from 'three';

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
  | 'roof';

interface LoadedTextureSet {
  diff?: THREE.Texture;
  nor?: THREE.Texture;
  rough?: THREE.Texture;
}

export class MaterialLibrary {
  private loader = new THREE.TextureLoader();
  private sets = new Map<TextureSetKey, LoadedTextureSet>();
  private cache = new Map<string, THREE.Material>();
  private maxAniso = 8;

  public special!: {
    barricadePlank: THREE.MeshStandardMaterial;
    barricadeTape: THREE.MeshStandardMaterial;
    glass: THREE.MeshPhysicalMaterial;
    studWood: THREE.MeshStandardMaterial;
    hatchSteel: THREE.MeshStandardMaterial;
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
      // Fallback to procedural materials if manifest unavailable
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
      'roof'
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

  public getPBR(
    key: TextureSetKey,
    repeatX = 1,
    repeatY = 1,
    opts?: {
      color?: number;
      roughness?: number;
      metalness?: number;
      normalScale?: number;
      bumpFallback?: boolean;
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
      roof: 0x2c3038
    };

    const mat = new THREE.MeshStandardMaterial({
      color: opts?.color ?? (set?.diff ? 0xffffff : fallbackColors[key]),
      map: cloneWithRepeat(set?.diff),
      normalMap: cloneWithRepeat(set?.nor),
      normalScale: new THREE.Vector2(opts?.normalScale ?? 1.0, opts?.normalScale ?? 1.0),
      roughnessMap: cloneWithRepeat(set?.rough),
      roughness: opts?.roughness ?? (set?.rough ? 0.92 : 0.78),
      metalness: opts?.metalness ?? (key === 'metal' || key === 'garage_metal' ? 0.65 : 0.06)
    });

    this.cache.set(cacheKey, mat);
    return mat;
  }

  private buildSpecialMaterials(): void {
    const barricadeCanvas = document.createElement('canvas');
    barricadeCanvas.width = 512;
    barricadeCanvas.height = 128;
    const ctx = barricadeCanvas.getContext('2d')!;
    ctx.fillStyle = '#8b633a';
    ctx.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(42,24,10,0.22)' : 'rgba(215,175,120,0.12)';
      ctx.fillRect(0, Math.random() * 128, 512, 2 + Math.random() * 4);
    }
    // Iconic R6 tactical yellow hazard stripe across planks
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

    const bloodCanvas = document.createElement('canvas');
    bloodCanvas.width = 256;
    bloodCanvas.height = 256;
    const bctx = bloodCanvas.getContext('2d')!;
    bctx.clearRect(0, 0, 256, 256);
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

    this.special = {
      barricadePlank: new THREE.MeshStandardMaterial({
        map: barTex,
        normalMap: this.sets.get('wood')?.nor,
        roughness: 0.82,
        metalness: 0.05
      }),
      barricadeTape: new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.45,
        metalness: 0.1
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0xaad4eb,
        roughness: 0.08,
        metalness: 0.1,
        transmission: 0.45,
        transparent: true,
        opacity: 0.42,
        reflectivity: 0.9
      }),
      studWood: this.getPBR('wood', 1, 2, { color: 0xb08b62, roughness: 0.88 }),
      hatchSteel: this.getPBR('plywood', 1.5, 1.5, { color: 0x9c7b53, roughness: 0.8 }),
      gunMetal: new THREE.MeshStandardMaterial({
        color: 0x20242c,
        roughness: 0.3,
        metalness: 0.88
      }),
      gunPolymer: new THREE.MeshStandardMaterial({
        color: 0x13161b,
        roughness: 0.78,
        metalness: 0.12
      }),
      gunBrass: new THREE.MeshStandardMaterial({
        color: 0xd9a738,
        roughness: 0.25,
        metalness: 0.94
      }),
      sofaFabric: new THREE.MeshStandardMaterial({
        color: 0x2b313b,
        roughness: 0.92,
        metalness: 0.02
      }),
      darkFurniture: this.getPBR('wood', 1, 1, { color: 0x3b2c22, roughness: 0.55 }),
      whiteCounter: new THREE.MeshStandardMaterial({
        color: 0x626c78,
        roughness: 0.48,
        metalness: 0.14
      }),
      tacticalCrate: this.getPBR('metal', 1, 1, { color: 0x3b4837, roughness: 0.6, metalness: 0.35 }),
      gloveDark: new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.88, metalness: 0.05 }),
      sleeveTac: new THREE.MeshStandardMaterial({ color: 0x1c2838, roughness: 0.85, metalness: 0.06 }),
      screenGlow: new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: new THREE.Color(0x0284c7),
        emissiveIntensity: 1.6,
        roughness: 0.2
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
        emissiveIntensity: 1.75,
        roughness: 0.35
      }),
      lampEmissiveOff: new THREE.MeshStandardMaterial({
        color: 0x1a1e24,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.6
      }),
      alphaSuit: new THREE.MeshStandardMaterial({ color: 0x1d2d44, roughness: 0.82, metalness: 0.08 }),
      alphaVest: new THREE.MeshStandardMaterial({ color: 0x111927, roughness: 0.65, metalness: 0.25 }),
      bravoSuit: new THREE.MeshStandardMaterial({ color: 0x2d241f, roughness: 0.85, metalness: 0.08 }),
      bravoVest: new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.65, metalness: 0.25 }),
      visorGlowAlpha: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 2.2,
        roughness: 0.15
      }),
      visorGlowBravo: new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: new THREE.Color(0xf97316),
        emissiveIntensity: 2.2,
        roughness: 0.15
      }),
      skinTone: new THREE.MeshStandardMaterial({ color: 0xb98c72, roughness: 0.75 })
    };
  }
}
