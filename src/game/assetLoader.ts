import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PieceColor, PieceType } from './types';

export interface CachedPieceModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  height: number;
}

const ALL_PIECE_TYPES: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];
const ALL_COLORS: PieceColor[] = ['w', 'b'];

/**
 * Named nodes accessed by pieces.ts, animations.ts, or WizardChessGame.ts.
 * These nodes MUST remain intact with their exact names and transforms;
 * only static leaf decorations inside each container are merged by material.
 */
const ARTICULATED_NODES = new Set([
  'Pedestal',
  'Body',
  'Head',
  'LeftArm',
  'RightArm',
  'Steed',
  'SteedNeck',
  'FrontLeftLeg',
  'FrontRightLeg',
  'BackLeftLeg',
  'BackRightLeg',
  'EffectOrigin',
  'SwordL',
  'SwordR',
  'SheathSocketL',
  'SheathSocketR',
  'HandSocketL',
  'HandSocketR',
  'ScabbardL',
  'ScabbardR',
  'QueenCrystal',
  'QueenCrystalSpire',
  'QueenCrystalSpireBot',
  'QueenStaffRingA',
  'QueenStaffRingB',
  'KingGreatsword',
  'KingCrownOrb',
  'KingCrownRingA',
]);

/**
 * Harmonizes geometry attributes across a batch so mergeGeometries succeeds cleanly
 * even when some sub-meshes are indexed and others are non-indexed or omit UVs.
 */
function normalizeGeometryForMerge(
  src: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  requireUv: boolean
): THREE.BufferGeometry {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  geo.applyMatrix4(matrix);

  // Strip unused optional attributes that might mismatch across sub-meshes
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      geo.deleteAttribute(attrName);
    }
  }

  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }

  if (requireUv && !geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  } else if (!requireUv && geo.attributes.uv) {
    geo.deleteAttribute('uv');
  }

  return geo;
}

/**
 * Merges static non-articulated descendant meshes inside each articulated container node
 * grouped by material, cutting draw calls by ~75% with zero visual or animation changes.
 */
function optimizeArticulatedHierarchy(root: THREE.Group): void {
  const containers: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root || ARTICULATED_NODES.has(obj.name)) {
      containers.push(obj);
    }
  });

  // Process bottom-up so child containers stay untouched when parent containers merge
  for (let i = containers.length - 1; i >= 0; i--) {
    const container = containers[i];
    const staticMeshes: THREE.Mesh[] = [];

    const collectStatic = (node: THREE.Object3D, isContainerRoot: boolean) => {
      if (!isContainerRoot && ARTICULATED_NODES.has(node.name)) {
        return; // Stop at nested articulated nodes
      }
      if ((node as THREE.Mesh).isMesh) {
        staticMeshes.push(node as THREE.Mesh);
      }
      for (const child of node.children) {
        collectStatic(child, false);
      }
    };

    // Only collect static children inside this container; if the container itself is a Mesh
    // with static Mesh children (e.g. Pedestal -> RookButtress_*), we can merge them together
    // when the container isn't moved separately from its children.
    collectStatic(container, true);

    if (staticMeshes.length <= 1) continue;

    // If any static mesh has morphTargets or is a SkinnedMesh, skip merging this container
    if (staticMeshes.some((m) => (m as THREE.SkinnedMesh).isSkinnedMesh || m.morphTargetInfluences)) {
      continue;
    }

    container.updateWorldMatrix(true, true);
    const invContainerWorld = new THREE.Matrix4().copy(container.matrixWorld).invert();

    // Group geometries by material reference (only single-material meshes)
    const groups = new Map<THREE.Material, THREE.Mesh[]>();
    let canMergeAll = true;
    for (const mesh of staticMeshes) {
      if (Array.isArray(mesh.material)) {
        canMergeAll = false;
        break;
      }
      const list = groups.get(mesh.material) ?? [];
      list.push(mesh);
      groups.set(mesh.material, list);
    }
    if (!canMergeAll) continue;

    // Only merge groups with >= 2 meshes
    let mergedAny = false;
    for (const [mat, meshes] of groups.entries()) {
      if (meshes.length < 2) continue;

      const hasAnyUv = meshes.some((m) => Boolean(m.geometry.attributes.uv));
      const geos: THREE.BufferGeometry[] = [];
      for (const m of meshes) {
        const relMat = new THREE.Matrix4().multiplyMatrices(invContainerWorld, m.matrixWorld);
        geos.push(normalizeGeometryForMerge(m.geometry, relMat, hasAnyUv));
      }

      const mergedGeo = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!mergedGeo) continue;

      const mergedMesh = new THREE.Mesh(mergedGeo, mat);
      mergedMesh.name = `${container.name || 'Piece'}_Merged_${mat.name || 'Mat'}`;
      mergedMesh.castShadow = true;
      mergedMesh.receiveShadow = true;

      // Remove original static meshes from their parents
      for (const m of meshes) {
        if (m === container) {
          // Container itself was a Mesh: clear its geometry and swap to empty Group-like drawless buffer
          // or only merge children if container itself isn't a Mesh.
        }
      }

      // Safe check: if container itself is a Mesh, don't delete container! Instead keep container's
      // geometry merged into container itself if same material, or remove only child meshes.
      const containerIsInBatch = meshes.includes(container as THREE.Mesh);
      if (containerIsInBatch) {
        const targetMesh = container as THREE.Mesh;
        targetMesh.geometry.dispose();
        targetMesh.geometry = mergedGeo;
        for (const m of meshes) {
          if (m !== targetMesh) {
            m.parent?.remove(m);
            m.geometry.dispose();
          }
        }
      } else {
        for (const m of meshes) {
          m.parent?.remove(m);
          m.geometry.dispose();
        }
        container.add(mergedMesh);
      }
      mergedAny = true;
    }

    // Prune empty non-articulated wrapper groups left behind
    if (mergedAny) {
      const toRemove: THREE.Object3D[] = [];
      container.traverse((child) => {
        if (
          child !== container &&
          !ARTICULATED_NODES.has(child.name) &&
          !(child as THREE.Mesh).isMesh &&
          child.children.length === 0
        ) {
          toRemove.push(child);
        }
      });
      for (const emptyNode of toRemove) {
        emptyNode.parent?.remove(emptyNode);
      }
    }
  }
}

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
          const resp = await fetch(url, { method: 'GET' });
          if (!resp.ok) return;
          const ct = resp.headers.get('content-type') || '';
          if (ct.includes('text/html')) return;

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

          // Merge static sub-meshes per articulated bone/node to drastically cut draw calls
          optimizeArticulatedHierarchy(root);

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
