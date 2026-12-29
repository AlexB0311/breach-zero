import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * Custom GTAOPass that excludes Sprites (smoke, dust, sparks) and transparent / depthWrite=false
 * meshes (muzzle flash quads, tracers, bullet holes, puddles, glass, volumetric cones) from the
 * G-buffer AO pass so firing and VFX never produce black square shadows.
 */
class SafeGTAOPass extends GTAOPass {
  public _overrideVisibility(): void {
    const cache = (this as unknown as { _visibilityCache: THREE.Object3D[] })._visibilityCache;
    this.scene.traverse((object) => {
      if (!object.visible) return;
      const anyObj = object as THREE.Object3D & {
        isPoints?: boolean;
        isLine?: boolean;
        isLine2?: boolean;
        isSprite?: boolean;
        isMesh?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      if (anyObj.isPoints || anyObj.isLine || anyObj.isLine2 || anyObj.isSprite || anyObj.userData?.noAO) {
        object.visible = false;
        cache.push(object);
        return;
      }
      if (anyObj.isMesh && anyObj.material) {
        const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
        if (mats.some((m) => m && (m.transparent || m.depthWrite === false || m.visible === false))) {
          object.visible = false;
          cache.push(object);
        }
      }
    });
  }
}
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
    uGrain: { value: 0.012 },
    uThermal: { value: 0 },
    uDrone: { value: 0 },
    uAdrenaline: { value: 0 },
    uShadowTint: { value: new THREE.Vector3(0.90, 0.96, 1.08) },
    uHighlightTint: { value: new THREE.Vector3(1.08, 1.01, 0.93) },
    uContrast: { value: 0.16 },
    uSaturation: { value: 1.07 }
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
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 center = vUv - 0.5;
      float dist = length(center);
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));

      float ca = (0.00025 + (uChromatic + uAdrenaline * 0.30) * 0.0085) * dist;
      vec3 col;
      col.r = min(texture2D(tDiffuse, vUv + center * ca).r, 2.0);
      col.g = min(texture2D(tDiffuse, vUv).g, 2.0);
      col.b = min(texture2D(tDiffuse, vUv - center * ca).b, 2.0);

      // Contrast-Adaptive Sharpening (CAS-style unsharp mask) for crisp PBR & weapon silhouettes
      if (uSharpness > 0.01) {
        vec3 n1 = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb;
        vec3 n2 = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;
        vec3 n3 = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb;
        vec3 n4 = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
        vec3 blur = (n1 + n2 + n3 + n4) * 0.25;
        vec3 highPass = clamp(col - blur, vec3(-0.18), vec3(0.18));
        col = max(vec3(0.0), col + highPass * uSharpness);
      }

      // Per-map cinematic split-tone color grading
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col *= mix(uShadowTint, uHighlightTint, smoothstep(0.12, 0.78, luma));

      // Filmic S-curve micro-contrast & natural saturation lift
      vec3 scurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, scurve, clamp(uContrast, 0.0, 0.45));
      float satLuma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(satLuma), col, uSaturation);

      if (uAdrenaline > 0.01) {
        col = mix(col, col * vec3(1.08, 1.04, 1.16), uAdrenaline * 0.42);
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

      float vig = smoothstep(0.98, 0.28, dist * (1.0 + uVignette));
      col *= mix(1.0, vig, 0.40);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

interface MapGradingPreset {
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  contrast: number;
  saturation: number;
  vignette: number;
}

const MAP_GRADING: Record<string, MapGradingPreset> = {
  horizon_outpost: {
    shadowTint: [0.88, 0.95, 1.09],
    highlightTint: [1.10, 1.02, 0.91],
    contrast: 0.17,
    saturation: 1.09,
    vignette: 0.22
  },
  alpine_chalet: {
    shadowTint: [0.86, 0.95, 1.13],
    highlightTint: [1.09, 1.01, 0.91],
    contrast: 0.19,
    saturation: 1.06,
    vignette: 0.25
  },
  metro_labs: {
    shadowTint: [0.85, 1.02, 1.09],
    highlightTint: [1.08, 1.00, 0.91],
    contrast: 0.18,
    saturation: 1.07,
    vignette: 0.26
  },
  port_kraken: {
    shadowTint: [0.86, 0.97, 1.08],
    highlightTint: [1.11, 0.99, 0.89],
    contrast: 0.18,
    saturation: 1.08,
    vignette: 0.24
  }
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
  public gtaoPass: GTAOPass | null = null;
  public bloomPass: UnrealBloomPass | null = null;
  public tacticalPass: ShaderPass | null = null;
  public quality: GraphicsQuality = 2;
  public ambientOcclusion = true;
  public reducedMotion = false;
  public moonLight!: THREE.DirectionalLight;
  public hemiLight!: THREE.HemisphereLight;
  public rimLight!: THREE.DirectionalLight;
  public gpuName = 'WebGL2 GPU';
  public isMobile: boolean;

  // Dedicated isolated 3D Armory Showcase Scene (instant 0ms switch, zero shader recompiles!)
  public armoryScene: THREE.Scene;
  public armoryGroup: THREE.Group;
  public armoryWeaponAnchor: THREE.Group;
  private armoryActive = false;

  private container: HTMLElement;
  private pmremGenerator: THREE.PMREMGenerator;
  private hdris = new Map<string, LoadedHdri>();
  private alpineSkyTex: THREE.CanvasTexture | null = null;
  private currentMapId: MapId = 'horizon_outpost';
  private sunOffset = new THREE.Vector3(24, 42, 20);
  private shadowTarget = new THREE.Object3D();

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
      180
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
    this.renderer.toneMappingExposure = 1.05;
    const shadowsEnabled = this.isMobile ? quality === 2 : quality > 0;
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;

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

  private createArmoryFloorTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const cx = 256;
    const cy = 256;

    const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, 256);
    bg.addColorStop(0, '#17202e');
    bg.addColorStop(0.55, '#0e141e');
    bg.addColorStop(1, '#070a10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle tactical radar reticle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1.5;
    for (const r of [64, 118, 174, 224]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(229, 169, 59, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r1 = i % 3 === 0 ? 156 : 166;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * 174, cy + Math.sin(a) * 174);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 1;
    for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28);
      ctx.lineTo(cx + Math.cos(a) * 238, cy + Math.sin(a) * 238);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildArmoryStudio(): void {
    this.armoryScene.background = new THREE.Color(0x070a10);
    this.armoryScene.fog = new THREE.FogExp2(0x070a10, 0.13);
    this.armoryScene.add(this.armoryGroup);

    const studioWall = new THREE.Mesh(
      new THREE.CylinderGeometry(5.8, 5.8, 5.4, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0c1119, roughness: 0.86, metalness: 0.22, side: THREE.BackSide })
    );
    studioWall.position.y = 0.85;
    this.armoryGroup.add(studioWall);

    // Overhead studio softbox disc & ring for crisp specular gunmetal highlights
    const softbox = new THREE.Mesh(
      new THREE.CircleGeometry(1.65, 48),
      new THREE.MeshBasicMaterial({ color: 0xeef5ff, transparent: true, opacity: 0.9 })
    );
    softbox.rotation.x = Math.PI / 2;
    softbox.position.set(0, 2.55, 0.35);
    this.armoryGroup.add(softbox);

    const softboxRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 1.84, 56),
      new THREE.MeshBasicMaterial({ color: 0xe5a93b, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    softboxRing.rotation.x = Math.PI / 2;
    softboxRing.position.set(0, 2.53, 0.35);
    this.armoryGroup.add(softboxRing);

    const floorTex = this.createArmoryFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(5.4, 5.4, 0.18, 56),
      new THREE.MeshPhysicalMaterial({
        map: floorTex,
        color: 0xffffff,
        roughness: 0.34,
        metalness: 0.32,
        clearcoat: 0.45,
        clearcoatRoughness: 0.28
      })
    );
    floor.position.y = -0.62;
    this.armoryGroup.add(floor);

    // Machined multi-step Gunsmith turntable pedestal
    const pedLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.88, 0.06, 56),
      new THREE.MeshPhysicalMaterial({ color: 0x101622, roughness: 0.40, metalness: 0.62, clearcoat: 0.30 })
    );
    pedLower.position.y = -0.5;
    this.armoryGroup.add(pedLower);

    const pedTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.71, 0.05, 56),
      new THREE.MeshPhysicalMaterial({ color: 0x161f2e, roughness: 0.28, metalness: 0.72, clearcoat: 0.42 })
    );
    pedTop.position.y = -0.45;
    this.armoryGroup.add(pedTop);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.675, 0.698, 72),
      new THREE.MeshBasicMaterial({ color: 0xf5b942, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.422;
    this.armoryGroup.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.432, 64),
      new THREE.MeshBasicMaterial({ color: 0x53b8e8, transparent: true, opacity: 0.34, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = -0.422;
    this.armoryGroup.add(innerRing);

    // 3-point AAA gunsmith studio lighting (crisp top softbox + cool steel rim + champagne fill)
    this.armoryScene.add(new THREE.HemisphereLight(0xd8e8ff, 0x121822, 1.15));
    const keyL = new THREE.PointLight(0xffffff, 38, 16);
    keyL.position.set(1.55, 1.85, 2.35);
    this.armoryScene.add(keyL);
    const rimL = new THREE.PointLight(0xaad8ff, 26, 15);
    rimL.position.set(-2.25, 1.35, -1.75);
    this.armoryScene.add(rimL);
    const accentFill = new THREE.PointLight(0xf9d58c, 15, 12);
    accentFill.position.set(1.95, 0.25, -1.55);
    this.armoryScene.add(accentFill);
    const underBounce = new THREE.PointLight(0x38bdf8, 4.2, 6.5);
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

    this.scene.add(this.shadowTarget);

    this.moonLight = new THREE.DirectionalLight(0xbed8fa, 1.35);
    this.moonLight.position.copy(this.sunOffset);
    this.moonLight.target = this.shadowTarget;
    this.moonLight.castShadow = this.isMobile ? this.quality === 2 : this.quality > 0;
    const mapSize = this.getShadowMapSize(this.quality);
    this.moonLight.shadow.mapSize.set(mapSize, mapSize);
    this.moonLight.shadow.camera.near = 6;
    this.moonLight.shadow.camera.far = 120;
    // Tightened frustum (d=24 => 48m x 48m) for 4x sharper shadows following the player!
    const d = 24;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.00038;
    this.moonLight.shadow.normalBias = 0.028;
    this.scene.add(this.moonLight);

    this.rimLight = new THREE.DirectionalLight(0xea9e64, 0.52);
    this.rimLight.position.set(-34, 18, -26);
    this.scene.add(this.rimLight);
  }

  /**
   * Moves the directional shadow frustum to follow the camera/player focus,
   * snapping to shadow-texel grid so shadow edges never shimmer.
   */
  public updateShadowFocus(focusPos: THREE.Vector3): void {
    if (!this.moonLight?.castShadow) return;
    const frustumWorldWidth = 48; // 2 * d
    const texelWorld = frustumWorldWidth / this.getShadowMapSize(this.quality);
    const sx = Math.round(focusPos.x / texelWorld) * texelWorld;
    const sz = Math.round(focusPos.z / texelWorld) * texelWorld;
    this.shadowTarget.position.set(sx, 0, sz);
    this.moonLight.position.set(sx + this.sunOffset.x, this.sunOffset.y, sz + this.sunOffset.z);
    this.shadowTarget.updateMatrixWorld();
  }

  public setComfortOptions(opts: { ambientOcclusion?: boolean; reducedMotion?: boolean }): void {
    let needRebuild = false;
    if (opts.ambientOcclusion !== undefined && opts.ambientOcclusion !== this.ambientOcclusion) {
      this.ambientOcclusion = opts.ambientOcclusion;
      needRebuild = true;
    }
    if (opts.reducedMotion !== undefined) {
      this.reducedMotion = opts.reducedMotion;
    }
    if (needRebuild) {
      this.rebuildPostProcessing();
    }
  }

  public getRenderStats(): { calls: number; triangles: number; geometries: number; textures: number } {
    const info = this.renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures
    };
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
    this.applyMapAtmosphere(this.currentMapId);
  }

  private applyGradingUniforms(): void {
    if (!this.tacticalPass) return;
    const preset = MAP_GRADING[this.currentMapId] || MAP_GRADING.horizon_outpost;
    this.tacticalPass.uniforms.uShadowTint.value.set(...preset.shadowTint);
    this.tacticalPass.uniforms.uHighlightTint.value.set(...preset.highlightTint);
    this.tacticalPass.uniforms.uContrast.value = preset.contrast;
    this.tacticalPass.uniforms.uSaturation.value = preset.saturation;
    this.tacticalPass.uniforms.uVignette.value = preset.vignette;
  }

  public applyMapAtmosphere(mapId: MapId): void {
    this.currentMapId = mapId;
    const setHdri = (key: string, envInt: number, bgInt: number) => {
      const h = this.hdris.get(key) || this.hdris.get('dusk');
      if (h) {
        this.scene.environment = h.env;
        this.scene.environmentIntensity = envInt;
        this.scene.background = h.bg;
        this.scene.backgroundBlurriness = 0.03;
        this.scene.backgroundIntensity = bgInt;
        this.armoryScene.environment = h.env;
        this.armoryScene.environmentIntensity = 1.18;
      }
    };

    if (mapId === 'horizon_outpost') {
      setHdri('dusk', 0.60, 0.76);
      this.scene.fog = new THREE.FogExp2(0x142030, 0.0044);
      this.hemiLight.color.setHex(0x8cb4e0);
      this.hemiLight.groundColor.setHex(0x2b241d);
      this.moonLight.color.setHex(0xffdfba);
      this.moonLight.intensity = 1.58;
      this.rimLight.color.setHex(0x5da8e8);
      this.sunOffset.set(28, 38, 22);
      this.renderer.toneMappingExposure = 1.07;
    } else if (mapId === 'alpine_chalet') {
      setHdri('overcast', 0.54, 0.60);
      this.scene.background = this.getAlpineTwilightSky();
      this.scene.backgroundBlurriness = 0;
      this.scene.backgroundIntensity = 1.0;
      this.scene.fog = new THREE.FogExp2(0x152236, 0.0068);
      this.hemiLight.color.setHex(0x94bee6);
      this.hemiLight.groundColor.setHex(0x242830);
      this.moonLight.color.setHex(0xe2f0ff);
      this.moonLight.intensity = 1.48;
      this.rimLight.color.setHex(0xf4b678);
      this.sunOffset.set(22, 42, 20);
      this.renderer.toneMappingExposure = 1.04;
    } else if (mapId === 'metro_labs') {
      setHdri('overcast', 0.42, 0.46);
      this.scene.fog = new THREE.FogExp2(0x081319, 0.0098);
      this.hemiLight.color.setHex(0x6390a1);
      this.hemiLight.groundColor.setHex(0x141b20);
      this.moonLight.color.setHex(0xc4ebfa);
      this.moonLight.intensity = 1.24;
      this.rimLight.color.setHex(0x38bdf8);
      this.sunOffset.set(16, 46, 18);
      this.renderer.toneMappingExposure = 1.06;
    } else {
      setHdri('overcast', 0.48, 0.58);
      this.scene.fog = new THREE.FogExp2(0x0b181f, 0.0094);
      this.hemiLight.color.setHex(0x6095a8);
      this.hemiLight.groundColor.setHex(0x1f1d1b);
      this.moonLight.color.setHex(0xb4e2f2);
      this.moonLight.intensity = 1.36;
      this.rimLight.color.setHex(0xff9c48);
      this.sunOffset.set(-24, 38, 22);
      this.renderer.toneMappingExposure = 1.05;
    }

    this.applyGradingUniforms();
  }

  private getAlpineTwilightSky(): THREE.CanvasTexture {
    if (this.alpineSkyTex) return this.alpineSkyTex;
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0.0, '#060c18');
    g.addColorStop(0.24, '#102038');
    g.addColorStop(0.42, '#223b59');
    g.addColorStop(0.5, '#415d7c');
    g.addColorStop(0.56, '#56647a');
    g.addColorStop(0.64, '#1b283a');
    g.addColorStop(1.0, '#0c131f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);

    const sunG = ctx.createRadialGradient(260, 248, 12, 260, 248, 230);
    sunG.addColorStop(0, 'rgba(248, 182, 118, 0.30)');
    sunG.addColorStop(0.5, 'rgba(186, 144, 130, 0.12)');
    sunG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(30, 50, 460, 340);

    for (let i = 0; i < 20; i++) {
      const cx = (i * 97 + 60) % c.width;
      const cy = 165 + (i % 5) * 20;
      const rx = 140 + (i % 3) * 65;
      const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, rx);
      rg.addColorStop(0, 'rgba(176, 206, 238, 0.10)');
      rg.addColorStop(1, 'rgba(176, 206, 238, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - rx, cy - 55, rx * 2, 110);
    }

    ctx.fillStyle = 'rgba(225, 240, 255, 0.56)';
    for (let i = 0; i < 110; i++) {
      const sx = ((i * 233 + 17) * 19) % c.width;
      const sy = ((i * 89 + 11) * 7) % 160;
      const r = i % 7 === 0 ? 1.5 : 0.85;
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
    if (this.gtaoPass) {
      this.gtaoPass.enabled = !active;
    }
  }

  public rebuildPostProcessing(): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.renderPass = null;
      this.gtaoPass = null;
      this.bloomPass = null;
      this.tacticalPass = null;
    }
    // Mobile (Q <= 1) or Low (Q === 0): direct WebGL2 render with native ACES tone mapping for 60 FPS!
    if (this.quality === 0 || (this.isMobile && this.quality < 2)) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = this.getTargetPixelRatio(this.quality);
    const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType });
    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);

    const activeScene = this.armoryActive ? this.armoryScene : this.scene;
    const rPass = new RenderPass(activeScene, this.camera);
    composer.addPass(rPass);
    this.renderPass = rPass;

    // Desktop Ultra: Ground-Truth Ambient Occlusion (SafeGTAOPass skips Sprites & transparent VFX!)
    if (this.quality === 2 && !this.isMobile && this.ambientOcclusion) {
      const gtao = new SafeGTAOPass(
        this.scene,
        this.camera,
        Math.max(320, Math.floor(width * 0.75)),
        Math.max(180, Math.floor(height * 0.75))
      );
      gtao.output = GTAOPass.OUTPUT.Default;
      gtao.updateGtaoMaterial({
        radius: 0.42,
        distanceExponent: 1.8,
        thickness: 1.2,
        samples: 8,
        scale: 1.0
      });
      gtao.enabled = !this.armoryActive;
      composer.addPass(gtao);
      this.gtaoPass = gtao;
    }

    // Selective HDR emissive bloom on Desktop Ultra
    if (this.quality === 2 && !this.isMobile) {
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
        0.20,
        0.36,
        1.16
      );
      composer.addPass(bloom);
      this.bloomPass = bloom;
    }

    const tactical = new ShaderPass(TacticalScreenShader);
    tactical.uniforms.uResolution.value.set(width * dpr, height * dpr);
    tactical.uniforms.uSharpness.value = this.quality === 2 && !this.isMobile ? 0.30 : 0.14;
    composer.addPass(tactical);
    this.tacticalPass = tactical;
    this.applyGradingUniforms();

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
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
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
    this.tacticalPass.uniforms.uChromatic.value = this.reducedMotion ? 0 : opts.chromatic;
    this.tacticalPass.uniforms.uGrain.value = this.reducedMotion ? 0.004 : 0.012;
    this.tacticalPass.uniforms.uThermal.value = opts.thermal;
    this.tacticalPass.uniforms.uDrone.value = opts.drone;
    this.tacticalPass.uniforms.uAdrenaline.value = this.reducedMotion ? 0 : (opts.adrenaline ?? 0);
  }

  public render(): void {
    const targetScene = this.armoryActive ? this.armoryScene : this.scene;
    this.renderer.info.reset();
    if (this.composer && this.quality > 0) {
      if (this.renderPass) this.renderPass.scene = targetScene;
      if (this.gtaoPass) this.gtaoPass.enabled = !this.armoryActive;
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
      if (this.gtaoPass) {
        this.gtaoPass.setSize(Math.max(320, Math.floor(w * 0.75)), Math.max(180, Math.floor(h * 0.75)));
      }
    }
  };
}
