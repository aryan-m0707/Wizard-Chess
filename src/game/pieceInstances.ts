import { GeometryPolicy, type GeometryLevel, type GeometryTier } from './geometryLod';
import * as THREE from 'three';
import { PieceMeshPartTemplate, pieceAssets } from './assetLoader';
import { PieceColor, PieceRig, PieceType } from './types';
import { createRenderBatch } from './renderBatch';

interface InstancedPartSlot {
  part: PieceMeshPartTemplate;
  mesh: THREE.InstancedMesh | THREE.BatchedMesh;
  ids: number[];
}

interface PieceTypePool {
  slots: InstancedPartSlot[];
  capacity: number;
  active: number;
}

const INSTANCED_TYPES: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];
const COLORS: PieceColor[] = ['w', 'b'];

/**
 * Bone-driven pool. Use one submission per finish on multi-draw GPUs.
 * Every piece preserves its independent articulated bone hierarchy (`PieceRig`) for idle breathing,
 * walking, leaping, and combat animations, with ordinary per-part instancing as the fallback.
 */
export class PieceInstancePool {
  public readonly group = new THREE.Group();
  private readonly pools = new Map<string, PieceTypePool>();
  private readonly counts = new Map<string, number>();
  private readonly nodeCache = new WeakMap<PieceRig, Map<string, THREE.Object3D>>();
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly oldMatrix = new THREE.Matrix4();
  private readonly dirty = new Set<THREE.InstancedMesh>();
  private initialized = false;
  private returnLoan?: () => void;

  // Only while the host RAF is suspended. Transfer the actual render objects
  // (including GPU buffers), keeping LOD sampling and async loads independent.
  // The first XR LOD change returns the originals before installing its own set.
  public forTabletop(): PieceInstancePool {
    const table = new PieceInstancePool();
    if (!this.initialized || !this.group.children.length || this.level !== pieceAssets.baseLevel) {
      table.initFromAssets(this.multiDraw);
      return table;
    }
    table.multiDraw = this.multiDraw;
    table.level = this.level;
    table.initialized = true;
    for (const [key, pool] of this.pools) table.pools.set(key, pool);
    const original = this.group.children.map(object => {
      const mesh = object as THREE.BatchedMesh | THREE.InstancedMesh;
      return {mesh, material: mesh.material};
    });
    for (const {mesh} of original) table.group.add(mesh);
    table.returnLoan = () => {
      for (const {mesh, material} of original) {
        mesh.material = material;
        if (mesh instanceof THREE.BatchedMesh) mesh.perObjectFrustumCulled = true;
        this.group.add(mesh);
      }
    };
    return table;
  }

  private readonly policy = new GeometryPolicy();
  private multiDraw = false;
  public level = pieceAssets.baseLevel;
  private request?: AbortController;
  private requestedLevel?: GeometryLevel;
  private pending?: {level: GeometryLevel; parts: Map<string, PieceMeshPartTemplate[]>};
  private retryAt = 0;

  public initFromAssets(multiDraw: boolean): void {
    if (this.initialized) return;
    this.level = pieceAssets.baseLevel;
    this.multiDraw = multiDraw;
    this.install(pieceAssets.primaryParts());
  }

  // Only called at safe, idle boundaries. Keep the previous batch alive while
  // loading, and recheck the requested tier before changing any visible mesh.
  public adapt(tier: GeometryTier, pixels: number, fps: number, now: number): boolean {
    if (!this.initialized || now < this.retryAt) return false;
    const next = this.policy.sample(this.level, tier, pixels, fps, now);
    if (this.pending && this.pending.level !== next) this.pending = undefined;
    if (this.request && this.requestedLevel !== next) this.request.abort();
    if (next === this.level || this.request) return false;
    if (!this.pending) {
      this.requestedLevel = next;
      const controller = this.request = new AbortController();
      void pieceAssets.alternateParts(next, controller.signal).then(parts => {
        if (!controller.signal.aborted) this.pending = {level: next, parts};
      }).catch(error => {
        if (!controller.signal.aborted) {
          console.warn('Keeping current chess geometry', error);
          this.retryAt = now + 60000;
        }
      }).finally(() => {
        if (controller === this.request) this.request = undefined;
      });
      return false;
    }
    const {parts} = this.pending;
    this.pending = undefined;
    this.release();
    this.install(parts);
    this.level = next;
    this.policy.committed(now);
    return true;
  }

  private install(models: Map<string, PieceMeshPartTemplate[]>) {
    if (this.initialized) return;
    this.initialized = true;

    const groups = new Map<THREE.Material, { part: PieceMeshPartTemplate; pool: PieceTypePool }[]>();
    for (const color of COLORS) {
      for (const type of INSTANCED_TYPES) {
        const key = `${color}_${type}`;
        const parts = models.get(key);
        if (!parts?.length) continue;

        const capacity = type === 'k' ? 1 : type === 'p' ? 8 : 10;
        const pool: PieceTypePool = { slots: [], capacity, active: 0 };
        this.pools.set(key, pool);
        for (const part of parts) {
          if (this.multiDraw && !part.material.transparent) {
            const list = groups.get(part.material) ?? [];
            list.push({ part, pool });
            groups.set(part.material, list);
            continue;
          }
          this.addInstancedPart(pool, part);
        }
      }
    }

    for (const [material, list] of groups) {
      if (list.length === 1) {
        const { part, pool } = list[0];
        this.addInstancedPart(pool, part);
        continue;
      }
      const capacity = list.reduce((n, item) => n + item.pool.capacity, 0);
      const batch = createRenderBatch(material, list.map(item => item.part.geometry), capacity);
      const { mesh } = batch;
      mesh.castShadow = list[0].part.castShadow;
      mesh.receiveShadow = list[0].part.receiveShadow;
      // Cull individual parts for zoomed cameras and narrow attack shots.
      mesh.perObjectFrustumCulled = true;
      this.group.add(mesh);
      for (const { part, pool } of list) {
        const geometryId = batch.ids.get(part.geometry)!;
        const ids = Array.from({ length: pool.capacity }, () => mesh.addInstance(geometryId));
        for (const id of ids) mesh.setVisibleAt(id, false);
        pool.slots.push({ part, mesh, ids });
      }
    }
  }

  private addInstancedPart(pool: PieceTypePool, part: PieceMeshPartTemplate) {
    const inst = new THREE.InstancedMesh(part.geometry, part.material, pool.capacity);
    inst.count = 0;
    inst.castShadow = part.castShadow;
    inst.receiveShadow = part.receiveShadow;
    inst.frustumCulled = false;
    inst.raycast = () => {};
    this.group.add(inst);
    pool.slots.push({ part, mesh: inst, ids: [] });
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
  public syncFromGroup(piecesGroup: THREE.Group, changedOnly = false): void {
    if (!this.initialized || !piecesGroup.visible) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const counts = this.counts;
    this.dirty.clear();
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
        const id = slot.ids[idx] ?? idx;
        if (changedOnly) {
          slot.mesh.getMatrixAt(id,this.oldMatrix);
          const a = this.tmpMatrix.elements, b = this.oldMatrix.elements;
          let same = true;
          for (let j=0;j<16;j++) if (Math.fround(a[j]) !== b[j]) {same=false;break;}
          if (same) continue;
        }
        slot.mesh.setMatrixAt(id, this.tmpMatrix);
        if (slot.mesh instanceof THREE.InstancedMesh) this.dirty.add(slot.mesh);
      }

      counts.set(key, idx + 1);
    }

    for (const [key, pool] of this.pools.entries()) {
      const count = counts.get(key) ?? 0;
      for (let s = 0; s < pool.slots.length; s++) {
        const { mesh, ids } = pool.slots[s];
        if (mesh instanceof THREE.BatchedMesh) {
          for (let j = Math.min(count, pool.active); j < Math.max(count, pool.active); j++) {
            mesh.setVisibleAt(ids[j], j < count);
          }
        } else {
          mesh.count = count;
          mesh.visible = count > 0;
          if (count && (!changedOnly || this.dirty.has(mesh))) mesh.instanceMatrix.needsUpdate = true;
        }
      }
      pool.active = count;
    }
  }

  public dispose(): void {
    this.request?.abort();
    this.request = undefined;
    this.pending = undefined;
    this.release();
  }

  private release() {
    if (this.returnLoan) {
      this.returnLoan();
      this.returnLoan = undefined;
      this.pools.clear();
      this.initialized = false;
      return;
    }
    if (this.level !== pieceAssets.baseLevel) {
      for (const pool of this.pools.values()) for (const slot of pool.slots) slot.part.geometry.dispose();
    }
    for (const mesh of this.group.children) {
      if (mesh instanceof THREE.BatchedMesh || mesh instanceof THREE.InstancedMesh) mesh.dispose();
    }
    this.pools.clear();
    this.group.clear();
    this.initialized = false;
  }
}
