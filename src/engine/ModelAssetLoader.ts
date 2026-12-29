import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface OptionalModels {
  operatorCore: THREE.Group | null;
  weaponAk12: THREE.Group | null;
  weaponR4c: THREE.Group | null;
  pineTree: THREE.Group | null;
  boulderRock: THREE.Group | null;
  vehicleBearcat: THREE.Group | null;
  tacticalCrate: THREE.Group | null;
}

/**
 * Offline-safe GLB loader for Blender-authored 3D assets.
 * Marks shared template geometries & materials with userData.sharedAsset = true
 * so disposeHierarchy() never corrupts cached GPU buffers on map switches.
 * Silently returns null if a model file is absent or fails to parse.
 */
export class ModelAssetLoader {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<THREE.Group | null>>();

  public tryLoadGLB(url: string): Promise<THREE.Group | null> {
    const existing = this.cache.get(url);
    if (existing) {
      return existing.then((tpl) => (tpl ? tpl.clone(true) : null));
    }

    const promise = (async (): Promise<THREE.Group | null> => {
      try {
        const res = await fetch(url, { method: 'HEAD' });
        if (!res.ok) return null;
      } catch {
        return null;
      }

      try {
        const gltf = await this.loader.loadAsync(url);
        const scene = gltf.scene;
        scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (mesh.geometry) {
              mesh.geometry.userData.sharedAsset = true;
            }
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              if (!mat) continue;
              mat.userData.sharedAsset = true;
              if ('envMapIntensity' in mat) {
                (mat as THREE.MeshStandardMaterial).envMapIntensity = 0.85;
              }
            }
          }
        });
        return scene;
      } catch {
        return null;
      }
    })();

    this.cache.set(url, promise);
    return promise.then((tpl) => (tpl ? tpl.clone(true) : null));
  }

  public async loadOptionalModels(): Promise<OptionalModels> {
    const [
      operatorCore,
      weaponAk12,
      weaponR4c,
      pineTree,
      boulderRock,
      vehicleBearcat,
      tacticalCrate
    ] = await Promise.all([
      this.tryLoadGLB('./assets/models/operator_core.glb'),
      this.tryLoadGLB('./assets/models/weapon_ak12.glb'),
      this.tryLoadGLB('./assets/models/weapon_r4c.glb'),
      this.tryLoadGLB('./assets/models/pine_tree.glb'),
      this.tryLoadGLB('./assets/models/boulder_rock.glb'),
      this.tryLoadGLB('./assets/models/vehicle_bearcat.glb'),
      this.tryLoadGLB('./assets/models/tactical_crate.glb')
    ]);
    return {
      operatorCore,
      weaponAk12,
      weaponR4c,
      pineTree,
      boulderRock,
      vehicleBearcat,
      tacticalCrate
    };
  }
}
