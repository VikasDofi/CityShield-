import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface MeshPartTemplate {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

class AssetModelCatalog {
  private loader = new GLTFLoader();
  private groupPromises = new Map<string, Promise<THREE.Group | null>>();
  private resolvedGroups = new Map<string, THREE.Group>();
  private instancedParts = new Map<string, MeshPartTemplate[]>();

  loadModel(modelFile: string): Promise<THREE.Group | null> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return Promise.resolve(null);
    }
    const existing = this.resolvedGroups.get(modelFile);
    if (existing) return Promise.resolve(existing);

    const inflight = this.groupPromises.get(modelFile);
    if (inflight) return inflight;

    const url = `/assets/models/${modelFile}`;
    const promise = this.loader
      .loadAsync(url)
      .then((gltf) => {
        const sceneGroup = gltf.scene;
        const parts: MeshPartTemplate[] = [];
        sceneGroup.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          if (!mat) return;
          parts.push({ geometry: mesh.geometry, material: mat });
        });
        this.resolvedGroups.set(modelFile, sceneGroup);
        this.instancedParts.set(modelFile, parts);
        return sceneGroup;
      })
      .catch(() => null);

    this.groupPromises.set(modelFile, promise);
    return promise;
  }

  getCachedGroupClone(modelFile: string): THREE.Group | null {
    const base = this.resolvedGroups.get(modelFile);
    return base ? base.clone(true) : null;
  }

  getInstancedParts(modelFile: string): MeshPartTemplate[] | null {
    return this.instancedParts.get(modelFile) ?? null;
  }

  preloadList(files: string[], onAnyLoaded?: () => void): void {
    files.forEach((f) => {
      void this.loadModel(f).then((res) => {
        if (res && onAnyLoaded) onAnyLoaded();
      });
    });
  }

  disposeAll(): void {
    for (const parts of this.instancedParts.values()) {
      for (const p of parts) {
        p.geometry.dispose();
        p.material.dispose();
      }
    }
    this.resolvedGroups.clear();
    this.instancedParts.clear();
    this.groupPromises.clear();
  }
}

export const assetModelCatalog = new AssetModelCatalog();
