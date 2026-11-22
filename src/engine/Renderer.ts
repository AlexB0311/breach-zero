import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GraphicsQuality, MapId } from '../types';

const TacticalScreenShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uChromatic: { value: 0 },
    uVignette: { value: 0.24 },
    uGrain: { value: 0.018 },
    uThermal: { value: 0 },
    uDrone: { value: 0 },
    uAdrenaline: { value: 0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChromatic;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uThermal;
    uniform float uDrone;
    uniform float uAdrenaline;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 center = vUv - 0.5;
      float dist = length(center);

      float ca = (0.00035 + (uChromatic + uAdrenaline * 0.35) * 0.01) * dist;
      vec3 col;
      col.r = min(texture2D(tDiffuse, vUv + center * ca).r, 1.85);
      col.g = min(texture2D(tDiffuse, vUv).g, 1.85);
      col.b = min(texture2D(tDiffuse, vUv - center * ca).b, 1.85);

      // Photoreal split-tone color grading (crisp slate shadows + warm natural highlights)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.93, 0.97, 1.05);
      vec3 hiTint = vec3(1.04, 1.01, 0.96);
      col *= mix(shadowTint, hiTint, smoothstep(0.14, 0.76, luma));

      // Gentle filmic micro-contrast S-curve
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);

      if (uAdrenaline > 0.01) {
        col = mix(col, col * vec3(1.08, 1.04, 1.18), uAdrenaline * 0.45);
      }

      if (uThermal > 0.01) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 cold = vec3(0.03, 0.10, 0.21);
        vec3 warm = vec3(0.96, 0.82, 0.18);
        vec3 hot  = vec3(1.0, 0.98, 0.86);
        vec3 flir = mix(cold, warm, smoothstep(0.14, 0.58, lum));
        flir = mix(flir, hot, smoothstep(0.58, 0.92, lum));
        col = mix(col, flir, uThermal);
      }

      if (uDrone > 0.01) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 nvg = vec3(lum * 0.22, pow(lum, 0.8) * 1.18, lum * 0.42);
        col = mix(col, nvg, uDrone);
      }

      float n = (rand(vUv + fract(uTime)) - 0.5) * uGrain;
      col += n;

      float vig = smoothstep(0.95, 0.26, dist * (1.0 + uVignette));
      col *= mix(1.0, vig, 0.45);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

interface LoadedHdri {
  bg: THREE.DataTexture;
  env: THREE.Texture;
}

export class GameRenderer {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public composer: EffectComposer | null = null;
  public renderPass: RenderPass | null = null;
  public bloomPass: UnrealBloomPass | null = null;
  public tacticalPass: ShaderPass | null = null;
  public quality: GraphicsQuality = 2;
  public moonLight!: THREE.DirectionalLight;
  public hemiLight!: THREE.HemisphereLight;
  public rimLight!: THREE.DirectionalLight;
  public gpuName = 'WebGL2 GPU';

  // Dedicated isolated 3D Armory Showcase Scene (ZERO main-scene shader recompiles, instant 0ms switch!)
  public armoryScene: THREE.Scene;
  public armoryGroup: THREE.Group;
  public armoryWeaponAnchor: THREE.Group;
  private armoryActive = false;

  private container: HTMLElement;
  private pmremGenerator: THREE.PMREMGenerator;
  private hdris = new Map<string, LoadedHdri>();
  private alpineSkyTex: THREE.CanvasTexture | null = null;

  constructor(container: HTMLElement, fov = 84, quality: GraphicsQuality = 2) {
    this.container = container;
    this.quality = quality;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09101d);
    this.scene.fog = new THREE.FogExp2(0x0a111e, 0.011);

    this.camera = new THREE.PerspectiveCamera(
      fov,
      window.innerWidth / window.innerHeight,
      0.04,
      220
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(this.getTargetPixelRatio(quality));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = quality > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (typeof raw === 'string') {
          this.gpuName = raw
            .replace(/ANGLE \(|, Direct3D11.*\)|vs_.*$/g, '')
            .replace(/^(NVIDIA|AMD|Intel),\s*/i, '')
            .trim()
            .slice(0, 34);
        }
      }
    } catch {
      // ignore
    }

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.setupLighting();

    // Build isolated AAA Dark Studio Showcase Scene for live 3D rotating Gunsmith preview!
    this.armoryScene = new THREE.Scene();
    this.armoryScene.background = new THREE.Color(0x0b0e14);

    this.armoryGroup = new THREE.Group();
    this.armoryScene.add(this.armoryGroup);

    const studioWall = new THREE.Mesh(
      new THREE.CylinderGeometry(5.5, 5.5, 5.0, 36, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0f141d, roughness: 0.86, metalness: 0.18, side: THREE.BackSide })
    );
    studioWall.position.y = 0.8;
    this.armoryGroup.add(studioWall);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.2, 0.18, 48),
      new THREE.MeshStandardMaterial({ color: 0x0c1018, roughness: 0.88, metalness: 0.14 })
    );
    floor.position.y = -0.62;
    this.armoryGroup.add(floor);

    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.78, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: 0x121822, roughness: 0.56, metalness: 0.38 })
    );
    pedBase.position.y = -0.49;
    this.armoryGroup.add(pedBase);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.685, 0.702, 64),
      new THREE.MeshBasicMaterial({ color: 0xe5a93b, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.445;
    this.armoryGroup.add(ring);

    // Clean studio softbox lighting (neutral white key + subtle cool rim + soft warm accent — zero muddy red!)
    this.armoryScene.add(new THREE.HemisphereLight(0xcbd9ec, 0x181d27, 0.95));
    const keyL = new THREE.PointLight(0xf8fbff, 28, 14);
    keyL.position.set(1.6, 1.5, 2.3);
    this.armoryScene.add(keyL);
    const rimL = new THREE.PointLight(0xd9e8ff, 18, 14);
    rimL.position.set(-2.1, 1.1, -1.6);
    this.armoryScene.add(rimL);
    const accentFill = new THREE.PointLight(0xf3d49b, 10, 12);
    accentFill.position.set(1.8, 0.3, -1.5);
    this.armoryScene.add(accentFill);

    this.armoryWeaponAnchor = new THREE.Group();
    this.armoryGroup.add(this.armoryWeaponAnchor);

    this.rebuildPostProcessing();
    window.addEventListener('resize', this.onResize);
  }

  private getTargetPixelRatio(q: GraphicsQuality): number {
    if (q === 0) return Math.min(window.devicePixelRatio, 0.9);
    if (q === 1) return Math.min(window.devicePixelRatio, 1.0);
    return Math.min(window.devicePixelRatio, 1.25);
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0x6384b5, 0x161412, 0.52);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0xb8d4f8, 1.25);
    this.moonLight.position.set(28, 46, 24);
    this.moonLight.castShadow = this.quality > 0;
    const mapSize = this.quality === 2 ? 2048 : 1024;
    this.moonLight.shadow.mapSize.set(mapSize, mapSize);
    this.moonLight.shadow.camera.near = 6;
    this.moonLight.shadow.camera.far = 125;
    const d = 40;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0005;
    this.moonLight.shadow.normalBias = 0.03;
    this.scene.add(this.moonLight);

    this.rimLight = new THREE.DirectionalLight(0xe6985e, 0.38);
    this.rimLight.position.set(-34, 16, -26);
    this.scene.add(this.rimLight);
  }

  public async loadEnvironmentHDRIs(): Promise<void> {
    const loader = new HDRLoader();
    const list = [
      { key: 'dusk', url: './assets/env/dusk_sky.hdr' },
      { key: 'winter', url: './assets/env/winter_sky.hdr' },
      { key: 'overcast', url: './assets/env/overcast_sky.hdr' }
    ];
    await Promise.all(
      list.map(async (item) => {
        try {
          const hdr = await loader.loadAsync(item.url);
          hdr.mapping = THREE.EquirectangularReflectionMapping;
          const envRT = this.pmremGenerator.fromEquirectangular(hdr);
          this.hdris.set(item.key, { bg: hdr, env: envRT.texture });
        } catch {
          // ignore
        }
      })
    );
    this.applyMapAtmosphere('villa_kilo');
  }

  public applyMapAtmosphere(mapId: MapId): void {
    const setHdri = (key: string, envInt: number, bgInt: number) => {
      const h = this.hdris.get(key) || this.hdris.get('dusk');
      if (h) {
        this.scene.environment = h.env;
        this.scene.environmentIntensity = envInt;
        this.scene.background = h.bg;
        this.scene.backgroundBlurriness = 0.035;
        this.scene.backgroundIntensity = bgInt;
        this.armoryScene.environment = h.env;
        this.armoryScene.environmentIntensity = 0.95;
      }
    };

    if (mapId === 'villa_kilo') {
      setHdri('dusk', 0.36, 0.54);
      this.scene.fog = new THREE.FogExp2(0x0b1322, 0.0105);
      this.hemiLight.color.setHex(0x5b7aa8);
      this.moonLight.color.setHex(0xb4d0f8);
      this.moonLight.intensity = 1.22;
      this.rimLight.color.setHex(0xe89658);
      this.renderer.toneMappingExposure = 0.98;
    } else if (mapId === 'citadel_bank') {
      setHdri('dusk', 0.4, 0.58);
      this.scene.fog = new THREE.FogExp2(0x090f1a, 0.008);
      this.hemiLight.color.setHex(0x6d8bb8);
      this.moonLight.color.setHex(0xd6e6ff);
      this.moonLight.intensity = 1.32;
      this.rimLight.color.setHex(0xffc988);
      this.renderer.toneMappingExposure = 1.0;
    } else if (mapId === 'alpine_chalet') {
      // Crisp procedural winter twilight sky backdrop (zero blurry HDRI window artifacts!) + HDRI reflections
      setHdri('overcast', 0.48, 0.56);
      this.scene.background = this.getAlpineTwilightSky();
      this.scene.backgroundBlurriness = 0;
      this.scene.backgroundIntensity = 1.0;
      this.scene.fog = new THREE.FogExp2(0x162233, 0.0085);
      this.hemiLight.color.setHex(0x8bb6df);
      this.moonLight.color.setHex(0xdcebff);
      this.moonLight.intensity = 1.4;
      this.rimLight.color.setHex(0xf4b678);
      this.renderer.toneMappingExposure = 0.98;
    } else if (mapId === 'metro_labs') {
      setHdri('overcast', 0.34, 0.45);
      this.scene.fog = new THREE.FogExp2(0x091217, 0.011);
      this.hemiLight.color.setHex(0x5a808d);
      this.moonLight.color.setHex(0xbce2ee);
      this.moonLight.intensity = 1.1;
      this.rimLight.color.setHex(0x38bdf8);
      this.renderer.toneMappingExposure = 1.02;
    } else {
      // Port Kraken
      setHdri('overcast', 0.42, 0.56);
      this.scene.fog = new THREE.FogExp2(0x0b171d, 0.011);
      this.hemiLight.color.setHex(0x568899);
      this.moonLight.color.setHex(0xaddceb);
      this.moonLight.intensity = 1.24;
      this.rimLight.color.setHex(0xff9c48);
      this.renderer.toneMappingExposure = 1.0;
    }
  }

  private getAlpineTwilightSky(): THREE.CanvasTexture {
    if (this.alpineSkyTex) return this.alpineSkyTex;
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0.0, '#09111d');
    g.addColorStop(0.28, '#132238');
    g.addColorStop(0.46, '#233954');
    g.addColorStop(0.52, '#354d69');
    g.addColorStop(0.62, '#1a2738');
    g.addColorStop(1.0, '#0d1420');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle soft atmospheric cloud veil near the horizon
    for (let i = 0; i < 18; i++) {
      const cx = (i * 97 + 60) % c.width;
      const cy = 170 + (i % 5) * 22;
      const rx = 140 + (i % 3) * 65;
      const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, rx);
      rg.addColorStop(0, 'rgba(170, 200, 232, 0.08)');
      rg.addColorStop(1, 'rgba(170, 200, 232, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - rx, cy - 55, rx * 2, 110);
    }

    // Subtle crisp zenith stars
    ctx.fillStyle = 'rgba(220, 236, 255, 0.45)';
    for (let i = 0; i < 85; i++) {
      const sx = ((i * 233 + 17) * 19) % c.width;
      const sy = ((i * 89 + 11) * 7) % 165;
      const r = i % 7 === 0 ? 1.4 : 0.8;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    this.alpineSkyTex = tex;
    return tex;
  }

  public setArmoryStudioMode(active: boolean, _mapId?: MapId): void {
    this.armoryActive = active;
    if (this.renderPass) {
      this.renderPass.scene = active ? this.armoryScene : this.scene;
    }
  }

  public rebuildPostProcessing(): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.renderPass = null;
      this.bloomPass = null;
      this.tacticalPass = null;
    }
    if (this.quality === 0) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType });
    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(this.getTargetPixelRatio(this.quality));
    composer.setSize(width, height);

    const rPass = new RenderPass(this.armoryActive ? this.armoryScene : this.scene, this.camera);
    composer.addPass(rPass);
    this.renderPass = rPass;

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
      this.quality === 2 ? 0.19 : 0.13,
      0.34,
      1.2
    );
    composer.addPass(bloom);
    this.bloomPass = bloom;

    const tactical = new ShaderPass(TacticalScreenShader);
    composer.addPass(tactical);
    this.tacticalPass = tactical;

    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  public setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.renderer.setPixelRatio(this.getTargetPixelRatio(q));
    this.renderer.shadowMap.enabled = q > 0;
    this.moonLight.castShadow = q > 0;
    const sz = q === 2 ? 2048 : 1024;
    if (this.moonLight.shadow.mapSize.x !== sz) {
      this.moonLight.shadow.mapSize.set(sz, sz);
      this.moonLight.shadow.map?.dispose();
      this.moonLight.shadow.map = null;
    }
    this.rebuildPostProcessing();
  }

  public setPostEffects(opts: {
    time: number;
    chromatic: number;
    thermal: number;
    drone: number;
    adrenaline?: number;
  }): void {
    if (!this.tacticalPass) return;
    this.tacticalPass.uniforms.uTime.value = opts.time;
    this.tacticalPass.uniforms.uChromatic.value = opts.chromatic;
    this.tacticalPass.uniforms.uThermal.value = opts.thermal;
    this.tacticalPass.uniforms.uDrone.value = opts.drone;
    this.tacticalPass.uniforms.uAdrenaline.value = opts.adrenaline ?? 0;
  }

  public render(): void {
    const targetScene = this.armoryActive ? this.armoryScene : this.scene;
    if (this.composer && this.quality > 0) {
      if (this.renderPass) this.renderPass.scene = targetScene;
      this.composer.render();
    } else {
      this.renderer.render(targetScene, this.camera);
    }
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
  };
}
