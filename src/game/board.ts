import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WizardMaterials } from './materials';
import { BOARD_SIZE, SQUARE_SIZE, indicesToSquare, squareToWorld } from './types';

export type HighlightKind = 'selected' | 'move' | 'capture' | 'check' | 'last' | 'premove';

interface TorchItem {
  light: THREE.PointLight;
  flame: THREE.Mesh;
  baseIntensity: number;
  phase: number;
}

const NOOP_RAYCAST = () => {};

export class WizardBoard {
  public readonly group = new THREE.Group();
  public readonly hitMeshes: THREE.Mesh[] = [];
  private readonly highlightMeshes = new Map<string, THREE.Mesh>();
  private readonly activeHighlights: THREE.Mesh[] = [];
  private readonly highlightMaterials: Record<HighlightKind, THREE.MeshBasicMaterial>;
  private readonly arrowGroup = new THREE.Group();
  private readonly arrowMeshes: THREE.Mesh[] = [];
  private readonly arrowMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly torches: TorchItem[] = [];
  private readonly fallbackEnvGroup = new THREE.Group();
  private fallbackBrazierMeshes: THREE.InstancedMesh[] = [];
  private boardHintsVisible = true;

  constructor(private readonly mats: WizardMaterials, tabletop = false) {
    this.highlightMaterials = {
      selected: new THREE.MeshBasicMaterial({ color: 0xffd269, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }),
      move: new THREE.MeshBasicMaterial({ color: 0x4fd1a5, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
      capture: new THREE.MeshBasicMaterial({ color: 0xff4242, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }),
      check: new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
      last: new THREE.MeshBasicMaterial({ color: 0x7ca2ff, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false }),
      premove: new THREE.MeshBasicMaterial({ color: 0xd7a4ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    };
    if (!tabletop) this.buildCathedralHall();
    this.buildBoardBase();
    this.buildSquares();
    if (!tabletop) this.buildCornerBraziers();
    this.buildHighlightPool();
    this.buildAnalysisArrows();
  }

  // The material registry and its textures belong to the host game.
  public dispose(): void {
    for (const mesh of this.arrowMeshes) mesh.geometry.dispose();
    for (const mat of this.arrowMaterials) mat.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    this.group.traverse(node => {
      if (node instanceof THREE.Mesh) geometries.add(node.geometry);
      if (node instanceof THREE.InstancedMesh) node.dispose();
    });
    geometries.forEach(g => g.dispose());
    Object.values(this.highlightMaterials).forEach(m => m.dispose());
    for (const mesh of this.hitMeshes) (mesh.material as THREE.Material).dispose();
    this.group.clear();
  }

  private buildCathedralHall(): void {
    // Lightweight fallback floor & dais shown only during initial async GLB load,
    // then hidden as soon as the full Forbidden Cathedral architecture mounts.
    const floorGeo = new THREE.CylinderGeometry(28, 28, 0.5, 32);
    const floor = new THREE.Mesh(floorGeo, this.mats.floorStone);
    floor.position.y = -1.14;
    floor.receiveShadow = true;
    floor.raycast = NOOP_RAYCAST;
    this.fallbackEnvGroup.add(floor);

    const daisGeo = new THREE.BoxGeometry(BOARD_SIZE + 3.0, 0.34, BOARD_SIZE + 3.0);
    const dais = new THREE.Mesh(daisGeo, this.mats.boardFrame);
    dais.position.y = -0.42;
    dais.receiveShadow = true;
    dais.raycast = NOOP_RAYCAST;
    this.fallbackEnvGroup.add(dais);

    this.group.add(this.fallbackEnvGroup);
  }

  public setCathedralEnvironmentActive(active: boolean): void {
    this.fallbackEnvGroup.visible = !active;
  }

  public setCornerBraziersReplaced(replaced: boolean): void {
    for (const m of this.fallbackBrazierMeshes) {
      m.visible = !replaced;
    }
    for (const t of this.torches) {
      t.flame.visible = !replaced;
      t.light.visible = !replaced;
    }
  }

  private buildBoardBase(): void {
    // Obsidian & Gold Arcane Rune Board Apron
    const runeApronSize = BOARD_SIZE + 2.35;
    const runeGeo = new THREE.BoxGeometry(runeApronSize, 0.24, runeApronSize);
    // Move the +Y face to the end so all five frame faces draw together.
    const indices = runeGeo.index!.array;
    const top = indices.slice(12, 18);
    indices.copyWithin(12, 18);
    indices.set(top, 30);
    runeGeo.clearGroups();
    runeGeo.addGroup(0, 30, 0);
    runeGeo.addGroup(30, 6, 1);
    const runeApron = new THREE.Mesh(runeGeo, [this.mats.boardFrame, this.mats.runeBorder]);
    runeApron.position.y = -0.16;
    runeApron.receiveShadow = true;
    runeApron.castShadow = true;
    runeApron.raycast = NOOP_RAYCAST;
    this.group.add(runeApron);

    // Polished gold inner border frame merged into 1 single mesh (1 draw call instead of 4)
    const trimThick = 0.1;
    const trimH = new THREE.BoxGeometry(BOARD_SIZE + trimThick * 2, 0.065, trimThick);
    const trimV = new THREE.BoxGeometry(trimThick, 0.065, BOARD_SIZE);
    const north = trimH.clone().translate(0, 0.008, -(BOARD_SIZE / 2 + trimThick / 2));
    const south = trimH.clone().translate(0, 0.008, BOARD_SIZE / 2 + trimThick / 2);
    const west = trimV.clone().translate(-(BOARD_SIZE / 2 + trimThick / 2), 0.008, 0);
    const east = trimV.clone().translate(BOARD_SIZE / 2 + trimThick / 2, 0.008, 0);
    trimH.dispose();
    trimV.dispose();

    const mergedTrimGeo = mergeGeometries([north, south, west, east], false);
    north.dispose();
    south.dispose();
    west.dispose();
    east.dispose();

    if (mergedTrimGeo) {
      const trimMesh = new THREE.Mesh(mergedTrimGeo, this.mats.goldMetal);
      trimMesh.raycast = NOOP_RAYCAST;
      this.group.add(trimMesh);
    }
  }

  private buildSquares(): void {
    // Batch 64 board squares into 2 InstancedMeshes (2 draw calls instead of 64)
    const tileGeo = new THREE.BoxGeometry(SQUARE_SIZE * 0.96, 0.08, SQUARE_SIZE * 0.96);
    // The -Y faces sit inside the solid apron and these tiles never cast shadows.
    const tileIndex = tileGeo.index!.array;
    tileIndex.copyWithin(18, 24);
    tileGeo.setIndex(new THREE.BufferAttribute(tileIndex.slice(0, 30), 1));
    tileGeo.clearGroups();
    const lightTiles = new THREE.InstancedMesh(tileGeo, this.mats.lightTile, 32);
    const darkTiles = new THREE.InstancedMesh(tileGeo, this.mats.darkTile, 32);
    lightTiles.receiveShadow = true;
    darkTiles.receiveShadow = true;
    lightTiles.raycast = NOOP_RAYCAST;
    darkTiles.raycast = NOOP_RAYCAST;

    const dummy = new THREE.Object3D();
    let lIdx = 0;
    let dIdx = 0;

    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const sq = indicesToSquare(file, rank);
        const isLight = (file + rank) % 2 === 1;
        const pos = squareToWorld(sq);
        dummy.position.set(pos.x, -0.04, pos.z);
        dummy.updateMatrix();
        if (isLight) {
          lightTiles.setMatrixAt(lIdx++, dummy.matrix);
        } else {
          darkTiles.setMatrixAt(dIdx++, dummy.matrix);
        }
      }
    }
    lightTiles.instanceMatrix.needsUpdate = true;
    darkTiles.instanceMatrix.needsUpdate = true;
    this.group.add(lightTiles, darkTiles);

    // Single invisible hit plane for O(1) square picking instead of 64 BoxGeometry raycasts
    const hitPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_SIZE, BOARD_SIZE).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitPlane.position.y = 0;
    this.group.add(hitPlane);
    this.hitMeshes.push(hitPlane);
  }

  /**
   * Resolves a raycast intersection on the board hit plane into an algebraic square ('a1'..'h8').
   */
  public squareFromHit(hit: THREE.Intersection): string | null {
    return this.squareAtPoint(hit.point);
  }

  public squareAtPoint({x, z}: THREE.Vector3): string | null {
    const file = Math.floor(x / SQUARE_SIZE + 4);
    const rank = Math.floor(4 - z / SQUARE_SIZE);
    if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
    return indicesToSquare(file, rank);
  }

  private buildCornerBraziers(): void {
    const offset = BOARD_SIZE / 2 + 1.56;
    const corners: [number, number][] = [
      [-offset, -offset],
      [offset, -offset],
      [-offset, offset],
      [offset, offset],
    ];

    const pillarGeo = new THREE.CylinderGeometry(0.22, 0.32, 1.32, 8);
    const bowlGeo = new THREE.CylinderGeometry(0.34, 0.15, 0.26, 8);
    const flameGeo = new THREE.ConeGeometry(0.16, 0.46, 7);

    // Batch 4 brazier pillars and 4 bowls into 2 InstancedMeshes
    const pillars = new THREE.InstancedMesh(pillarGeo, this.mats.boardFrame, corners.length);
    const bowls = new THREE.InstancedMesh(bowlGeo, this.mats.bronzeMetal, corners.length);
    pillars.castShadow = true;
    pillars.receiveShadow = true;
    bowls.castShadow = true;
    pillars.raycast = NOOP_RAYCAST;
    bowls.raycast = NOOP_RAYCAST;

    const sharedFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffaa3b,
      transparent: true,
      opacity: 0.9,
    });

    const dummy = new THREE.Object3D();
    corners.forEach(([cx, cz], idx) => {
      dummy.position.set(cx, 0.42, cz);
      dummy.updateMatrix();
      pillars.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(cx, 1.15, cz);
      dummy.updateMatrix();
      bowls.setMatrixAt(idx, dummy.matrix);

      const flame = new THREE.Mesh(flameGeo, sharedFlameMat);
      flame.position.set(cx, 1.44, cz);
      flame.raycast = NOOP_RAYCAST;

      const light = new THREE.PointLight(0xff9848, 1.75, 9.5, 2.0);
      light.position.set(cx, 2.02, cz);
      light.castShadow = false;

      this.group.add(flame, light);
      this.torches.push({
        light,
        flame,
        baseIntensity: 1.75,
        phase: idx * 1.7,
      });
    });

    pillars.instanceMatrix.needsUpdate = true;
    bowls.instanceMatrix.needsUpdate = true;
    this.group.add(pillars, bowls);
    this.fallbackBrazierMeshes.push(pillars, bowls);
  }

  public setTorchShadowsEnabled(_enabled: boolean): void {
    this.torches.forEach((t) => {
      t.light.castShadow = false;
    });
  }

  public setBoardHintsVisible(visible: boolean): void {
    this.boardHintsVisible = visible;
    for (const mesh of this.activeHighlights) {
      const kind = mesh.userData.kind as HighlightKind | undefined;
      if (kind === 'move' || kind === 'capture') {
        mesh.visible = visible;
      }
    }
  }

  public setReflectionsQuality(highClearcoat: boolean): void {
    this.mats.lightTile.clearcoat = highClearcoat ? 0.14 : 0;
    this.mats.darkTile.clearcoat = highClearcoat ? 0.24 : 0;
  }

  private buildHighlightPool(): void {
    const ringGeo = new THREE.RingGeometry(SQUARE_SIZE * 0.34, SQUARE_SIZE * 0.46, 32);
    ringGeo.rotateX(-Math.PI / 2);

    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const sq = indicesToSquare(file, rank);
        const ring = new THREE.Mesh(ringGeo, this.highlightMaterials.move);
        const pos = squareToWorld(sq);
        ring.position.set(pos.x, 0.012, pos.z);
        ring.visible = false;
        ring.raycast = NOOP_RAYCAST;
        this.group.add(ring);
        this.highlightMeshes.set(sq, ring);
      }
    }
  }

  private buildAnalysisArrows(): void {
    this.arrowGroup.name = 'analysisArrows';
    const colors = [0x4ee6a2, 0x5ec2e6];
    const opacities = [0.84, 0.62];
    const widths = [0.14, 0.10];
    for (let i = 0; i < 2; i++) {
      // Unit arrow in XZ plane pointing along +X (length 1.0, scaled per move).
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i],
        transparent: true,
        opacity: opacities[i],
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      mesh.visible = false;
      mesh.userData.shaftWidth = widths[i];
      mesh.renderOrder = 6 + (1 - i);
      this.arrowGroup.add(mesh);
      this.arrowMeshes.push(mesh);
      this.arrowMaterials.push(mat);
    }
    this.group.add(this.arrowGroup);
  }

  /** Draw up to 2 flat analysis arrows (best = emerald, second = cyan) over the 3D board. */
  public setAnalysisArrows(arrows: readonly { from: string; to: string }[]): void {
    for (let i = 0; i < this.arrowMeshes.length; i++) {
      const mesh = this.arrowMeshes[i];
      const item = arrows[i];
      if (!item || item.from === item.to) {
        mesh.visible = false;
        continue;
      }
      const a = squareToWorld(item.from);
      const b = squareToWorld(item.to);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) {
        mesh.visible = false;
        continue;
      }
      const w = (mesh.userData.shaftWidth as number) || 0.12;
      const hw = w * 0.5;
      const headW = w * 2.15;
      const headLen = Math.min(0.46, len * 0.42);
      const start = 0.22;
      const end = len - 0.18;
      const shaftEnd = Math.max(start + 0.05, end - headLen);
      const shape = new THREE.Shape();
      shape.moveTo(start, -hw);
      shape.lineTo(shaftEnd, -hw);
      shape.lineTo(shaftEnd, -headW * 0.5);
      shape.lineTo(end, 0);
      shape.lineTo(shaftEnd, headW * 0.5);
      shape.lineTo(shaftEnd, hw);
      shape.lineTo(start, hw);
      shape.closePath();
      mesh.geometry.dispose();
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      mesh.geometry = geo;
      mesh.position.set(a.x, 0.065 + (i === 0 ? 0.008 : 0), a.z);
      mesh.rotation.set(0, Math.atan2(-dz, dx), 0);
      mesh.visible = true;
    }
  }

  public clearAnalysisArrows(): void {
    for (const mesh of this.arrowMeshes) mesh.visible = false;
  }

  public clearHighlights(): void {
    for (const mesh of this.activeHighlights) {
      mesh.visible = false;
      mesh.userData.kind = undefined;
    }
    this.activeHighlights.length = 0;
  }

  public setHighlight(square: string, kind: HighlightKind): void {
    const mesh = this.highlightMeshes.get(square);
    if (!mesh) return;
    const shouldShow = this.boardHintsVisible || (kind !== 'move' && kind !== 'capture');
    mesh.visible = shouldShow;
    mesh.userData.kind = kind;
    mesh.material = this.highlightMaterials[kind];
    if (!this.activeHighlights.includes(mesh)) {
      this.activeHighlights.push(mesh);
    }

    switch (kind) {
      case 'selected':
        mesh.scale.setScalar(1.04);
        break;
      case 'move':
        mesh.scale.setScalar(0.72);
        break;
      case 'capture':
        mesh.scale.setScalar(1.04);
        break;
      case 'check':
        mesh.scale.setScalar(1.1);
        break;
      case 'last':
        mesh.scale.setScalar(0.95);
        break;
      case 'premove':
        mesh.scale.setScalar(0.88);
        break;
    }
  }

  public update(elapsed: number): void {
    for (let i = 0; i < this.torches.length; i++) {
      const t = this.torches[i];
      const n =
        Math.sin(elapsed * 7.3 + t.phase) * 0.14 +
        Math.sin(elapsed * 13.7 + t.phase * 2.1) * 0.08;
      t.light.intensity = t.baseIntensity + n * 1.8;
      t.flame.scale.set(1 + n * 0.3, 1 + n * 0.7, 1 + n * 0.3);
      t.flame.rotation.y = elapsed * 2.5 + t.phase;
    }

    // Iterate only active highlights (max ~30) instead of all 64 every frame
    for (let i = 0; i < this.activeHighlights.length; i++) {
      const mesh = this.activeHighlights[i];
      if (!mesh.visible) continue;
      const kind = mesh.userData.kind as HighlightKind | undefined;
      if (kind === 'capture' || kind === 'check') {
        const pulse = 1 + Math.sin(elapsed * 6.5) * 0.07;
        mesh.scale.setScalar((kind === 'check' ? 1.1 : 1.04) * pulse);
      } else if (kind === 'move') {
        mesh.rotation.y = elapsed * 0.8;
      }
    }
  }
}
