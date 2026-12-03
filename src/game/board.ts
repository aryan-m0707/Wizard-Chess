import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WizardMaterials } from './materials';
import { BOARD_SIZE, SQUARE_SIZE, indicesToSquare, squareToWorld } from './types';

export type HighlightKind = 'selected' | 'move' | 'capture' | 'check' | 'last';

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
  private readonly torches: TorchItem[] = [];
  private boardHintsVisible = true;

  constructor(private readonly mats: WizardMaterials) {
    this.highlightMaterials = {
      selected: new THREE.MeshBasicMaterial({ color: 0xffd269, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }),
      move: new THREE.MeshBasicMaterial({ color: 0x4fd1a5, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
      capture: new THREE.MeshBasicMaterial({ color: 0xff4242, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }),
      check: new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
      last: new THREE.MeshBasicMaterial({ color: 0x7ca2ff, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false }),
    };
    this.buildCathedralHall();
    this.buildBoardBase();
    this.buildSquares();
    this.buildCornerBraziers();
    this.buildHighlightPool();
  }

  private buildCathedralHall(): void {
    // Flagstone cathedral chamber floor
    const floorGeo = new THREE.CylinderGeometry(28, 28, 0.5, 48);
    const floor = new THREE.Mesh(floorGeo, this.mats.floorStone);
    floor.position.y = -0.82;
    floor.receiveShadow = true;
    floor.raycast = NOOP_RAYCAST;
    this.group.add(floor);

    // Stone dais under the chessboard
    const daisGeo = new THREE.BoxGeometry(BOARD_SIZE + 3.4, 0.34, BOARD_SIZE + 3.4);
    const dais = new THREE.Mesh(daisGeo, this.mats.boardFrame);
    dais.position.y = -0.4;
    dais.receiveShadow = true;
    dais.castShadow = true;
    dais.raycast = NOOP_RAYCAST;
    this.group.add(dais);

    // Gothic perimeter colonnade pillars batched into 3 InstancedMeshes (3 draw calls instead of 30)
    const pillarR = 13.5;
    const pillarCount = 10;
    const baseGeo = new THREE.CylinderGeometry(0.95, 1.15, 0.9, 8);
    const shaftGeo = new THREE.CylinderGeometry(0.68, 0.78, 9.5, 12);
    const capGeo = new THREE.CylinderGeometry(1.08, 0.74, 0.75, 8);

    const bases = new THREE.InstancedMesh(baseGeo, this.mats.cathedralStone, pillarCount);
    const shafts = new THREE.InstancedMesh(shaftGeo, this.mats.cathedralStone, pillarCount);
    const caps = new THREE.InstancedMesh(capGeo, this.mats.cathedralStone, pillarCount);
    bases.receiveShadow = true;
    shafts.receiveShadow = true;
    bases.raycast = NOOP_RAYCAST;
    shafts.raycast = NOOP_RAYCAST;
    caps.raycast = NOOP_RAYCAST;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < pillarCount; i++) {
      const a = (i / pillarCount) * Math.PI * 2 + 0.31;
      const px = Math.cos(a) * pillarR;
      const pz = Math.sin(a) * pillarR;

      dummy.position.set(px, -0.15, pz);
      dummy.updateMatrix();
      bases.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 4.9, pz);
      dummy.updateMatrix();
      shafts.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 9.8, pz);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    bases.instanceMatrix.needsUpdate = true;
    shafts.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    this.group.add(bases, shafts, caps);

    // Subtle gothic outer chamber wall ring (for warm ambient depth without pitch-black void)
    const wallGeo = new THREE.CylinderGeometry(21, 21, 13, 24, 1, true);
    const wallMat = this.mats.cathedralStone.clone();
    wallMat.side = THREE.BackSide;
    wallMat.color.setHex(0x887968);
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.y = 5.4;
    wall.raycast = NOOP_RAYCAST;
    this.group.add(wall);
  }

  private buildBoardBase(): void {
    // Obsidian & Gold Arcane Rune Board Apron
    const runeApronSize = BOARD_SIZE + 2.35;
    const runeGeo = new THREE.BoxGeometry(runeApronSize, 0.24, runeApronSize);
    const runeMats = [
      this.mats.boardFrame,
      this.mats.boardFrame,
      this.mats.runeBorder,
      this.mats.boardFrame,
      this.mats.boardFrame,
      this.mats.boardFrame,
    ];
    const runeApron = new THREE.Mesh(runeGeo, runeMats);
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
    const x = hit.point.x;
    const z = hit.point.z;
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
