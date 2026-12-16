import * as THREE from 'three';
import { PieceMeshPartTemplate, pieceAssets } from './assetLoader';
import { PieceColor, PieceRig, PieceType } from './types';

interface InstancedPartSlot {
  part: PieceMeshPartTemplate;
  mesh: THREE.InstancedMesh;
}

interface PieceTypePool {
  slots: InstancedPartSlot[];
  capacity: number;
}

const INSTANCED_TYPES: PieceType[] = ['p', 'r', 'n', 'b'];
const COLORS: PieceColor[] = ['w', 'b'];

/**
 * Bone-driven GPU InstancedMesh pool for repeated chess pieces (Pawns, Rooks, Knights, Bishops).
 * Every piece preserves its independent articulated bone hierarchy (`PieceRig`) for idle breathing,
 * walking, leaping, and combat animations, while each articulated part + material renders in 1 draw call
 * across all instances of that piece type and faction.
 */
export class PieceInstancePool {
  public readonly group = new THREE.Group();
  private readonly pools = new Map<string, PieceTypePool>();
  private readonly counts = new Map<string, number>();
  private readonly nodeCache = new WeakMap<PieceRig, Map<string, THREE.Object3D>>();
  private readonly tmpMatrix = new THREE.Matrix4();
  private initialized = false;

  public initFromAssets(): void {
    if (this.initialized) return;
    this.initialized = true;

    for (const color of COLORS) {
      for (const type of INSTANCED_TYPES) {
        const key = `${color}_${type}`;
        const cached = pieceAssets.getCached(color, type);
        if (!cached || cached.parts.length === 0) continue;

        const capacity = 10; // Supports starting counts plus Pawn promotions
        const slots: InstancedPartSlot[] = [];

        for (const part of cached.parts) {
          const inst = new THREE.InstancedMesh(part.geometry, part.material, capacity);
          inst.count = 0;
          inst.castShadow = part.castShadow;
          inst.receiveShadow = part.receiveShadow;
          inst.frustumCulled = false;
          inst.raycast = () => {};
          this.group.add(inst);
          slots.push({ part, mesh: inst });
        }

        this.pools.set(key, { slots, capacity });
      }
    }
  }

  private getNodeMap(rig: PieceRig): Map<string, THREE.Object3D> {
    let map = this.nodeCache.get(rig);
    if (!map) {
      map = new Map<string, THREE.Object3D>();
      map.set('', rig.root);
      rig.root.traverse((obj) => {
        if (obj.name) {
          map!.set(obj.name, obj);
        }
      });
      this.nodeCache.set(rig, map);
    }
    return map;
  }

  /**
   * Synchronizes all instanced piece world matrices from their articulated bone proxies inside piecesGroup.
   * Assumes `piecesGroup.updateMatrixWorld(true)` has just been called for the current frame.
   */
  public syncFromGroup(piecesGroup: THREE.Group): void {
    if (!this.initialized || !piecesGroup.visible) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const counts = this.counts;
    for (const key of this.pools.keys()) {
      counts.set(key, 0);
    }

    const children = piecesGroup.children;
    for (let i = 0; i < children.length; i++) {
      const rootObj = children[i];
      const rig = rootObj.userData.rig as PieceRig | undefined;
      if (!rig || !rig.isInstanced || !rig.root.visible || !rig.body.visible) continue;

      const key = `${rig.color}_${rig.type}`;
      const pool = this.pools.get(key);
      if (!pool) continue;

      const idx = counts.get(key) ?? 0;
      if (idx >= pool.capacity) continue;

      const nodeMap = this.getNodeMap(rig);
      for (let s = 0; s < pool.slots.length; s++) {
        const slot = pool.slots[s];
        const boneNode = nodeMap.get(slot.part.nodeName) ?? rig.root;
        this.tmpMatrix.multiplyMatrices(boneNode.matrixWorld, slot.part.localMatrix);
        slot.mesh.setMatrixAt(idx, this.tmpMatrix);
      }

      counts.set(key, idx + 1);
    }

    for (const [key, pool] of this.pools.entries()) {
      const count = counts.get(key) ?? 0;
      for (let s = 0; s < pool.slots.length; s++) {
        const mesh = pool.slots[s].mesh;
        mesh.count = count;
        if (count > 0) {
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }

  public dispose(): void {
    this.pools.forEach((pool) => {
      pool.slots.forEach((slot) => {
        slot.mesh.dispose();
      });
    });
    this.pools.clear();
    this.group.clear();
    this.initialized = false;
  }
}
