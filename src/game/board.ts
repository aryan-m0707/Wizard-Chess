import * as THREE from 'three';
import { WizardMaterials } from './materials';
import { BOARD_SIZE, SQUARE_SIZE, indicesToSquare, squareToWorld } from './types';

export type HighlightKind = 'selected' | 'move' | 'capture' | 'check' | 'last';

interface TorchItem {
  light: THREE.PointLight;
  flame: THREE.Mesh;
  baseIntensity: number;
  phase: number;
}

export class WizardBoard {
  public readonly group = new THREE.Group();
  public readonly squareMeshes = new Map<string, THREE.Mesh>();
  public readonly hitMeshes: THREE.Mesh[] = [];
  private readonly highlightMeshes = new Map<string, THREE.Mesh>();
  private readonly torches: TorchItem[] = [];

  constructor(private readonly mats: WizardMaterials) {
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
    this.group.add(floor);

    // Stone dais under the chessboard
    const daisGeo = new THREE.BoxGeometry(BOARD_SIZE + 3.4, 0.34, BOARD_SIZE + 3.4);
    const dais = new THREE.Mesh(daisGeo, this.mats.boardFrame);
    dais.position.y = -0.4;
    dais.receiveShadow = true;
    dais.castShadow = true;
    this.group.add(dais);

    // Gothic perimeter colonnade pillars & stone hall backdrop
    const pillarR = 13.5;
    const baseGeo = new THREE.CylinderGeometry(0.95, 1.15, 0.9, 8);
    const shaftGeo = new THREE.CylinderGeometry(0.68, 0.78, 9.5, 12);
    const capGeo = new THREE.CylinderGeometry(1.08, 0.74, 0.75, 8);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.31;
      const px = Math.cos(a) * pillarR;
      const pz = Math.sin(a) * pillarR;

      const base = new THREE.Mesh(baseGeo, this.mats.cathedralStone);
      base.position.set(px, -0.15, pz);
      const shaft = new THREE.Mesh(shaftGeo, this.mats.cathedralStone);
      shaft.position.set(px, 4.9, pz);
      const cap = new THREE.Mesh(capGeo, this.mats.cathedralStone);
      cap.position.set(px, 9.8, pz);
      base.receiveShadow = true;
      shaft.receiveShadow = true;
      this.group.add(base, shaft, cap);
    }

    // Subtle gothic outer chamber wall ring (for warm ambient depth without pitch-black void)
    const wallGeo = new THREE.CylinderGeometry(21, 21, 13, 24, 1, true);
    const wallMat = this.mats.cathedralStone.clone();
    wallMat.side = THREE.BackSide;
    wallMat.color.setHex(0x887968);
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.y = 5.4;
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
    this.group.add(runeApron);

    // Polished gold inner border frame around the 64 squares
    const trimThick = 0.1;
    const trimGeoH = new THREE.BoxGeometry(BOARD_SIZE + trimThick * 2, 0.065, trimThick);
    const trimGeoV = new THREE.BoxGeometry(trimThick, 0.065, BOARD_SIZE);

    const north = new THREE.Mesh(trimGeoH, this.mats.goldMetal);
    north.position.set(0, 0.008, -(BOARD_SIZE / 2 + trimThick / 2));
    const south = north.clone();
    south.position.z = BOARD_SIZE / 2 + trimThick / 2;

    const west = new THREE.Mesh(trimGeoV, this.mats.goldMetal);
    west.position.set(-(BOARD_SIZE / 2 + trimThick / 2), 0.008, 0);
    const east = west.clone();
    east.position.x = BOARD_SIZE / 2 + trimThick / 2;

    this.group.add(north, south, west, east);
  }

  private buildSquares(): void {
    const tileGeo = new THREE.BoxGeometry(SQUARE_SIZE * 0.96, 0.08, SQUARE_SIZE * 0.96);

    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const sq = indicesToSquare(file, rank);
        const isLight = (file + rank) % 2 === 1;
        const mat = isLight ? this.mats.lightTile : this.mats.darkTile;
        const mesh = new THREE.Mesh(tileGeo, mat);
        const pos = squareToWorld(sq);
        mesh.position.set(pos.x, -0.04, pos.z);
        mesh.receiveShadow = true;
        mesh.userData = { square: sq };
        this.group.add(mesh);
        this.squareMeshes.set(sq, mesh);
        this.hitMeshes.push(mesh);
      }
    }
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

    corners.forEach(([cx, cz], idx) => {
      const pillar = new THREE.Mesh(pillarGeo, this.mats.boardFrame);
      pillar.position.set(cx, 0.42, cz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;

      const bowl = new THREE.Mesh(bowlGeo, this.mats.bronzeMetal);
      bowl.position.set(cx, 1.15, cz);
      bowl.castShadow = true;

      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xffaa3b,
        transparent: true,
        opacity: 0.9,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(cx, 1.44, cz);

      const light = new THREE.PointLight(0xff9848, 1.75, 9.5, 2.0);
      light.position.set(cx, 2.02, cz);
      // Keep cubemap shadows off by default so Intel Iris Xe avoids 12 extra shadow passes per frame
      light.castShadow = false;

      this.group.add(pillar, bowl, flame, light);
      this.torches.push({
        light,
        flame,
        baseIntensity: 1.75,
        phase: idx * 1.7,
      });
    });
  }

  public setTorchShadowsEnabled(_enabled: boolean): void {
    // Directional moonLight handles crisp board shadows; keep torch cubemaps disabled for 60 FPS target
    this.torches.forEach((t) => {
      t.light.castShadow = false;
    });
  }

  private buildHighlightPool(): void {
    const ringGeo = new THREE.RingGeometry(SQUARE_SIZE * 0.34, SQUARE_SIZE * 0.46, 32);
    ringGeo.rotateX(-Math.PI / 2);

    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const sq = indicesToSquare(file, rank);
        const mat = new THREE.MeshBasicMaterial({
          color: 0x4fd1a5,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(ringGeo, mat);
        const pos = squareToWorld(sq);
        ring.position.set(pos.x, 0.012, pos.z);
        ring.visible = false;
        ring.raycast = () => {};
        this.group.add(ring);
        this.highlightMeshes.set(sq, ring);
      }
    }
  }

  public clearHighlights(): void {
    this.highlightMeshes.forEach((mesh) => {
      mesh.visible = false;
      mesh.userData.kind = undefined;
    });
  }

  public setHighlight(square: string, kind: HighlightKind): void {
    const mesh = this.highlightMeshes.get(square);
    if (!mesh) return;
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mesh.visible = true;
    mesh.userData.kind = kind;

    switch (kind) {
      case 'selected':
        mat.color.setHex(0xffd269);
        mat.opacity = 0.88;
        mesh.scale.setScalar(1.04);
        break;
      case 'move':
        mat.color.setHex(0x4fd1a5);
        mat.opacity = 0.72;
        mesh.scale.setScalar(0.72);
        break;
      case 'capture':
        mat.color.setHex(0xff4242);
        mat.opacity = 0.92;
        mesh.scale.setScalar(1.04);
        break;
      case 'check':
        mat.color.setHex(0xff2222);
        mat.opacity = 0.95;
        mesh.scale.setScalar(1.1);
        break;
      case 'last':
        mat.color.setHex(0x7ca2ff);
        mat.opacity = 0.36;
        mesh.scale.setScalar(0.95);
        break;
    }
  }

  public update(elapsed: number): void {
    for (const t of this.torches) {
      const n =
        Math.sin(elapsed * 7.3 + t.phase) * 0.14 +
        Math.sin(elapsed * 13.7 + t.phase * 2.1) * 0.08;
      t.light.intensity = t.baseIntensity + n * 1.8;
      t.flame.scale.set(1 + n * 0.3, 1 + n * 0.7, 1 + n * 0.3);
      t.flame.rotation.y = elapsed * 2.5 + t.phase;
    }

    this.highlightMeshes.forEach((mesh) => {
      if (!mesh.visible) return;
      const kind = mesh.userData.kind as HighlightKind | undefined;
      if (kind === 'capture' || kind === 'check') {
        const pulse = 1 + Math.sin(elapsed * 6.5) * 0.07;
        mesh.scale.setScalar((kind === 'check' ? 1.1 : 1.04) * pulse);
      } else if (kind === 'move') {
        mesh.rotation.y = elapsed * 0.8;
      }
    });
  }
}
