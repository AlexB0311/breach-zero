import * as THREE from 'three';

export interface DisposeOptions {
  skipGeometries?: Set<THREE.BufferGeometry>;
  skipMaterials?: Set<THREE.Material>;
}

/**
 * Safely disposes non-shared BufferGeometries and disposable Materials in an Object3D subtree.
 * Shared materials from MaterialLibrary and cached GLB template assets (userData.sharedAsset = true)
 * are left intact so switching maps never breaks cached GPU buffers.
 */
export function disposeHierarchy(root: THREE.Object3D, opts?: DisposeOptions): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();

  root.traverse((obj) => {
    const anyObj = obj as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };

    const geo = anyObj.geometry;
    if (
      geo &&
      !seenGeo.has(geo) &&
      !opts?.skipGeometries?.has(geo) &&
      geo.userData?.sharedAsset !== true
    ) {
      seenGeo.add(geo);
      geo.dispose();
    }

    const matOrList = anyObj.material;
    if (!matOrList) return;
    const mats = Array.isArray(matOrList) ? matOrList : [matOrList];
    for (const m of mats) {
      if (!m || seenMat.has(m) || opts?.skipMaterials?.has(m)) continue;
      if (m.userData?.sharedAsset === true) continue;
      if (m.userData?.disposable === true) {
        seenMat.add(m);
        m.dispose();
      }
    }
  });
}
