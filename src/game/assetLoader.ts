import type { GeometryLevel } from './geometryLod';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PieceColor, PieceType } from './types';

export interface PieceMeshPartTemplate {
  /** Name of the nearest articulated bone/node (or '' for root) */
  nodeName: string;
  /** Transform relative to that articulated node */
  localMatrix: THREE.Matrix4;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
}

export interface CachedPieceModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  height: number;
  parts: PieceMeshPartTemplate[];
}

const ALL_PIECE_TYPES: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];
const ALL_COLORS: PieceColor[] = ['w', 'b'];

/**
 * Named nodes accessed by pieces.ts, animations.ts, or WizardChessGame.ts.
 * ScabbardL and ScabbardR are static decorations on Body and are intentionally
 * omitted here so all 6 scabbard parts merge directly into Body.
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
  'QueenCrystal',
  'QueenCrystalSpire',
  'QueenCrystalSpireBot',
  'QueenStaffRingA',
  'QueenStaffRingB',
  'KingGreatsword',
  'KingCrownOrb',
  'KingCrownRingA',
]);

function isEmissiveGlowMaterial(mat: THREE.Material): boolean {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std || !std.isMeshStandardMaterial) return false;
  return (
    std.name.includes('MagicGlow') ||
    std.name.includes('Celestial') ||
    std.name.includes('WeaponGlow') ||
    (std.emissiveIntensity > 0 && std.emissive && std.emissive.getHex() > 0)
  );
}

/**
 * Harmonizes geometry attributes across a batch so mergeGeometries succeeds cleanly
 * even when some sub-meshes are indexed and others are non-indexed or omit UVs.
 */
function normalizeGeometryForMerge(
  src: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  requireUv: boolean
): THREE.BufferGeometry {
  // Retain the exporter's shared vertices, split normals and UV seams.
  const geo = src.clone();
  if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i));
  geo.applyMatrix4(matrix);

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
 * grouped by canonical material, drastically reducing draw calls with zero visual/animation loss.
 */
function optimizeArticulatedHierarchy(root: THREE.Group): void {
  const containers: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root || ARTICULATED_NODES.has(obj.name)) {
      containers.push(obj);
    }
  });

  for (let i = containers.length - 1; i >= 0; i--) {
    const container = containers[i];
    const staticMeshes: THREE.Mesh[] = [];

    const collectStatic = (node: THREE.Object3D, isContainerRoot: boolean) => {
      if (!isContainerRoot && ARTICULATED_NODES.has(node.name)) {
        return;
      }
      if ((node as THREE.Mesh).isMesh) {
        staticMeshes.push(node as THREE.Mesh);
      }
      for (const child of node.children) {
        collectStatic(child, false);
      }
    };

    collectStatic(container, true);
    if (staticMeshes.length <= 1) continue;

    if (staticMeshes.some((m) => (m as THREE.SkinnedMesh).isSkinnedMesh || m.morphTargetInfluences)) {
      continue;
    }

    container.updateWorldMatrix(true, true);
    const invContainerWorld = new THREE.Matrix4().copy(container.matrixWorld).invert();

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

      const isGlow = isEmissiveGlowMaterial(mat);
      const mergedMesh = new THREE.Mesh(mergedGeo, mat);
      mergedMesh.name = `${container.name || 'Piece'}_Merged_${mat.name || 'Mat'}`;
      mergedMesh.castShadow = !isGlow;
      mergedMesh.receiveShadow = true;

      const containerIsInBatch = meshes.includes(container as THREE.Mesh);
      if (containerIsInBatch) {
        const targetMesh = container as THREE.Mesh;
        targetMesh.geometry.dispose();
        targetMesh.geometry = mergedGeo;
        targetMesh.castShadow = !isGlow;
        targetMesh.receiveShadow = true;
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

/**
 * Extracts flat articulated part descriptors for GPU InstancedMesh batching.
 */
function extractPartTemplates(root: THREE.Group): PieceMeshPartTemplate[] {
  root.updateWorldMatrix(true, true);
  const parts: PieceMeshPartTemplate[] = [];

  const findArticulatedAncestor = (obj: THREE.Object3D): THREE.Object3D => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (ARTICULATED_NODES.has(cur.name)) return cur;
      cur = cur.parent;
    }
    return root;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;

    const anchor = findArticulatedAncestor(mesh);
    const invAnchor = new THREE.Matrix4().copy(anchor.matrixWorld).invert();
    const localMatrix = new THREE.Matrix4().multiplyMatrices(invAnchor, mesh.matrixWorld);
    const isGlow = isEmissiveGlowMaterial(mesh.material);

    parts.push({
      nodeName: anchor === root ? '' : anchor.name,
      localMatrix,
      geometry: mesh.geometry,
      material: mesh.material,
      castShadow: !isGlow,
      receiveShadow: true,
    });
  });

  return parts;
}

// r174 already broadens reflections from interpolated geometry normals.
// Include the final mapped normal, and limit the extra width so broad
// polished surfaces and isolated gold accents keep their original finish.
function filterPiece(material: THREE.Material) {
  if (!(material instanceof THREE.MeshStandardMaterial)) return;
  if (!material.normalMap && material.metalness < .5) return;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      vec3 dxN = dFdx(normal), dyN = dFdy(normal);
      float spread = min(.04, .32 * (dot(dxN,dxN) + dot(dyN,dyN)));
      roughnessFactor = sqrt(roughnessFactor * roughnessFactor + spread);
      #include <lights_physical_fragment>
    `);
  };
}

class PieceAssetRegistry {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedPieceModel>();
  private readonly sharedMaterialsByName = new Map<string, THREE.Material>();
  private preloadPromise: Promise<void> | null = null;

  public getKey(color: PieceColor, type: PieceType): string {
    return `${color}_${type}`;
  }

  public getCached(color: PieceColor, type: PieceType): CachedPieceModel | undefined {
    return this.cache.get(this.getKey(color, type));
  }

  public materials(): Iterable<THREE.Material> {
    return this.sharedMaterialsByName.values();
  }

  private canonicalizeMaterial(mat: THREE.Material): THREE.Material {
    if (!mat.name) return mat;
    const existing = this.sharedMaterialsByName.get(mat.name);
    if (existing === mat) return mat;
    if (existing) {
      // Release redundant per-GLB texture wrappers and decoded bitmaps not shared with the canonical material.
      const keepSources = new Set<unknown>();
      for (const value of Object.values(existing)) {
        if (value instanceof THREE.Texture) keepSources.add(value.source);
      }
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture) {
          if (value.image?.close && !keepSources.has(value.source)) {
            try { value.image.close(); } catch {}
          }
          value.dispose();
        }
      }
      mat.dispose();
      return existing;
    }

    const std = mat as THREE.MeshStandardMaterial;
    if (std && std.isMeshStandardMaterial) {
      filterPiece(std);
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

    this.sharedMaterialsByName.set(mat.name, mat);
    return mat;
  }

  private pieceMaterial(material: THREE.Material, type: PieceType, node: string): THREE.Material {
    const shared = this.canonicalizeMaterial(material);
    if (type !== 'k' || !shared.name) return shared;
    // Give the existing royal surfaces their own Manhwa palettes without
    // editing model data or assigning unique materials to individual clones.
    const name = shared.name + (node === 'Body' ? '/king-mantle' : '/king');
    let royal = this.sharedMaterialsByName.get(name);
    if (!royal) {
      royal = shared.clone();
      royal.name = name;
      filterPiece(royal);
      this.sharedMaterialsByName.set(name, royal);
    }
    return royal;
  }

  public baseLevel: GeometryLevel = 0;

  private async readModel(key: string, type: PieceType, level: GeometryLevel, loader: GLTFLoader, signal?: AbortSignal) {
    const base = '/assets/models/chess/';
    const url = base + (level ? 'lod' + level + '/' : '') + key + '.glb';
    const resp = await fetch(url, {signal});
    if (!resp.ok || resp.headers.get('content-type')?.includes('text/html')) throw Error(url);
    // Texture URIs in all variants are relative to the unchanged masters.
    const gltf = await loader.parseAsync(await resp.arrayBuffer(), base);
    const root = gltf.scene;
    root.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const canonical = (m: THREE.Material) => this.pieceMaterial(m, type, mesh.name);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(canonical) : canonical(mesh.material);
    });
    optimizeArticulatedHierarchy(root);
    const box = new THREE.Box3().setFromObject(root);
    const parts = extractPartTemplates(root);
    if (!parts.length) throw Error('Empty model ' + key);
    return {scene: root, animations: gltf.animations, height: Math.max(0.6, box.max.y-box.min.y), parts};
  }

  public preloadAll(level: GeometryLevel = 0): Promise<void> {
    if (this.preloadPromise) return this.preloadPromise;
    this.baseLevel = level;
    this.preloadPromise = Promise.all(ALL_COLORS.flatMap(color => ALL_PIECE_TYPES.map(async type => {
      const key = this.getKey(color, type);
      for (const choice of level ? [level, 0] as const : [0] as const) {
        try {
          this.cache.set(key, await this.readModel(key, type, choice, this.loader));
          return;
        } catch (err) {
          console.warn('[AssetRegistry] Failed to load', key, choice, err);
        }
      }
      // createWizardPiece retains its procedural fallback.
    }))).then(() => undefined);
    return this.preloadPromise;
  }

  public primaryParts() {
    return new Map(Array.from(this.cache, ([key, model]) => [key, model.parts]));
  }

  // A pool owns its alternate buffers, never the shared rig or its materials.
  // Avoid decoding textures again for a geometry-only change.
  public async alternateParts(level: GeometryLevel, signal: AbortSignal) {
    if (level === this.baseLevel) return this.primaryParts();
    const loader = new GLTFLoader().register(parser => ({
      name: 'reuse-piece-finishes',
      loadMaterial: async index => {
        const name = parser.json.materials[index].name;
        if (!this.sharedMaterialsByName.has(name)) throw Error('Unknown finish ' + name);
        const slot = new THREE.MeshStandardMaterial();
        slot.name = name;
        return slot;
      },
    }));
    const parts = new Map<string, PieceMeshPartTemplate[]>();
    for (const [key, original] of this.cache) {
      if (signal.aborted) throw new Error('Geometry request cancelled');
      const model = await this.readModel(key, key[2] as PieceType, level, loader, signal);
      if (model.parts.length !== original.parts.length || model.parts.some((part,i) =>
        part.nodeName !== original.parts[i].nodeName || part.material !== original.parts[i].material ||
        !part.localMatrix.equals(original.parts[i].localMatrix))) throw Error('Unexpected rig for ' + key);
      parts.set(key, model.parts);
      // Yield between decodes. Never stall the render loop on the whole set.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return parts;
  }

  public clonePieceScene(color: PieceColor, type: PieceType): { scene: THREE.Group; height: number } | null {
    const cached = this.getCached(color, type);
    if (!cached) return null;
    const cloned = cloneSkinned(cached.scene) as THREE.Group;
    return { scene: cloned, height: cached.height };
  }
}

export const pieceAssets = new PieceAssetRegistry();
