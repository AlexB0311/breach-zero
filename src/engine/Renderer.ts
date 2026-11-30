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
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSharpness: { value: 0.28 },
    uTime: { value: 0 },
    uChromatic: { value: 0 },
    uVignette: { value: 0.22 },
    uGrain: { value: 0.014 },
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
    uniform vec2 uResolution;
    uniform float uSharpness;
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
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));

      float ca = (0.0003 + (uChromatic + uAdrenaline * 0.32) * 0.009) * dist;
      vec3 col;
      col.r = min(texture2D(tDiffuse, vUv + center * ca).r, 2.0);
      col.g = min(texture2D(tDiffuse, vUv).g, 2.0);
      col.b = min(texture2D(tDiffuse, vUv - center * ca).b, 2.0);

      // Contrast-Adaptive Sharpening (CAS-style unsharp mask) for crisp PBR & sculpted weapon edges!
      if (uSharpness > 0.01) {
        vec3 n1 = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb;
        vec3 n2 = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;
        vec3 n3 = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb;
        vec3 n4 = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
        vec3 blur = (n1 + n2 + n3 + n4) * 0.25;
        vec3 highPass = col - blur;
        // Soft clamp high-pass to prevent ringing halos
        highPass = clamp(highPass, vec3(-0.18), vec3(0.18));
        col = max(vec3(0.0), col + highPass * uSharpness);
      }

      // Photoreal split-tone color grading (deep atmospheric cool shadows + crisp warm natural highlights)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.93, 0.97, 1.06);
      vec3 hiTint = vec3(1.05, 1.01, 0.96);
      col *= mix(shadowTint, hiTint, smoothstep(0.12, 0.78, luma));

      // Subtle filmic S-curve micro-contrast & natural saturation lift
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.13);
      float satLuma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(satLuma), col, 1.06);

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

      float vig = smoothstep(0.96, 0.26, dist * (1.0 + uVignette));
      col *= mix(1.0, vig, 0.42);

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
  public isMobile: boolean;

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
    this.isMobile =
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      Math.min(window.innerWidth, window.innerHeight) < 620;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09101d);
    this.scene.fog = new THREE.FogExp2(0x0a111e, 0.011);

    this.camera = new THREE.PerspectiveCamera(
      fov,
      window.innerWidth / window.innerHeight,
      0.05,
      160
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      stencil: false
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(this.getTargetPixelRatio(quality));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    const shadowsEnabled = this.isMobile ? quality === 2 : quality > 0;
    this.renderer.shadowMap.enabled = shadowsEnabled;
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
    this.armoryScene = new THREE.Scene();
    this.armoryGroup = new THREE.Group();
    this.armoryWeaponAnchor = new THREE.Group();
    this.buildArmoryStudio();

    this.rebuildPostProcessing();
    window.addEventListener('resize', this.onResize);
  }

  private buildArmoryStudio(): void {
    this.armoryScene.background = new THREE.Color(0x090c12);
    this.armoryScene.fog = new THREE.FogExp2(0x090c12, 0.14);
    this.armoryScene.add(this.armoryGroup);

    const studioWall = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.6, 5.2, 40, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0e131c, roughness: 0.84, metalness: 0.2, side: THREE.BackSide })
    );
    studioWall.position.y = 0.8;
    this.armoryGroup.add(studioWall);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(5.3, 5.3, 0.18, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x0b0f17,
        roughness: 0.42,
        metalness: 0.25,
        clearcoat: 0.35,
        clearcoatRoughness: 0.35
      })
    );
    floor.position.y = -0.62;
    this.armoryGroup.add(floor);

    // Machined multi-step Gunsmith turntable pedestal
    const pedLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.86, 0.06, 56),
      new THREE.MeshPhysicalMaterial({ color: 0x111722, roughness: 0.46, metalness: 0.55, clearcoat: 0.25 })
    );
    pedLower.position.y = -0.5;
    this.armoryGroup.add(pedLower);

    const pedTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.7, 0.05, 56),
      new THREE.MeshPhysicalMaterial({ color: 0x161d2a, roughness: 0.34, metalness: 0.65, clearcoat: 0.35 })
    );
    pedTop.position.y = -0.45;
    this.armoryGroup.add(pedTop);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.675, 0.695, 72),
      new THREE.MeshBasicMaterial({ color: 0xe5a93b, transparent: true, opacity: 0.58, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.422;
    this.armoryGroup.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.428, 64),
      new THREE.MeshBasicMaterial({ color: 0x53b8e8, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = -0.422;
    this.armoryGroup.add(innerRing);

    // 3-point AAA automotive/gunsmith studio lighting (crisp top softbox + cool steel rim + champagne fill)
    this.armoryScene.add(new THREE.HemisphereLight(0xd4e2f5, 0x141922, 1.05));
    const keyL = new THREE.PointLight(0xfafcff, 34, 15);
    keyL.position.set(1.5, 1.75, 2.3);
    this.armoryScene.add(keyL);
    const rimL = new THREE.PointLight(0xbbe0ff, 22, 14);
    rimL.position.set(-2.2, 1.25, -1.7);
    this.armoryScene.add(rimL);
    const accentFill = new THREE.PointLight(0xf7d798, 12, 12);
    accentFill.position.set(1.9, 0.2, -1.6);
    this.armoryScene.add(accentFill);
    const underBounce = new THREE.PointLight(0x38bdf8, 3.2, 6);
    underBounce.position.set(0, -0.32, 0.6);
    this.armoryScene.add(underBounce);

    this.armoryGroup.add(this.armoryWeaponAnchor);
  }

  private getTargetPixelRatio(q: GraphicsQuality): number {
    if (this.isMobile) {
      if (q === 0) return Math.min(window.devicePixelRatio, 0.78);
      if (q === 1) return Math.min(window.devicePixelRatio, 0.95);
      return Math.min(window.devicePixelRatio, 1.1);
    }
    if (q === 0) return Math.min(window.devicePixelRatio, 0.85);
    if (q === 1) return Math.min(window.devicePixelRatio, 1.0);
    return Math.min(window.devicePixelRatio, 1.25);
  }

  private getShadowMapSize(q: GraphicsQuality): number {
    if (this.isMobile) return q === 2 ? 1024 : 512;
    return q === 2 ? 2048 : 1024;
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0x7ca0d0, 0x22201e, 0.72);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0xbed8fa, 1.35);
    this.moonLight.position.set(28, 46, 24);
    this.moonLight.castShadow = this.isMobile ? this.quality === 2 : this.quality > 0;
    const mapSize = this.getShadowMapSize(this.quality);
    this.moonLight.shadow.mapSize.set(mapSize, mapSize);
    this.moonLight.shadow.camera.near = 6;
    this.moonLight.shadow.camera.far = 145;
    const d = 48;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.00045;
    this.moonLight.shadow.normalBias = 0.032;
    this.scene.add(this.moonLight);

    this.rimLight = new THREE.DirectionalLight(0xea9e64, 0.48);
    this.rimLight.position.set(-34, 18, -26);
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
    this.applyMapAtmosphere('alpine_chalet');
  }

  public applyMapAtmosphere(mapId: MapId): void {
    const setHdri = (key: string, envInt: number, bgInt: number) => {
      const h = this.hdris.get(key) || this.hdris.get('dusk');
      if (h) {
        this.scene.environment = h.env;
        this.scene.environmentIntensity = envInt;
        this.scene.background = h.bg;
        this.scene.backgroundBlurriness = 0.03;
        this.scene.backgroundIntensity = bgInt;
        this.armoryScene.environment = h.env;
        this.armoryScene.environmentIntensity = 1.15;
      }
    };

    if (mapId === 'horizon_outpost') {
      setHdri('dusk', 0.56, 0.72);
      this.scene.fog = new THREE.FogExp2(0x131d2c, 0.0046);
      this.hemiLight.color.setHex(0x88b0dc);
      this.moonLight.color.setHex(0xffe0ba);
      this.moonLight.intensity = 1.52;
      this.rimLight.color.setHex(0x5da8e8);
      this.renderer.toneMappingExposure = 1.06;
    } else if (mapId === 'villa_kilo') {
      setHdri('dusk', 0.4, 0.56);
      this.scene.fog = new THREE.FogExp2(0x0b1322, 0.01);
      this.hemiLight.color.setHex(0x6382b0);
      this.moonLight.color.setHex(0xb8d4f8);
      this.moonLight.intensity = 1.26;
      this.rimLight.color.setHex(0xe89658);
      this.renderer.toneMappingExposure = 1.02;
    } else if (mapId === 'citadel_bank') {
      setHdri('dusk', 0.44, 0.58);
      this.scene.fog = new THREE.FogExp2(0x090f1a, 0.0078);
      this.hemiLight.color.setHex(0x7090bd);
      this.moonLight.color.setHex(0xd8e8ff);
      this.moonLight.intensity = 1.36;
      this.rimLight.color.setHex(0xffc988);
      this.renderer.toneMappingExposure = 1.04;
    } else if (mapId === 'alpine_chalet') {
      setHdri('overcast', 0.52, 0.58);
      this.scene.background = this.getAlpineTwilightSky();
      this.scene.backgroundBlurriness = 0;
      this.scene.backgroundIntensity = 1.0;
      this.scene.fog = new THREE.FogExp2(0x162336, 0.0072);
      this.hemiLight.color.setHex(0x8eb8e0);
      this.moonLight.color.setHex(0xe0eeff);
      this.moonLight.intensity = 1.44;
      this.rimLight.color.setHex(0xf4b678);
      this.renderer.toneMappingExposure = 1.02;
    } else if (mapId === 'metro_labs') {
      setHdri('overcast', 0.38, 0.45);
      this.scene.fog = new THREE.FogExp2(0x091217, 0.0105);
      this.hemiLight.color.setHex(0x5d8594);
      this.moonLight.color.setHex(0xc2e6f2);
      this.moonLight.intensity = 1.15;
      this.rimLight.color.setHex(0x38bdf8);
      this.renderer.toneMappingExposure = 1.05;
    } else {
      setHdri('overcast', 0.45, 0.56);
      this.scene.fog = new THREE.FogExp2(0x0b171d, 0.0105);
      this.hemiLight.color.setHex(0x5c8ea0);
      this.moonLight.color.setHex(0xb0dff0);
      this.moonLight.intensity = 1.28;
      this.rimLight.color.setHex(0xff9c48);
      this.renderer.toneMappingExposure = 1.03;
    }
  }

  private getAlpineTwilightSky(): THREE.CanvasTexture {
    if (this.alpineSkyTex) return this.alpineSkyTex;
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0.0, '#070e19');
    g.addColorStop(0.24, '#112036');
    g.addColorStop(0.42, '#213854');
    g.addColorStop(0.5, '#3b5675');
    g.addColorStop(0.56, '#4f5d72');
    g.addColorStop(0.64, '#1b283a');
    g.addColorStop(1.0, '#0c131f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle alpine sunset glow on one horizon edge
    const sunG = ctx.createRadialGradient(260, 248, 12, 260, 248, 220);
    sunG.addColorStop(0, 'rgba(244, 178, 120, 0.24)');
    sunG.addColorStop(0.5, 'rgba(180, 140, 130, 0.1)');
    sunG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(40, 60, 440, 320);

    // Soft layered twilight cloud veils
    for (let i = 0; i < 20; i++) {
      const cx = (i * 97 + 60) % c.width;
      const cy = 165 + (i % 5) * 20;
      const rx = 140 + (i % 3) * 65;
      const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, rx);
      rg.addColorStop(0, 'rgba(176, 206, 238, 0.09)');
      rg.addColorStop(1, 'rgba(176, 206, 238, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - rx, cy - 55, rx * 2, 110);
    }

    // Crisp zenith stars
    ctx.fillStyle = 'rgba(225, 240, 255, 0.5)';
    for (let i = 0; i < 95; i++) {
      const sx = ((i * 233 + 17) * 19) % c.width;
      const sy = ((i * 89 + 11) * 7) % 160;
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
    // On mobile (Q <= 1) or Low quality (Q === 0), render directly via WebGL2 with native ACES tone mapping!
    // Skipping EffectComposer + HalfFloatType + 11-pass UnrealBloomPass gives 2-3x higher FPS on phones.
    if (this.quality === 0 || (this.isMobile && this.quality < 2)) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = this.getTargetPixelRatio(this.quality);
    const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType });
    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);

    const rPass = new RenderPass(this.armoryActive ? this.armoryScene : this.scene, this.camera);
    composer.addPass(rPass);
    this.renderPass = rPass;

    // Only run expensive multi-pass Bloom on Desktop High (Q === 2)
    if (this.quality === 2 && !this.isMobile) {
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
        0.18,
        0.34,
        1.22
      );
      composer.addPass(bloom);
      this.bloomPass = bloom;
    }

    const tactical = new ShaderPass(TacticalScreenShader);
    tactical.uniforms.uResolution.value.set(width * dpr, height * dpr);
    tactical.uniforms.uSharpness.value = this.quality === 2 && !this.isMobile ? 0.28 : 0.14;
    composer.addPass(tactical);
    this.tacticalPass = tactical;

    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  public precompileShaders(): void {
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      // ignore on headless / context-lost
    }
  }

  public setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.renderer.setPixelRatio(this.getTargetPixelRatio(q));
    const shadowsEnabled = this.isMobile ? q === 2 : q > 0;
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.moonLight.castShadow = shadowsEnabled;
    const sz = this.getShadowMapSize(q);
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
    if (this.composer) {
      const dpr = this.getTargetPixelRatio(this.quality);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      if (this.tacticalPass) {
        this.tacticalPass.uniforms.uResolution.value.set(w * dpr, h * dpr);
      }
    }
  };
}
