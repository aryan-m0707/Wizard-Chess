import * as THREE from 'three';
import { pieceAssets } from './assetLoader';
import { WizardMaterials } from './materials';
import { PieceColor, PieceRig, PieceType } from './types';

const NOOP_RAYCAST = () => {};
const SHARED_HITBOX_GEO = new THREE.CylinderGeometry(0.35, 0.38, 1, 10);
// Mesh.raycast ignores material visibility. Skip the color pass entirely.
const SHARED_HITBOX_MAT = new THREE.MeshBasicMaterial({
  visible: false,
  transparent: true,
  opacity: 0,
  colorWrite: false,
  depthWrite: false,
});

function computeIdlePhase(square: string): number {
  const f = square.charCodeAt(0) - 97;
  const r = parseInt(square[1] || '1', 10) - 1;
  return f * 0.77 + r * 1.43;
}

function enableShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh) {
      const mat = m.material as THREE.MeshStandardMaterial;
      const isGlow =
        mat &&
        typeof mat.emissiveIntensity === 'number' &&
        mat.emissiveIntensity > 0 &&
        mat.emissive &&
        mat.emissive.getHex() > 0;
      m.castShadow = !isGlow;
      m.receiveShadow = true;
    }
  });
}

export function setPieceInstancedMode(rig: PieceRig, instanced: boolean): void {
  rig.isInstanced = instanced;
  rig.body.traverse((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh || m.userData.isHitbox) return;
    m.visible = !instanced;
  });
}

/**
 * Creates the iconic Harry Potter Wizard's Chess octagonal colonnade pedestal:
 * stepped octagonal base + 8 carved stone pillars + octagonal gallery top.
 */
function makeColonnadeBase(stone: THREE.Material, trim: THREE.Material, radius = 0.44): THREE.Group {
  const g = new THREE.Group();

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius, 0.07, 8), stone);
  lower.position.y = 0.035;
  const step = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.84, radius * 0.92, 0.05, 8), trim);
  step.position.y = 0.095;
  g.add(lower, step);

  // 8 miniature colonnade pillars
  const pillarGeo = new THREE.CylinderGeometry(radius * 0.075, radius * 0.09, 0.14, 8);
  const ringR = radius * 0.72;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const p = new THREE.Mesh(pillarGeo, stone);
    p.position.set(Math.cos(a) * ringR, 0.185, Math.sin(a) * ringR);
    g.add(p);
  }

  // Inner core shadow column so pedestal looks solid from afar
  const core = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.46, radius * 0.5, 0.13, 8), stone);
  core.position.y = 0.185;
  g.add(core);

  const topPlate = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.82, 0.06, 8), stone);
  topPlate.position.y = 0.275;
  const topRim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius * 0.88, 0.02, 8), trim);
  topRim.position.y = 0.305;
  g.add(topPlate, topRim);

  return g;
}

/**
 * Extrudes a classic curved medieval heater/kite shield with a raised cross emblem.
 */
function makeHeaterShield(
  width: number,
  height: number,
  stone: THREE.Material,
  trim: THREE.Material
): THREE.Group {
  const shape = new THREE.Shape();
  const hw = width / 2;
  shape.moveTo(-hw, height * 0.45);
  shape.quadraticCurveTo(0, height * 0.56, hw, height * 0.45);
  shape.lineTo(hw * 0.94, height * 0.05);
  shape.quadraticCurveTo(hw * 0.65, -height * 0.36, 0, -height * 0.55);
  shape.quadraticCurveTo(-hw * 0.65, -height * 0.36, -hw * 0.94, height * 0.05);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.014,
    bevelThickness: 0.014,
  });
  geo.center();

  const group = new THREE.Group();
  const body = new THREE.Mesh(geo, stone);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(width * 0.15, height * 0.82, 0.075), trim);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, height * 0.14, 0.075), trim);
  crossH.position.y = height * 0.14;
  group.add(body, crossV, crossH);
  return group;
}

/**
 * Sculpted LatheGeometry pleated cloak / robe with fluted folds around circumference.
 */
function makePleatedRobe(
  topR: number,
  botR: number,
  height: number,
  stone: THREE.Material,
  trim: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(botR * 1.05, 0),
    new THREE.Vector2(botR, 0.05),
    new THREE.Vector2(THREE.MathUtils.lerp(botR, topR, 0.45), height * 0.45),
    new THREE.Vector2(THREE.MathUtils.lerp(botR, topR, 0.85), height * 0.85),
    new THREE.Vector2(topR, height),
  ];
  const robeGeo = new THREE.LatheGeometry(pts, 20);
  // Modulate vertices radially for carved fabric pleats
  const pos = robeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.01 && y < height * 0.92) {
      const a = Math.atan2(z, x);
      const pleat = 1 + Math.sin(a * 10) * 0.055 * (1 - y / height);
      pos.setX(i, x * pleat);
      pos.setZ(i, z * pleat);
    }
  }
  robeGeo.computeVertexNormals();
  const robe = new THREE.Mesh(robeGeo, stone);
  g.add(robe);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(topR * 1.08, topR * 1.1, 0.055, 16), trim);
  belt.position.y = height * 0.88;
  g.add(belt);
  return g;
}

/**
 * Sculpted medieval longsword or greatsword.
 */
function makeSword(length: number, bladeW: number, mat: THREE.Material, glowMat?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, length * 0.22, 8), mat);
  grip.position.y = -length * 0.11;
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), mat);
  pommel.position.y = -length * 0.23;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(bladeW * 3.4, 0.036, 0.045), mat);
  guard.position.y = 0;

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-bladeW / 2, 0);
  bladeShape.lineTo(bladeW / 2, 0);
  bladeShape.lineTo(bladeW * 0.36, length * 0.72);
  bladeShape.lineTo(0, length * 0.88);
  bladeShape.lineTo(-bladeW * 0.36, length * 0.72);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 1,
  });
  bladeGeo.translate(0, 0, -0.01);
  const blade = new THREE.Mesh(bladeGeo, mat);
  g.add(grip, pommel, guard, blade);

  if (glowMat) {
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(bladeW * 0.26, length * 0.6, 0.042), glowMat);
    fuller.position.y = length * 0.36;
    g.add(fuller);
  }
  return g;
}

function makeLimbPivot(
  x: number,
  y: number,
  z: number,
  radius: number,
  length: number,
  mat: THREE.Material,
  bootMat?: THREE.Material
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const limb = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.04, length - radius * 2), 6, 10), mat);
  limb.position.y = -length / 2;
  pivot.add(limb);

  if (bootMat) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(radius * 2.2, 0.06, radius * 2.8), bootMat);
    boot.position.set(0, -length + 0.03, radius * 0.45);
    pivot.add(boot);
  }
  return pivot;
}

function snapshotRestPoses(rig: PieceRig): void {
  rig.root.traverse((obj) => {
    rig.restPoses.set(obj, {
      pos: obj.position.clone(),
      rot: obj.rotation.clone(),
      scale: obj.scale.clone(),
    });
  });
}

export function resetRestPoses(rig: PieceRig, keepRootTransform = true): void {
  rig.restPoses.forEach((pose, obj) => {
    if (keepRootTransform && obj === rig.root) return;
    obj.position.copy(pose.pos);
    obj.rotation.copy(pose.rot);
    obj.scale.copy(pose.scale);
  });
}

export function createWizardPiece(
  type: PieceType,
  color: PieceColor,
  square: string,
  mats: WizardMaterials,
  useInstancing = false
): PieceRig {
  const stone = color === 'w' ? mats.whiteStone : mats.blackStone;
  const brick = color === 'w' ? mats.whiteBrick : mats.blackBrick;
  const trim = color === 'w' ? mats.whiteTrim : mats.blackTrim;
  const glow = color === 'w' ? mats.whiteAccentGlow : mats.blackAccentGlow;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const rig: PieceRig = {
    root,
    body,
    restPoses: new Map(),
    color,
    type,
    square,
    baseHeight: 1.5,
    idlePhase: computeIdlePhase(square),
    animState: 'idle',
    glowMeshes: [],
  };

  const cachedClone = pieceAssets.clonePieceScene(color, type);
  if (cachedClone) {
    const glScene = cachedClone.scene;
    rig.baseHeight = cachedClone.height;
    body.add(glScene);

    // Bind articulated statue nodes exported from Blender
    rig.pedestal = glScene.getObjectByName('Pedestal') ?? undefined;
    rig.torso = glScene.getObjectByName('Body') ?? undefined;
    const headObj = glScene.getObjectByName('Head');
    if (headObj) rig.head = headObj as THREE.Group;
    rig.leftArm = glScene.getObjectByName('LeftArm') ?? undefined;
    rig.rightArm = glScene.getObjectByName('RightArm') ?? undefined;
    const steedObj = glScene.getObjectByName('Steed');
    if (steedObj) rig.steed = steedObj as THREE.Group;
    rig.steedNeck = glScene.getObjectByName('SteedNeck') ?? undefined;
    rig.frontLeftLeg = glScene.getObjectByName('FrontLeftLeg') ?? undefined;
    rig.frontRightLeg = glScene.getObjectByName('FrontRightLeg') ?? undefined;
    rig.backLeftLeg = glScene.getObjectByName('BackLeftLeg') ?? undefined;
    rig.backRightLeg = glScene.getObjectByName('BackRightLeg') ?? undefined;
    rig.effectOrigin = glScene.getObjectByName('EffectOrigin') ?? undefined;

    // Dual-sword Pawn sockets & weapons
    rig.swordL = glScene.getObjectByName('SwordL') ?? undefined;
    rig.swordR = glScene.getObjectByName('SwordR') ?? undefined;
    rig.sheathSocketL = glScene.getObjectByName('SheathSocketL') ?? undefined;
    rig.sheathSocketR = glScene.getObjectByName('SheathSocketR') ?? undefined;
    rig.handSocketL = glScene.getObjectByName('HandSocketL') ?? undefined;
    rig.handSocketR = glScene.getObjectByName('HandSocketR') ?? undefined;

    // Queen celestial staff crystal & rotating rings + King crown orb & greatsword
    rig.staffCrystal = glScene.getObjectByName('QueenCrystal') ?? undefined;
    rig.staffRingA = glScene.getObjectByName('QueenStaffRingA') ?? undefined;
    rig.staffRingB = glScene.getObjectByName('QueenStaffRingB') ?? undefined;
    rig.kingSword = glScene.getObjectByName('KingGreatsword') ?? undefined;
    rig.crownOrb = glScene.getObjectByName('KingCrownOrb') ?? undefined;
    rig.crownRing = glScene.getObjectByName('KingCrownRingA') ?? undefined;

    // Disable per-triangle raycasting on high-poly visual meshes (use simplified hitbox cylinder!)
    glScene.traverse((child) => {
      const m = child as THREE.Mesh;
      if (!m.isMesh) return;
      m.raycast = NOOP_RAYCAST;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && mat.emissiveIntensity > 0 && mat.emissive && mat.emissive.getHex() > 0) {
        rig.glowMeshes?.push(m);
      }
    });
  } else {
    switch (type) {
      case 'p':
        buildPawn(rig, stone, trim, glow);
        break;
      case 'r':
        buildRook(rig, stone, brick, trim, glow);
        break;
      case 'n':
        buildKnight(rig, stone, trim, glow);
        break;
      case 'b':
        buildBishop(rig, stone, trim, glow);
        break;
      case 'q':
        buildQueen(rig, stone, trim, glow);
        break;
      case 'k':
        buildKing(rig, stone, trim, glow);
        break;
    }
  }

  // Face opponent side by default (+Z for black, -Z for white)
  root.rotation.y = color === 'w' ? Math.PI : 0;
  enableShadows(root);

  const canInstance = useInstancing && cachedClone !== null;
  if (canInstance) {
    setPieceInstancedMode(rig, true);
  }

  // Invisible raycast hit cylinder (reuses shared geometry & material across all 32 pieces)
  const hitH = Math.min(rig.baseHeight * 0.68, 1.25);
  const hitMesh = new THREE.Mesh(SHARED_HITBOX_GEO, SHARED_HITBOX_MAT);
  hitMesh.scale.set(1, hitH, 1);
  hitMesh.position.y = hitH / 2;
  hitMesh.castShadow = false;
  hitMesh.receiveShadow = false;
  hitMesh.userData.isHitbox = true;
  root.add(hitMesh);

  root.userData.rig = rig;
  snapshotRestPoses(rig);
  return rig;
}

/**
 * PAWN: Iconic crouching/kneeling kettle-helmed soldier with curved heater shield on its back
 * and hands resting on a short broadsword (matches the reference photo).
 */
function buildPawn(rig: PieceRig, stone: THREE.Material, trim: THREE.Material, glow: THREE.Material): void {
  rig.baseHeight = 1.1;
  rig.body.add(makeColonnadeBase(stone, trim, 0.39));

  // Kneeling armored legs
  const leftLeg = makeLimbPivot(-0.11, 0.44, -0.04, 0.065, 0.16, stone, trim);
  const rightLeg = makeLimbPivot(0.11, 0.44, -0.04, 0.065, 0.16, stone, trim);
  leftLeg.rotation.x = 0.55;
  rightLeg.rotation.x = 0.55;
  rig.body.add(leftLeg, rightLeg);
  rig.leftLeg = leftLeg;
  rig.rightLeg = rightLeg;

  // Hunched armored torso leaning forward
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.46, 0.02);
  torsoGroup.rotation.x = 0.48;
  rig.body.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.18, 6, 12), stone);
  torso.position.y = 0.14;
  const pauldrons = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.1, 10), trim);
  pauldrons.position.y = 0.24;
  torsoGroup.add(torso, pauldrons);

  // Kettle-helm Head
  const head = new THREE.Group();
  head.position.set(0, 0.35, 0.06);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), stone);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.03, 14), trim);
  brim.position.y = 0.03;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), stone);
  dome.position.y = 0.03;
  const visorGlow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.05), glow);
  visorGlow.position.set(0, -0.01, 0.1);
  head.add(skull, brim, dome, visorGlow);
  torsoGroup.add(head);
  rig.head = head;

  // Heater Shield strapped across the hunched back
  const backShield = makeHeaterShield(0.36, 0.42, stone, trim);
  backShield.position.set(0, 0.2, -0.2);
  backShield.rotation.x = -0.35;
  backShield.rotation.y = Math.PI;
  torsoGroup.add(backShield);

  // Left arm (shield/guard arm)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.18, 0.23, 0.06);
  const lMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.16, 6, 8), stone);
  lMesh.position.set(0.04, -0.1, 0.08);
  lMesh.rotation.x = -0.7;
  leftArm.add(lMesh);
  torsoGroup.add(leftArm);
  rig.leftArm = leftArm;

  // Right arm gripping planted short broadsword
  const rightArm = new THREE.Group();
  rightArm.position.set(0.18, 0.23, 0.06);
  const rMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.16, 6, 8), stone);
  rMesh.position.set(-0.04, -0.1, 0.08);
  rMesh.rotation.x = -0.7;
  const sword = makeSword(0.46, 0.055, trim, glow);
  sword.position.set(-0.08, -0.18, 0.18);
  sword.rotation.x = Math.PI * 0.85;
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.42, 0);
  sword.add(tip);
  rightArm.add(rMesh, sword);
  torsoGroup.add(rightArm);
  rig.rightArm = rightArm;
  rig.effectOrigin = tip;
}

/**
 * ROOK: Brick-carved stone watchtower with battlements and an armored knight bust
 * holding a longsword and tall embossed heater shield.
 */
function buildRook(
  rig: PieceRig,
  stone: THREE.Material,
  brick: THREE.Material,
  trim: THREE.Material,
  glow: THREE.Material
): void {
  rig.baseHeight = 1.65;
  rig.body.add(makeColonnadeBase(stone, trim, 0.46));

  // Hidden/stubby stone base stride legs inside lower skirt for walk bounce
  const leftLeg = makeLimbPivot(-0.14, 0.38, 0, 0.09, 0.1, stone);
  const rightLeg = makeLimbPivot(0.14, 0.38, 0, 0.09, 0.1, stone);
  rig.body.add(leftLeg, rightLeg);
  rig.leftLeg = leftLeg;
  rig.rightLeg = rightLeg;

  // Circular Brick Tower Shaft
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 0.72, 20), brick);
  tower.position.y = 0.67;
  const corbel = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.3, 0.12, 16), stone);
  corbel.position.y = 1.07;
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.025, 8, 20), trim);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 1.02;
  rig.body.add(tower, corbel, rimRing);

  // 8 Crenellated Battlements
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.09), i % 2 === 0 ? stone : trim);
    merlon.position.set(Math.cos(a) * 0.32, 1.18, Math.sin(a) * 0.32);
    merlon.rotation.y = -a + Math.PI / 2;
    rig.body.add(merlon);
  }

  // Watchtower Knight emerging from top of tower
  const knightTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.28, 10), stone);
  knightTorso.position.y = 1.24;
  rig.body.add(knightTorso);

  const head = new THREE.Group();
  head.position.set(0, 1.46, 0);
  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.18, 10), stone);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.08), glow);
  visor.position.set(0, 0.01, 0.09);
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.18), trim);
  crest.position.y = 0.11;
  head.add(helm, visor, crest);
  rig.body.add(head);
  rig.head = head;

  // Left Arm + Tall Heater Shield projecting out over the battlement
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.22, 1.32, 0.08);
  const shield = makeHeaterShield(0.34, 0.48, stone, trim);
  shield.position.set(-0.08, -0.1, 0.16);
  shield.rotation.y = -0.35;
  leftArm.add(shield);
  rig.body.add(leftArm);
  rig.leftArm = leftArm;

  // Right Arm wielding Siege Broadsword
  const rightArm = new THREE.Group();
  rightArm.position.set(0.22, 1.32, 0.04);
  const rArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.18, 6, 8), stone);
  rArmMesh.position.y = -0.09;
  const sword = makeSword(0.68, 0.065, trim, glow);
  sword.position.set(0.04, -0.15, 0.15);
  sword.rotation.x = Math.PI * 0.38;
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.62, 0);
  sword.add(tip);
  rightArm.add(rArmMesh, sword);
  rig.body.add(rightArm);
  rig.rightArm = rightArm;
  rig.effectOrigin = tip;
}

/**
 * KNIGHT: Muscular rearing armored warhorse with curved TubeGeometry neck/tail
 * and mounted visored rider wielding a lance/sword.
 */
function buildKnight(rig: PieceRig, stone: THREE.Material, trim: THREE.Material, glow: THREE.Material): void {
  rig.baseHeight = 1.65;
  rig.body.add(makeColonnadeBase(stone, trim, 0.45));

  const steed = new THREE.Group();
  steed.position.set(0, 0.32, -0.04);
  rig.body.add(steed);
  rig.steed = steed;

  // Sculpted Horse Barrel (angled in proud rearing stance!)
  const horseBodyGroup = new THREE.Group();
  horseBodyGroup.position.set(0, 0.38, 0);
  horseBodyGroup.rotation.x = -0.45;
  steed.add(horseBodyGroup);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), stone);
  chest.scale.set(0.85, 1.0, 1.15);
  chest.position.set(0, 0.04, 0.14);
  const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.34, 8, 14), stone);
  barrel.rotation.x = Math.PI / 2;
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 12), stone);
  rump.scale.set(0.88, 1.0, 1.05);
  rump.position.set(0, -0.02, -0.18);
  const saddleCloth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.28), trim);
  saddleCloth.position.set(0, 0.11, -0.02);
  horseBodyGroup.add(chest, barrel, rump, saddleCloth);

  // Curved Arched Horse Neck (TubeGeometry along smooth spline)
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.5, 0.2);
  steed.add(neckGroup);
  rig.steedNeck = neckGroup;

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.06, -0.02),
    new THREE.Vector3(0, 0.18, 0.08),
    new THREE.Vector3(0, 0.38, 0.14),
    new THREE.Vector3(0, 0.46, 0.05),
  ]);
  const neckGeo = new THREE.TubeGeometry(neckCurve, 14, 0.115, 10, false);
  const neckMesh = new THREE.Mesh(neckGeo, stone);
  neckGroup.add(neckMesh);

  // Sculpted Horse Head + Tapered Muzzle + Armored Chamfron + Ears
  const horseHeadGroup = new THREE.Group();
  horseHeadGroup.position.set(0, 0.45, 0.08);
  horseHeadGroup.rotation.x = 0.45;
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), stone);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.092, 0.24, 10), stone);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, -0.03, 0.14);
  const chamfron = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), trim);
  chamfron.position.set(0, 0.08, 0.1);
  chamfron.rotation.x = 0.7;
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.1, 6), stone);
  earL.position.set(-0.055, 0.12, -0.02);
  const earR = earL.clone();
  earR.position.x = 0.055;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), glow);
  eyeL.position.set(-0.078, 0.02, 0.07);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.078;
  horseHeadGroup.add(cranium, muzzle, chamfron, earL, earR, eyeL, eyeR);
  neckGroup.add(horseHeadGroup);

  // Flowing Mane Crest
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.38, 0.11), trim);
  mane.position.set(0, 0.22, -0.02);
  mane.rotation.x = 0.25;
  neckGroup.add(mane);

  // Flowing Horse Tail
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.28, -0.32),
    new THREE.Vector3(0, 0.16, -0.44),
    new THREE.Vector3(0, 0.02, -0.4),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.045, 8, false), trim);
  steed.add(tail);

  // Articulated Rearing Forelegs & Planted Hind Legs
  const fl = makeLimbPivot(-0.13, 0.42, 0.2, 0.048, 0.32, stone, trim);
  fl.rotation.x = -0.95;
  const fr = makeLimbPivot(0.13, 0.42, 0.2, 0.048, 0.32, stone, trim);
  fr.rotation.x = -0.65;
  const bl = makeLimbPivot(-0.14, 0.32, -0.2, 0.058, 0.34, stone, trim);
  const br = makeLimbPivot(0.14, 0.32, -0.2, 0.058, 0.34, stone, trim);
  steed.add(fl, fr, bl, br);
  rig.frontLeftLeg = fl;
  rig.frontRightLeg = fr;
  rig.backLeftLeg = bl;
  rig.backRightLeg = br;

  // Mounted Armored Knight Rider
  const riderTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.145, 0.3, 10), stone);
  riderTorso.position.set(0, 0.68, -0.06);
  riderTorso.rotation.x = 0.15;
  const riderHead = new THREE.Group();
  riderHead.position.set(0, 0.9, -0.03);
  const rHelm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.16, 10), stone);
  const rVisor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.06), glow);
  rVisor.position.set(0, 0.01, 0.08);
  const rPlume = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.16), trim);
  rPlume.position.set(0, 0.1, -0.02);
  riderHead.add(rHelm, rVisor, rPlume);
  steed.add(riderTorso, riderHead);
  rig.head = riderHead;

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.16, 0.76, -0.04);
  const shield = makeHeaterShield(0.24, 0.3, stone, trim);
  shield.position.set(-0.07, -0.06, 0.1);
  shield.rotation.y = -0.5;
  leftArm.add(shield);
  steed.add(leftArm);
  rig.leftArm = leftArm;

  const rightArm = new THREE.Group();
  rightArm.position.set(0.16, 0.76, -0.04);
  const rArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.18, 6, 8), stone);
  rArmMesh.position.y = -0.08;
  const lance = makeSword(0.75, 0.055, trim, glow);
  lance.position.set(0.02, -0.14, 0.12);
  lance.rotation.x = Math.PI * 0.35;
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.68, 0);
  lance.add(tip);
  rightArm.add(rArmMesh, lance);
  steed.add(rightArm);
  rig.rightArm = rightArm;
  rig.effectOrigin = tip;
}

/**
 * BISHOP: Tall robed cleric with pleated LatheGeometry vestments, pointed Mitre crown,
 * and curved Shepherd's Crook magic staff with a glowing arcane crystal orb.
 */
function buildBishop(rig: PieceRig, stone: THREE.Material, trim: THREE.Material, glow: THREE.Material): void {
  rig.baseHeight = 1.72;
  rig.body.add(makeColonnadeBase(stone, trim, 0.42));

  const leftLeg = makeLimbPivot(-0.1, 0.46, 0, 0.055, 0.18, stone, trim);
  const rightLeg = makeLimbPivot(0.1, 0.46, 0, 0.055, 0.18, stone, trim);
  rig.body.add(leftLeg, rightLeg);
  rig.leftLeg = leftLeg;
  rig.rightLeg = rightLeg;

  // Pleated Cleric Robe
  const robe = makePleatedRobe(0.17, 0.31, 0.78, stone, trim);
  robe.position.y = 0.31;
  rig.body.add(robe);

  // Carved Stole & Cross Vestment down front
  const stole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.38), trim);
  stole.position.y = 0.68;
  rig.body.add(stole);

  // Tall Mitre Crown Head
  const head = new THREE.Group();
  head.position.set(0, 1.22, 0);
  const neckFace = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.14, 12), stone);
  const mitrePts = [
    new THREE.Vector2(0.125, 0),
    new THREE.Vector2(0.145, 0.12),
    new THREE.Vector2(0.11, 0.25),
    new THREE.Vector2(0.015, 0.38),
    new THREE.Vector2(0, 0.4),
  ];
  const mitre = new THREE.Mesh(new THREE.LatheGeometry(mitrePts, 14), stone);
  mitre.position.y = 0.06;
  const mitreBand = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 16), trim);
  mitreBand.rotation.x = Math.PI / 2;
  mitreBand.position.y = 0.08;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.06), glow);
  visor.position.set(0, 0.01, 0.1);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), glow);
  gem.position.set(0, 0.23, 0.11);
  head.add(neckFace, mitre, mitreBand, visor, gem);
  rig.body.add(head);
  rig.head = head;

  // Left Arm: Blessing / Arcane Casting Hand
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.22, 1.04, 0.02);
  const lMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 6, 8), stone);
  lMesh.position.y = -0.12;
  const relic = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), glow);
  relic.position.set(0, -0.26, 0.08);
  leftArm.add(lMesh, relic);
  leftArm.rotation.x = -0.45;
  rig.body.add(leftArm);
  rig.leftArm = leftArm;

  // Right Arm: Tall Shepherd's Crook / Crozier Magic Staff
  const rightArm = new THREE.Group();
  rightArm.position.set(0.24, 1.04, 0.02);
  const rMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 6, 8), stone);
  rMesh.position.y = -0.12;

  const crookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.04, -0.72, 0.16),
    new THREE.Vector3(0.04, 0.0, 0.16),
    new THREE.Vector3(0.04, 0.44, 0.16),
    new THREE.Vector3(0.04, 0.58, 0.24),
    new THREE.Vector3(0.04, 0.56, 0.34),
    new THREE.Vector3(0.04, 0.44, 0.33),
    new THREE.Vector3(0.04, 0.42, 0.25),
  ]);
  const staffGeo = new THREE.TubeGeometry(crookCurve, 28, 0.025, 8, false);
  const staff = new THREE.Mesh(staffGeo, trim);
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 1), glow);
  orb.position.set(0.04, 0.49, 0.26);
  const tip = new THREE.Object3D();
  tip.position.set(0.04, 0.49, 0.26);

  rightArm.add(rMesh, staff, orb, tip);
  rig.body.add(rightArm);
  rig.rightArm = rightArm;
  rig.effectOrigin = tip;
}

/**
 * QUEEN: Tall crowned sovereign with fluted stone gown, flowing shoulder cape,
 * ornate Gothic tiara, and arms clasping a glowing royal scepter/censer.
 */
function buildQueen(rig: PieceRig, stone: THREE.Material, trim: THREE.Material, glow: THREE.Material): void {
  rig.baseHeight = 1.88;
  rig.body.add(makeColonnadeBase(stone, trim, 0.45));

  const leftLeg = makeLimbPivot(-0.1, 0.46, 0, 0.055, 0.18, stone, trim);
  const rightLeg = makeLimbPivot(0.1, 0.46, 0, 0.055, 0.18, stone, trim);
  rig.body.add(leftLeg, rightLeg);
  rig.leftLeg = leftLeg;
  rig.rightLeg = rightLeg;

  // Flowing Pleated Gown + Cape
  const gown = makePleatedRobe(0.17, 0.33, 0.92, stone, trim);
  gown.position.y = 0.31;
  rig.body.add(gown);

  const cape = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.34, 0.88, 12, 1, false, Math.PI * 0.72, Math.PI * 0.56), stone);
  cape.position.y = 0.76;
  rig.body.add(cape);

  // Crowned Head & Veil
  const head = new THREE.Group();
  head.position.set(0, 1.36, 0);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), stone);
  const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.02, 8, 18), trim);
  circlet.rotation.x = Math.PI / 2;
  circlet.position.y = 0.08;
  head.add(face, circlet);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 5), trim);
    spike.position.set(Math.cos(a) * 0.12, 0.15, Math.sin(a) * 0.12);
    head.add(spike);
  }
  const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), glow);
  crownGem.position.y = 0.21;
  head.add(crownGem);
  rig.body.add(head);
  rig.head = head;

  // Left Arm (Telekinetic Casting Hand)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.22, 1.16, 0.04);
  const lMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.24, 6, 8), stone);
  lMesh.position.y = -0.13;
  const castOrb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), glow);
  castOrb.position.set(0.04, -0.28, 0.1);
  leftArm.add(lMesh, castOrb);
  leftArm.rotation.x = -0.35;
  rig.body.add(leftArm);
  rig.leftArm = leftArm;

  // Right Arm wielding Ornate Royal Scepter
  const rightArm = new THREE.Group();
  rightArm.position.set(0.22, 1.16, 0.04);
  const rMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.24, 6, 8), stone);
  rMesh.position.y = -0.13;
  const scepterShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.85, 8), trim);
  scepterShaft.position.set(-0.04, -0.05, 0.2);
  scepterShaft.rotation.x = Math.PI * 0.28;
  const scepterCrown = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), glow);
  scepterCrown.position.set(-0.04, 0.24, 0.42);
  const tip = new THREE.Object3D();
  tip.position.set(-0.04, 0.24, 0.42);
  rightArm.add(rMesh, scepterShaft, scepterCrown, tip);
  rig.body.add(rightArm);
  rig.rightArm = rightArm;
  rig.effectOrigin = tip;
}

/**
 * KING: Towering armored monarch with visored greathelm, royal crown, broad cape,
 * and colossal two-handed greatsword.
 */
function buildKing(rig: PieceRig, stone: THREE.Material, trim: THREE.Material, glow: THREE.Material): void {
  rig.baseHeight = 2.02;
  rig.body.add(makeColonnadeBase(stone, trim, 0.47));

  const leftLeg = makeLimbPivot(-0.12, 0.48, 0, 0.068, 0.2, stone, trim);
  const rightLeg = makeLimbPivot(0.12, 0.48, 0, 0.068, 0.2, stone, trim);
  rig.body.add(leftLeg, rightLeg);
  rig.leftLeg = leftLeg;
  rig.rightLeg = rightLeg;

  // Armored Monarch Tunic & Breastplate
  const tunic = makePleatedRobe(0.22, 0.34, 0.96, stone, trim);
  tunic.position.y = 0.31;
  const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.34, 12), trim);
  chestPlate.position.y = 1.08;
  const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 0.94, 12, 1, false, Math.PI * 0.68, Math.PI * 0.64), stone);
  cloak.position.y = 0.8;
  rig.body.add(tunic, chestPlate, cloak);

  // Visored Monarch Greathelm + Crown + Cross Finial
  const head = new THREE.Group();
  head.position.set(0, 1.44, 0);
  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.145, 0.24, 12), stone);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.07), glow);
  visor.position.set(0, 0.02, 0.12);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.135, 0.12, 10), trim);
  crown.position.y = 0.16;
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.2, 0.045), glow);
  crossV.position.y = 0.29;
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.045, 0.045), glow);
  crossH.position.y = 0.31;
  head.add(helm, visor, crown, crossV, crossH);
  rig.body.add(head);
  rig.head = head;

  // Left Arm + Royal Crest Shield
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 1.22, 0.04);
  const lMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.26, 6, 8), stone);
  lMesh.position.y = -0.14;
  const shield = makeHeaterShield(0.32, 0.44, stone, trim);
  shield.position.set(-0.08, -0.16, 0.12);
  shield.rotation.y = -0.45;
  leftArm.add(lMesh, shield);
  rig.body.add(leftArm);
  rig.leftArm = leftArm;

  // Right Arm + Colossal Greatsword
  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 1.22, 0.04);
  const rMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.26, 6, 8), stone);
  rMesh.position.y = -0.14;
  const greatsword = makeSword(1.02, 0.09, trim, glow);
  greatsword.position.set(0, -0.2, 0.18);
  greatsword.rotation.x = Math.PI * 0.26;
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.88, 0);
  greatsword.add(tip);
  rightArm.add(rMesh, greatsword);
  rig.body.add(rightArm);
  rig.rightArm = rightArm;
  rig.effectOrigin = tip;
}
