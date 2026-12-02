import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PieceColor, PieceType } from './types';

export interface CachedPieceModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  height: number;
}

const ALL_PIECE_TYPES: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];
const ALL_COLORS: PieceColor[] = ['w', 'b'];

class PieceAssetRegistry {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedPieceModel>();
  private preloadPromise: Promise<void> | null = null;

  public getKey(color: PieceColor, type: PieceType): string {
    return `${color}_${type}`;
  }

  public getCached(color: PieceColor, type: PieceType): CachedPieceModel | undefined {
    return this.cache.get(this.getKey(color, type));
  }

  public async preloadAll(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    if (this.preloadPromise) return this.preloadPromise;

    const entries: Array<{ color: PieceColor; type: PieceType }> = [];
    for (const color of ALL_COLORS) {
      for (const type of ALL_PIECE_TYPES) {
        entries.push({ color, type });
      }
    }

    let done = 0;
    const total = entries.length;

    this.preloadPromise = Promise.all(
      entries.map(async ({ color, type }) => {
        const key = this.getKey(color, type);
        const url = `/assets/models/chess/${key}.glb`;
        try {
          // Probe with fetch first so missing prototype GLBs during staged rollout don't throw loader parse errors
          const resp = await fetch(url, { method: 'GET' });
          if (!resp.ok) {
            return;
          }
          const ct = resp.headers.get('content-type') || '';
          if (ct.includes('text/html')) {
            return;
          }
          const buffer = await resp.arrayBuffer();
          const gltf = await this.loader.parseAsync(buffer, '/assets/models/chess/');

          const root = gltf.scene;
          // Ensure shared materials use proper envMapIntensity for metallic gold & obsidian contrast
          root.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              const std = mat as THREE.MeshStandardMaterial;
              if (!std || !std.isMeshStandardMaterial) continue;
              if (std.name.includes('Gold')) {
                std.envMapIntensity = 1.35;
              } else if (std.name.includes('Stone')) {
                std.envMapIntensity = 0.62;
              } else if (std.name.includes('Blade')) {
                std.envMapIntensity = 1.25;
              } else if (std.name.includes('Celestial')) {
                std.emissiveIntensity = 3.5;
              } else if (std.name.includes('MagicGlow')) {
                std.emissiveIntensity = 2.9;
              }
            }
          });

          const box = new THREE.Box3().setFromObject(root);
          const height = Math.max(0.6, box.max.y - box.min.y);

          this.cache.set(key, {
            scene: root,
            animations: gltf.animations ?? [],
            height,
          });
        } catch (err) {
          console.warn(`[AssetRegistry] Skipping ${url}:`, err);
        } finally {
          done += 1;
          onProgress?.(done, total);
        }
      })
    ).then(() => undefined);

    return this.preloadPromise;
  }

  public clonePieceScene(color: PieceColor, type: PieceType): { scene: THREE.Group; height: number } | null {
    const cached = this.getCached(color, type);
    if (!cached) return null;
    const cloned = cloneSkinned(cached.scene) as THREE.Group;
    return { scene: cloned, height: cached.height };
  }
}

export const pieceAssets = new PieceAssetRegistry();
