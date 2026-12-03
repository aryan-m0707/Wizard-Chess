import * as THREE from 'three';

export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';
export type GameMode = 'ai' | 'local';

export const SQUARE_SIZE = 1.2;
export const BOARD_SIZE = SQUARE_SIZE * 8;

/**
 * Convert algebraic square (e.g. 'e4') to 3D world coordinates centered at board origin.
 */
export function squareToWorld(square: string): THREE.Vector3 {
  const file = square.charCodeAt(0) - 'a'.charCodeAt(0); // 0..7
  const rank = parseInt(square[1], 10) - 1; // 0..7
  const x = (file - 3.5) * SQUARE_SIZE;
  const z = (3.5 - rank) * SQUARE_SIZE;
  return new THREE.Vector3(x, 0, z);
}

/**
 * Convert file (0..7) and rank (0..7) to algebraic square string.
 */
export function indicesToSquare(file: number, rank: number): string {
  return String.fromCharCode('a'.charCodeAt(0) + file) + String(rank + 1);
}

export const PIECE_NAMES: Record<PieceType, string> = {
  p: 'Pawn Sentinel',
  r: 'Bastion Rook',
  n: 'Warhorse Knight',
  b: 'Arcane Bishop',
  q: 'Sovereign Queen',
  k: 'Grand King',
};

export const PIECE_GLYPHS: Record<PieceColor, Record<PieceType, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const ATTACK_TITLES: Record<PieceType, string> = {
  p: 'Dual-Blade Cross Cleave',
  n: 'Heroic Leap & Trample Slam',
  r: 'Fortress Shield Bash & Slam',
  b: 'Arcane Lightning Smite',
  q: 'Celestial Vortex Judgment',
  k: 'Royal 180° Crushing Spin',
};

export type PieceAnimState =
  | 'idle'
  | 'selected'
  | 'moving'
  | 'attacking'
  | 'hit'
  | 'casting'
  | 'defeat'
  | 'victory';

export interface PieceRig {
  root: THREE.Group;
  body: THREE.Group;
  torso?: THREE.Object3D;
  pedestal?: THREE.Object3D;
  head?: THREE.Group;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  // Knight-specific steed joints
  steed?: THREE.Group;
  frontLeftLeg?: THREE.Object3D;
  frontRightLeg?: THREE.Object3D;
  backLeftLeg?: THREE.Object3D;
  backRightLeg?: THREE.Object3D;
  steedNeck?: THREE.Object3D;
  // Weapon tip / staff crystal for VFX origin
  effectOrigin?: THREE.Object3D;
  // Dual-sword Pawn attachment & sockets
  swordL?: THREE.Object3D;
  swordR?: THREE.Object3D;
  sheathSocketL?: THREE.Object3D;
  sheathSocketR?: THREE.Object3D;
  handSocketL?: THREE.Object3D;
  handSocketR?: THREE.Object3D;
  // Queen majestic celestial staff parts & King crown orb
  staffCrystal?: THREE.Object3D;
  staffRingA?: THREE.Object3D;
  staffRingB?: THREE.Object3D;
  kingSword?: THREE.Object3D;
  crownOrb?: THREE.Object3D;
  crownRing?: THREE.Object3D;
  // Emissive meshes for subtle magic pulse
  glowMeshes?: THREE.Mesh[];
  // Stored rest transforms to reset cleanly after animations
  restPoses: Map<THREE.Object3D, { pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3 }>;
  color: PieceColor;
  type: PieceType;
  square: string;
  baseHeight: number;
  idlePhase: number;
  animState: PieceAnimState;
  isInstanced?: boolean;
}
