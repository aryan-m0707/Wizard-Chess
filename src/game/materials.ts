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

  ctx.globalAlpha = grainAmount * 0.72;
  for (let v = 0; v < 12; v++) {
    ctx.strokeStyle = v % 2 === 0 ? veinColor1 : veinColor2;
    ctx.lineWidth = 0.8 + rand() * 2.1;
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

function makeFlagstoneCanvas(baseColor: string, mortarColor: string, highlightColor: string, seed = 707): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = mortarColor;
  ctx.fillRect(0, 0, size, size);

  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 5;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + gap / 2;
      const y = r * rowH + gap / 2;
      const w = colW - gap;
      const h = rowH - gap;

      const shade = Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = baseColor;
      ctx.fillRect(x, y, w, h);

      if (shade !== 0) {
        ctx.fillStyle = shade > 0 ? 'rgba(255,235,200,0.04)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x, y, w, h);
      }

      ctx.strokeStyle = highlightColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }
  }
  return canvas;
}

/**
 * Generates an obsidian outer board apron texture with antique gold arcane runes and marble cracks,
 * inspired by the Gothic Wizard's Chess benchmark.
 */
function makeArcaneBorderTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const ectx = emCanvas.getContext('2d')!;

  // Dark obsidian base
  ctx.fillStyle = '#0e1017';
  ctx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  // Fine pale marble lightning veins across obsidian border
  let s = 909;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  ctx.strokeStyle = 'rgba(180, 195, 220, 0.16)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 48; i++) {
    ctx.beginPath();
    let x = rand() * size;
    let y = rand() * size;
    ctx.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      x += (rand() - 0.5) * 90;
      y += (rand() - 0.5) * 90;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Concentric gold border lines aligned cleanly to visible apron band (outer 18..28px, inner trim at ~92px)
  const drawBorderRect = (c: CanvasRenderingContext2D, pad: number, lw: number, col: string) => {
    c.strokeStyle = col;
    c.lineWidth = lw;
    c.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  };
  drawBorderRect(ctx, 16, 4, '#d9ab4e');
  drawBorderRect(ctx, 25, 2, '#9c752b');
  drawBorderRect(ctx, 94, 3, '#d9ab4e');
  drawBorderRect(ectx, 16, 2.2, '#4d360c');
  drawBorderRect(ectx, 94, 1.8, '#4d360c');

  // Subtle corner diamond ornaments & square delimiter ticks matching 8x8 world grid
  // Apron = BOARD_SIZE (9.6) + 2.35 = 11.95; 1 square = 1.2 / 11.95 of texture
  const apronWorldSize = 9.6 + 2.35;
  const boardStartPx = size * (1.175 / apronWorldSize);
  const sqPx = size * (1.2 / apronWorldSize);
  const coordBandCenter = 58;

  // Fine square boundary ticks along the border
  ctx.strokeStyle = 'rgba(217, 171, 78, 0.32)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i <= 8; i++) {
    const p = boardStartPx + i * sqPx;
    // Top & Bottom ticks
    ctx.beginPath();
    ctx.moveTo(p, 84);
    ctx.lineTo(p, 93);
    ctx.moveTo(p, size - 84);
    ctx.lineTo(p, size - 93);
    ctx.stroke();
    // Left & Right ticks
    ctx.beginPath();
    ctx.moveTo(84, p);
    ctx.lineTo(93, p);
    ctx.moveTo(size - 84, p);
    ctx.lineTo(size - 93, p);
    ctx.stroke();
  }

  // Standard chess notation: a..h (left to right) & 8..1 (top to bottom = rank 8 down to rank 1)
  const files = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];

  const drawCoord = (c: CanvasRenderingContext2D, text: string, x: number, y: number, col: string) => {
    c.save();
    c.font = '700 38px Cinzel, Georgia, "Times New Roman", serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = col;
    c.fillText(text, x, y);
    c.restore();
  };

  for (let i = 0; i < 8; i++) {
    const centerPos = boardStartPx + (i + 0.5) * sqPx;
    const fChar = files[i].toLowerCase();
    const rChar = ranks[i];
    // File letters (a..h) along bottom and top edges
    drawCoord(ctx, fChar, centerPos, size - coordBandCenter, '#edd28b');
    drawCoord(ectx, fChar, centerPos, size - coordBandCenter, '#6f5018');
    drawCoord(ctx, fChar, centerPos, coordBandCenter, '#d8b467');
    drawCoord(ectx, fChar, centerPos, coordBandCenter, '#583f12');
    // Rank numbers (8..1 top-to-bottom) along left and right edges
    drawCoord(ctx, rChar, coordBandCenter, centerPos, '#edd28b');
    drawCoord(ectx, rChar, coordBandCenter, centerPos, '#6f5018');
    drawCoord(ctx, rChar, size - coordBandCenter, centerPos, '#d8b467');
    drawCoord(ectx, rChar, size - coordBandCenter, centerPos, '#583f12');
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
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
  runeBorder: THREE.MeshStandardMaterial;
  cathedralStone: THREE.MeshStandardMaterial;
  floorStone: THREE.MeshStandardMaterial;
  goldMetal: THREE.MeshStandardMaterial;
  bronzeMetal: THREE.MeshStandardMaterial;
}

export function createWizardMaterials(): WizardMaterials {
  const whiteCanvas = makeStoneCanvas('#ddd4c1', '#b4a68e', '#f3ede0', 0.24, 101);
  const whiteTex = new THREE.CanvasTexture(whiteCanvas);
  whiteTex.wrapS = whiteTex.wrapT = THREE.RepeatWrapping;
  whiteTex.colorSpace = THREE.SRGBColorSpace;

  const blackCanvas = makeStoneCanvas('#252a36', '#3e4658', '#141720', 0.3, 202);
  const blackTex = new THREE.CanvasTexture(blackCanvas);
  blackTex.wrapS = blackTex.wrapT = THREE.RepeatWrapping;
  blackTex.colorSpace = THREE.SRGBColorSpace;

  const whiteBrickTex = new THREE.CanvasTexture(makeFlagstoneCanvas('#d6cebd', '#6e6556', '#ebe4d5', 111));
  whiteBrickTex.wrapS = whiteBrickTex.wrapT = THREE.RepeatWrapping;
  whiteBrickTex.repeat.set(2, 1.5);
  whiteBrickTex.colorSpace = THREE.SRGBColorSpace;

  const blackBrickTex = new THREE.CanvasTexture(makeFlagstoneCanvas('#2b303c', '#0d0f14', '#40485a', 222));
  blackBrickTex.wrapS = blackBrickTex.wrapT = THREE.RepeatWrapping;
  blackBrickTex.repeat.set(2, 1.5);
  blackBrickTex.colorSpace = THREE.SRGBColorSpace;

  const lightTileTex = new THREE.CanvasTexture(makeStoneCanvas('#c4beb2', '#9d9587', '#ded9cf', 0.26, 404));
  lightTileTex.colorSpace = THREE.SRGBColorSpace;

  const darkTileTex = new THREE.CanvasTexture(makeStoneCanvas('#1b2230', '#111622', '#2c3952', 0.36, 505));
  darkTileTex.colorSpace = THREE.SRGBColorSpace;

  const frameTex = new THREE.CanvasTexture(makeStoneCanvas('#1a1c24', '#2c303e', '#0e1015', 0.32, 303));
  frameTex.wrapS = frameTex.wrapT = THREE.RepeatWrapping;
  frameTex.repeat.set(3, 3);
  frameTex.colorSpace = THREE.SRGBColorSpace;

  const cathedralTex = new THREE.CanvasTexture(makeFlagstoneCanvas('#4d4338', '#241f1a', '#635648', 606));
  cathedralTex.wrapS = cathedralTex.wrapT = THREE.RepeatWrapping;
  cathedralTex.repeat.set(8, 8);
  cathedralTex.colorSpace = THREE.SRGBColorSpace;

  const wallTex = new THREE.CanvasTexture(makeFlagstoneCanvas('#5a4e40', '#2b241d', '#716252', 808));
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  wallTex.repeat.set(6, 3);
  wallTex.colorSpace = THREE.SRGBColorSpace;

  const runeMaps = makeArcaneBorderTextures();
  // Keep oblique board tiles, runes, and stone floor lines sharp on tilted mobile views.
  for (const tex of [whiteTex, blackTex, whiteBrickTex, blackBrickTex, lightTileTex, darkTileTex, frameTex, cathedralTex, wallTex, runeMaps.emissiveMap]) {
    tex.anisotropy = 4;
  }

  return {
    whiteStone: new THREE.MeshStandardMaterial({
      map: whiteTex,
      bumpMap: whiteTex,
      bumpScale: 0.02,
      roughness: 0.42,
      metalness: 0.04,
    }),
    whiteBrick: new THREE.MeshStandardMaterial({
      map: whiteBrickTex,
      bumpMap: whiteBrickTex,
      bumpScale: 0.04,
      roughness: 0.55,
      metalness: 0.04,
    }),
    whiteTrim: new THREE.MeshStandardMaterial({
      color: 0xd9ae4c,
      roughness: 0.38,
      metalness: 0.78,
    }),
    whiteAccentGlow: new THREE.MeshStandardMaterial({
      color: 0x70d8ff,
      emissive: 0x26a8ff,
      emissiveIntensity: 1.35,
      roughness: 0.28,
      metalness: 0.12,
    }),
    blackStone: new THREE.MeshStandardMaterial({
      map: blackTex,
      bumpMap: blackTex,
      bumpScale: 0.022,
      roughness: 0.32,
      metalness: 0.18,
    }),
    blackBrick: new THREE.MeshStandardMaterial({
      map: blackBrickTex,
      bumpMap: blackBrickTex,
      bumpScale: 0.045,
      roughness: 0.48,
      metalness: 0.15,
    }),
    blackTrim: new THREE.MeshStandardMaterial({
      color: 0xc8953d,
      roughness: 0.38,
      metalness: 0.78,
    }),
    blackAccentGlow: new THREE.MeshStandardMaterial({
      color: 0xff8c5a,
      emissive: 0xff3b1f,
      emissiveIntensity: 1.25,
      roughness: 0.30,
      metalness: 0.16,
    }),
    lightTile: new THREE.MeshPhysicalMaterial({
      map: lightTileTex,
      bumpMap: lightTileTex,
      bumpScale: 0.012,
      roughness: 0.44,
      metalness: 0.04,
      clearcoat: 0.14,
      clearcoatRoughness: 0.38,
    }),
    darkTile: new THREE.MeshPhysicalMaterial({
      map: darkTileTex,
      bumpMap: darkTileTex,
      bumpScale: 0.012,
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: 0.24,
      clearcoatRoughness: 0.32,
    }),
    boardFrame: new THREE.MeshStandardMaterial({
      map: frameTex,
      bumpMap: frameTex,
      bumpScale: 0.025,
      roughness: 0.58,
      metalness: 0.16,
    }),
    runeBorder: new THREE.MeshStandardMaterial({
      map: runeMaps.map,
      emissive: 0xffc65c,
      emissiveMap: runeMaps.emissiveMap,
      emissiveIntensity: 0.65,
      roughness: 0.46,
      metalness: 0.18,
    }),
    cathedralStone: new THREE.MeshStandardMaterial({
      map: wallTex,
      bumpMap: wallTex,
      bumpScale: 0.03,
      roughness: 0.78,
      metalness: 0.06,
    }),
    floorStone: new THREE.MeshStandardMaterial({
      map: cathedralTex,
      bumpMap: cathedralTex,
      bumpScale: 0.025,
      roughness: 0.74,
      metalness: 0.08,
    }),
    goldMetal: new THREE.MeshStandardMaterial({
      color: 0xe2b656,
      roughness: 0.34,
      metalness: 0.80,
    }),
    bronzeMetal: new THREE.MeshStandardMaterial({
      color: 0x99653e,
      roughness: 0.34,
      metalness: 0.80,
    }),
  };
}
