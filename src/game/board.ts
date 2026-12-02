import * as THREE from 'three';
import { BOARD_SIZE, SQUARE_SIZE, indicesToSquare, squareToWorld } from './types';
import { WizardMaterials } from './materials';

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
    this.buildChamberFloor();
    this.buildBoardBase();
    this.buildSquares();
    this.buildCornerBraziers();
    this.buildHighlightPool();
  }

  private buildChamberFloor(): void {
    const floorGeo = new THREE.CylinderGeometry(24, 24, 0.5, 48);
    const floor = new THREE.Mesh(floorGeo, this.mats.floorStone);
    floor.position.y = -0.75;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Subtle stone dais ring under the chessboard
    const daisGeo = new THREE.BoxGeometry(BOARD_SIZE + 2.6, 0.35, BOARD_SIZE + 2.6);
    const dais = new THREE.Mesh(daisGeo, this.mats.boardFrame);
    dais.position.y = -0.35;
    dais.receiveShadow = true;
    dais.castShadow = true;
    this.group.add(dais);
  }

  private buildBoardBase(): void {
    const outer = BOARD_SIZE + 1.1;
    const frameGeo = new THREE.BoxGeometry(outer, 0.3, outer);
    const frame = new THREE.Mesh(frameGeo, this.mats.boardFrame);
    frame.position.y = -0.16;
    frame.receiveShadow = true;
    frame.castShadow = true;
    this.group.add(frame);

    // Brass / gold inner trim border around the 64 squares
    const trimThick = 0.09;
    const trimGeoH = new THREE.BoxGeometry(BOARD_SIZE + trimThick * 2, 0.06, trimThick);
    const trimGeoV = new THREE.BoxGeometry(trimThick, 0.06, BOARD_SIZE);

    const north = new THREE.Mesh(trimGeoH, this.mats.goldMetal);
    north.position.set(0, 0.01, -(BOARD_SIZE / 2 + trimThick / 2));
    const south = north.clone();
    south.position.z = BOARD_SIZE / 2 + trimThick / 2;

    const west = new THREE.Mesh(trimGeoV, this.mats.goldMetal);
    west.position.set(-(BOARD_SIZE / 2 + trimThick / 2), 0.01, 0);
    const east = west.clone();
    east.position.x = BOARD_SIZE / 2 + trimThick / 2;

    this.group.add(north, south, west, east);
  }

  private buildSquares(): void {
    const tileGeo = new THREE.BoxGeometry(SQUARE_SIZE * 0.945, 0.08, SQUARE_SIZE * 0.945);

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
    const offset = BOARD_SIZE / 2 + 0.85;
    const corners: [number, number][] = [
      [-offset, -offset],
      [offset, -offset],
      [-offset, offset],
      [offset, offset],
    ];

    const pillarGeo = new THREE.CylinderGeometry(0.24, 0.34, 1.35, 8);
    const bowlGeo = new THREE.CylinderGeometry(0.36, 0.16, 0.28, 8);
    const flameGeo = new THREE.ConeGeometry(0.18, 0.52, 7);

    corners.forEach(([cx, cz], idx) => {
      const pillar = new THREE.Mesh(pillarGeo, this.mats.boardFrame);
      pillar.position.set(cx, 0.45, cz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;

      const bowl = new THREE.Mesh(bowlGeo, this.mats.bronzeMetal);
      bowl.position.set(cx, 1.2, cz);
      bowl.castShadow = true;

      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xffaa3b,
        transparent: true,
        opacity: 0.9,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(cx, 1.52, cz);

      const light = new THREE.PointLight(0xff8e36, 4.2, 13, 1.6);
      light.position.set(cx, 1.85, cz);
      // Only cast shadows from two diagonal torches to stay super fast at 60fps
      if (idx === 0 || idx === 3) {
        light.castShadow = true;
        light.shadow.mapSize.set(512, 512);
        light.shadow.bias = -0.002;
      }

      this.group.add(pillar, bowl, flame, light);
      this.torches.push({
        light,
        flame,
        baseIntensity: 4.2,
        phase: idx * 1.7,
      });
    });
  }

  private buildHighlightPool(): void {
    const ringGeo = new THREE.RingGeometry(SQUARE_SIZE * 0.28, SQUARE_SIZE * 0.43, 32);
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
        mat.opacity = 0.85;
        mesh.scale.setScalar(1.06);
        break;
      case 'move':
        mat.color.setHex(0x4fd1a5);
        mat.opacity = 0.65;
        mesh.scale.setScalar(0.68);
        break;
      case 'capture':
        mat.color.setHex(0xff4242);
        mat.opacity = 0.9;
        mesh.scale.setScalar(1.05);
        break;
      case 'check':
        mat.color.setHex(0xff2222);
        mat.opacity = 0.95;
        mesh.scale.setScalar(1.12);
        break;
      case 'last':
        mat.color.setHex(0x7ca2ff);
        mat.opacity = 0.35;
        mesh.scale.setScalar(0.95);
        break;
    }
  }

  public update(elapsed: number): void {
    // Flicker torch flames
    for (const t of this.torches) {
      const n =
        Math.sin(elapsed * 7.3 + t.phase) * 0.14 +
        Math.sin(elapsed * 13.7 + t.phase * 2.1) * 0.08;
      t.light.intensity = t.baseIntensity + n * 2.2;
      t.flame.scale.set(1 + n * 0.3, 1 + n * 0.7, 1 + n * 0.3);
      t.flame.rotation.y = elapsed * 2.5 + t.phase;
    }

    // Pulse active highlights
    this.highlightMeshes.forEach((mesh) => {
      if (!mesh.visible) return;
      const kind = mesh.userData.kind as HighlightKind | undefined;
      if (kind === 'capture' || kind === 'check') {
        const pulse = 1 + Math.sin(elapsed * 6.5) * 0.07;
        mesh.scale.setScalar((kind === 'check' ? 1.12 : 1.05) * pulse);
      } else if (kind === 'move') {
        mesh.rotation.y = elapsed * 0.8;
      }
    });
  }
}
