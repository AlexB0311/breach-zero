import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GraphicsQuality } from '../types';

const TacticalScreenShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uChromatic: { value: 0 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.024 },
    uThermal: { value: 0 },
    uDrone: { value: 0 }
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
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 center = vUv - 0.5;
      float dist = length(center);

      float ca = (0.0006 + uChromatic * 0.011) * dist;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + center * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - center * ca).b;

      // Subtle cinematic S-curve contrast boost
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);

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

      float vig = smoothstep(0.95, 0.25, dist * (1.0 + uVignette));
      col *= mix(1.0, vig, 0.54);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export class GameRenderer {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public composer: EffectComposer | null = null;
  public bloomPass: UnrealBloomPass | null = null;
  public tacticalPass: ShaderPass | null = null;
  public quality: GraphicsQuality = 2;
  public moonLight!: THREE.DirectionalLight;
  public gpuName = 'WebGL2 GPU';

  private container: HTMLElement;
  private pmremGenerator: THREE.PMREMGenerator;

  constructor(container: HTMLElement, fov = 84, quality: GraphicsQuality = 2) {
    this.container = container;
    this.quality = quality;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09101d);
    this.scene.fog = new THREE.FogExp2(0x0a111e, 0.013);

    this.camera = new THREE.PerspectiveCamera(
      fov,
      window.innerWidth / window.innerHeight,
      0.04,
      160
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
    this.renderer.toneMappingExposure = 0.94;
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
          this.gpuName = raw.replace(/ANGLE \(|, Direct3D11.*\)|vs_.*$/g, '').trim().slice(0, 38);
        }
      }
    } catch {
      // ignore
    }

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.setupLighting();
    this.rebuildPostProcessing();

    window.addEventListener('resize', this.onResize);
  }

  private getTargetPixelRatio(q: GraphicsQuality): number {
    if (q === 0) return Math.min(window.devicePixelRatio, 0.9);
    if (q === 1) return Math.min(window.devicePixelRatio, 1.0);
    return Math.min(window.devicePixelRatio, 1.25);
  }

  private setupLighting(): void {
    // Moody tactical twilight hemisphere (cool sky, deep slate bounce)
    const hemi = new THREE.HemisphereLight(0x526e98, 0x161412, 0.45);
    this.scene.add(hemi);

    // Crisp moonlight directional shadow caster
    this.moonLight = new THREE.DirectionalLight(0xaac8f0, 1.15);
    this.moonLight.position.set(28, 44, 24);
    this.moonLight.castShadow = this.quality > 0;
    const mapSize = this.quality === 2 ? 2048 : 1024;
    this.moonLight.shadow.mapSize.set(mapSize, mapSize);
    this.moonLight.shadow.camera.near = 6;
    this.moonLight.shadow.camera.far = 105;
    const d = 34;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0005;
    this.moonLight.shadow.normalBias = 0.03;
    this.scene.add(this.moonLight);

    // Subtle warm sunset horizon rim
    const rim = new THREE.DirectionalLight(0xe29258, 0.34);
    rim.position.set(-34, 14, -26);
    this.scene.add(rim);
  }

  public async loadEnvironmentHDRI(): Promise<void> {
    try {
      const loader = new HDRLoader();
      const hdr = await loader.loadAsync('./assets/env/dusk_sky.hdr');
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const envRT = this.pmremGenerator.fromEquirectangular(hdr);
      this.scene.environment = envRT.texture;
      this.scene.environmentIntensity = 0.32;
      this.scene.background = hdr;
      this.scene.backgroundBlurriness = 0.035;
      this.scene.backgroundIntensity = 0.55;
    } catch {
      this.scene.background = new THREE.Color(0x0b1322);
    }
  }

  public rebuildPostProcessing(): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
      this.tacticalPass = null;
    }

    if (this.quality === 0) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType
    });

    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(this.getTargetPixelRatio(this.quality));
    composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);

    // Selective bloom: high threshold (1.15) so ONLY real emissives (lamps, visors, muzzle, reticle) bloom!
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
      this.quality === 2 ? 0.22 : 0.16,
      0.38,
      1.15
    );
    composer.addPass(bloom);
    this.bloomPass = bloom;

    const tactical = new ShaderPass(TacticalScreenShader);
    composer.addPass(tactical);
    this.tacticalPass = tactical;

    const output = new OutputPass();
    composer.addPass(output);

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
  }): void {
    if (!this.tacticalPass) return;
    this.tacticalPass.uniforms.uTime.value = opts.time;
    this.tacticalPass.uniforms.uChromatic.value = opts.chromatic;
    this.tacticalPass.uniforms.uThermal.value = opts.thermal;
    this.tacticalPass.uniforms.uDrone.value = opts.drone;
  }

  public render(): void {
    if (this.composer && this.quality > 0) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  };
}
