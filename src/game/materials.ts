import * as THREE from 'three';

function makeStoneCanvas(
  baseColor: string,
  veinColor1: string,
  veinColor2: string,
  grainAmount: number,
  seed: number
): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  // Cloudy mineral patches
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 14 + rand() * 48;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, rand() > 0.5 ? veinColor1 : veinColor2);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = grainAmount * 0.35;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral grain
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 2.2;
    ctx.fillStyle = rand() > 0.5 ? veinColor1 : veinColor2;
    ctx.globalAlpha = rand() * grainAmount;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Marble / stone veins
  ctx.globalAlpha = grainAmount * 0.7;
  for (let v = 0; v < 10; v++) {
    ctx.strokeStyle = v % 2 === 0 ? veinColor1 : veinColor2;
    ctx.lineWidth = 0.8 + rand() * 2.0;
    ctx.beginPath();
    let x = rand() * size;
    let y = rand() * size;
    ctx.moveTo(x, y);
    for (let step = 0; step < 10; step++) {
      x += (rand() - 0.38) * 70;
      y += (rand() - 0.38) * 70;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  return canvas;
}

function makeBrickCanvas(baseColor: string, mortarColor: string, highlightColor: string): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = mortarColor;
  ctx.fillRect(0, 0, size, size);

  const rows = 10;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 4;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap / 2;
      const y = r * rowH + gap / 2;
      const w = colW - gap;
      const h = rowH - gap;

      ctx.fillStyle = baseColor;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = highlightColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }
  }
  return canvas;
}

export interface WizardMaterials {
  whiteStone: THREE.MeshStandardMaterial;
  whiteBrick: THREE.MeshStandardMaterial;
  whiteTrim: THREE.MeshStandardMaterial;
  whiteAccentGlow: THREE.MeshStandardMaterial;
  blackStone: THREE.MeshStandardMaterial;
  blackBrick: THREE.MeshStandardMaterial;
  blackTrim: THREE.MeshStandardMaterial;
  blackAccentGlow: THREE.MeshStandardMaterial;
  lightTile: THREE.MeshPhysicalMaterial;
  darkTile: THREE.MeshPhysicalMaterial;
  boardFrame: THREE.MeshStandardMaterial;
  floorStone: THREE.MeshStandardMaterial;
  goldMetal: THREE.MeshStandardMaterial;
  bronzeMetal: THREE.MeshStandardMaterial;
}

export function createWizardMaterials(): WizardMaterials {
  const whiteCanvas = makeStoneCanvas('#dbd3c2', '#b3a792', '#f3ede0', 0.24, 101);
  const whiteTex = new THREE.CanvasTexture(whiteCanvas);
  whiteTex.wrapS = whiteTex.wrapT = THREE.RepeatWrapping;
  whiteTex.colorSpace = THREE.SRGBColorSpace;

  const blackCanvas = makeStoneCanvas('#252934', '#3d4454', '#14171f', 0.3, 202);
  const blackTex = new THREE.CanvasTexture(blackCanvas);
  blackTex.wrapS = blackTex.wrapT = THREE.RepeatWrapping;
  blackTex.colorSpace = THREE.SRGBColorSpace;

  const whiteBrickTex = new THREE.CanvasTexture(makeBrickCanvas('#d6cebd', '#6e6556', '#ebe4d5'));
  whiteBrickTex.wrapS = whiteBrickTex.wrapT = THREE.RepeatWrapping;
  whiteBrickTex.repeat.set(2, 1.5);
  whiteBrickTex.colorSpace = THREE.SRGBColorSpace;

  const blackBrickTex = new THREE.CanvasTexture(makeBrickCanvas('#2b303c', '#0d0f14', '#40485a'));
  blackBrickTex.wrapS = blackBrickTex.wrapT = THREE.RepeatWrapping;
  blackBrickTex.repeat.set(2, 1.5);
  blackBrickTex.colorSpace = THREE.SRGBColorSpace;

  const slateTileTex = new THREE.CanvasTexture(makeStoneCanvas('#8d949e', '#636a74', '#b8bec7', 0.34, 404));
  slateTileTex.colorSpace = THREE.SRGBColorSpace;

  const blueTileTex = new THREE.CanvasTexture(makeStoneCanvas('#125a8f', '#0a3357', '#2b88c9', 0.42, 505));
  blueTileTex.colorSpace = THREE.SRGBColorSpace;

  const frameTex = new THREE.CanvasTexture(makeStoneCanvas('#191b22', '#2b2f3c', '#0e1015', 0.32, 303));
  frameTex.wrapS = frameTex.wrapT = THREE.RepeatWrapping;
  frameTex.repeat.set(3, 3);
  frameTex.colorSpace = THREE.SRGBColorSpace;

  return {
    whiteStone: new THREE.MeshStandardMaterial({
      map: whiteTex,
      bumpMap: whiteTex,
      bumpScale: 0.022,
      roughness: 0.48,
      metalness: 0.06,
    }),
    whiteBrick: new THREE.MeshStandardMaterial({
      map: whiteBrickTex,
      bumpMap: whiteBrickTex,
      bumpScale: 0.045,
      roughness: 0.58,
      metalness: 0.05,
    }),
    whiteTrim: new THREE.MeshStandardMaterial({
      color: 0xd3aa54,
      roughness: 0.32,
      metalness: 0.76,
    }),
    whiteAccentGlow: new THREE.MeshStandardMaterial({
      color: 0xb4ecff,
      emissive: 0x45b8ff,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.2,
    }),
    blackStone: new THREE.MeshStandardMaterial({
      map: blackTex,
      bumpMap: blackTex,
      bumpScale: 0.025,
      roughness: 0.44,
      metalness: 0.18,
    }),
    blackBrick: new THREE.MeshStandardMaterial({
      map: blackBrickTex,
      bumpMap: blackBrickTex,
      bumpScale: 0.05,
      roughness: 0.52,
      metalness: 0.15,
    }),
    blackTrim: new THREE.MeshStandardMaterial({
      color: 0x8f6242,
      roughness: 0.36,
      metalness: 0.72,
    }),
    blackAccentGlow: new THREE.MeshStandardMaterial({
      color: 0xff8c5a,
      emissive: 0xff3b1f,
      emissiveIntensity: 1.9,
      roughness: 0.18,
      metalness: 0.2,
    }),
    lightTile: new THREE.MeshPhysicalMaterial({
      map: slateTileTex,
      bumpMap: slateTileTex,
      bumpScale: 0.015,
      roughness: 0.32,
      metalness: 0.08,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
    }),
    darkTile: new THREE.MeshPhysicalMaterial({
      map: blueTileTex,
      bumpMap: blueTileTex,
      bumpScale: 0.012,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    }),
    boardFrame: new THREE.MeshStandardMaterial({
      map: frameTex,
      bumpMap: frameTex,
      bumpScale: 0.028,
      roughness: 0.62,
      metalness: 0.2,
    }),
    floorStone: new THREE.MeshStandardMaterial({
      map: frameTex,
      color: 0x12141c,
      roughness: 0.85,
      metalness: 0.12,
    }),
    goldMetal: new THREE.MeshStandardMaterial({
      color: 0xdfb458,
      roughness: 0.28,
      metalness: 0.86,
    }),
    bronzeMetal: new THREE.MeshStandardMaterial({
      color: 0x8a5837,
      roughness: 0.36,
      metalness: 0.8,
    }),
  };
}
