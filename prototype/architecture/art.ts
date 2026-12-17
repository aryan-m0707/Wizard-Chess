import * as T from 'three';

type Pen = CanvasRenderingContext2D;
const turn = 2 * Math.PI;

export function paint(draw: (c: Pen) => void, size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.scale(size / 1024, size / 1024);
  draw(c);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function circle(c: Pen, r: number, ink: string, width: number, fill?: string) {
  c.beginPath();
  c.arc(0, 0, r, 0, turn);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  c.lineWidth = width;
  c.strokeStyle = ink;
  c.stroke();
}

function star(c: Pen, r: number, n: number, color: string) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const radius = i % 2 ? 0.27 * r : r;
    c.lineTo(Math.sin((i * Math.PI) / n) * radius, Math.cos((i * Math.PI) / n) * radius);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function petals(c: Pen, count: number, r: number) {
  const lead = '#0b1020';
  for (let i = 0; i < count; i++) {
    c.rotate(turn / count);
    c.save();
    c.scale(r / 425, r / 425);
    c.lineWidth = 7;
    c.strokeStyle = lead;
    for (const [width, color] of [
      [96, '#95c8fa'],
      [73, '#3849a0'],
      [54, '#8b547e'],
      [33, '#88daff'],
    ] as const) {
      c.beginPath();
      c.moveTo(0, 28);
      c.bezierCurveTo(-width, 330, -width, 356, 0, 425);
      c.bezierCurveTo(width, 356, width, 330, 0, 28);
      c.fillStyle = color;
      c.fill();
      c.stroke();
    }
    c.translate(0, 305);
    circle(c, 45, lead, 7, '#d29052');
    circle(c, 35, lead, 5, '#21336a');
    star(c, 33, 6, '#caebff');
    c.restore();
  }
}

export function rose(c: Pen) {
  c.translate(512, 512);
  circle(c, 506, '#120f23', 12, '#162553');
  for (let i = 0; i < 72; i++) {
    c.rotate(turn / 72);
    c.fillStyle = ['#75cbeb', '#344a9d', '#ebaf62', '#8b4976'][i % 4];
    c.fillRect(-16, 446, 32, 46);
  }
  circle(c, 439, '#d8a36c', 5);
  petals(c, 16, 432);
  circle(c, 188, '#0b1020', 16, '#33468b');
  circle(c, 184, '#f9ba72', 5);
  petals(c, 10, 180);
  circle(c, 76, '#16152a', 9, '#f29c56');
  star(c, 78, 8, '#fff6c9');
}

export function lancet(c: Pen) {
  c.fillStyle = '#293e79';
  c.fillRect(0, 0, 1024, 1024);
  for (let row = 0; row < 25; row++) {
    for (let col = 0; col < 12; col++) {
      c.save();
      c.translate(92 * col + 46 * (row % 2), 44 * row);
      c.rotate(Math.PI / 4);
      c.fillStyle = ['#4466b1', '#76b9da', '#454080', '#7398e1', '#49346b'][(row * 7 + col * row + col) % 5];
      c.strokeStyle = '#14172a';
      c.lineWidth = 6;
      c.fillRect(-32, -32, 64, 64);
      c.strokeRect(-32, -32, 64, 64);
      c.strokeStyle = '#212745';
      c.lineWidth = 2;
      c.strokeRect(-24, -24, 48, 48);
      star(c, 16, 4, (row + col) % 3 ? '#273775' : '#ebb66a');
      c.restore();
    }
  }
  for (const x of [312, 712]) {
    for (const sign of [-1, 1]) {
      c.fillStyle = '#11152c';
      c.fillRect(x + sign * 138 - 14, 442, 28, 590);
      c.fillStyle = '#c99458';
      c.fillRect(x + sign * 138 - 4, 442, 8, 590);
    }
    c.save();
    c.translate(x, 650);
    c.scale(1, 0.56);
    for (const r of [174, 148, 106]) circle(c, r, '#bd995b', 9, '#172856');
    star(c, 132, 8, '#ffd498');
    star(c, 84, 8, '#fff6da');
    c.restore();
  }
  c.translate(512, 300);
  c.scale(0.34, 0.19);
  c.translate(-512, -512);
  rose(c);
}

export function standard(c: Pen) {
  const folds = c.createLinearGradient(0, 0, 1024, 0);
  for (let i = 0; i <= 16; i++) folds.addColorStop(i / 16, i % 2 ? '#480c20' : '#961d33');
  c.fillStyle = folds;
  c.fillRect(0, 0, 1024, 1024);
  c.strokeStyle = '#eeb66b';
  c.lineWidth = 12;
  c.strokeRect(44, 0, 936, 1000);
  c.strokeRect(72, 0, 880, 984);
  c.translate(512, 418);
  c.scale(1, 0.42);
  circle(c, 338, '#efbe79', 12);
  circle(c, 305, '#efbe79', 6);
  star(c, 405, 8, '#eeb05c');
  star(c, 225, 8, '#631328');
  for (let i = 0; i < 24; i++) {
    c.rotate(turn / 24);
    c.fillStyle = '#ffc879';
    c.fillRect(-6, 276, 12, 20);
  }
  c.translate(0, 760);
  star(c, 94, 4, '#eeb05c');
}

// Twelve stations with independent sigils, shared by the pavement and the seal.
export function dial(c: Pen) {
  c.translate(512, 512);
  for (const r of [373, 381, 412, 482, 489, 504]) circle(c, r, '#e8b86d', r === 482 ? 6 : 2);
  for (let i = 0; i < 120; i++) {
    c.rotate(turn / 120);
    c.fillStyle = '#efbe81';
    c.fillRect(-1, 385, 2, i % 5 ? 10 : 24);
    if (i % 10) continue;
    c.save();
    c.translate(0, 446);
    star(c, 32, 4, '#ffeab0');
    c.restore();
    for (let j = 1; j < 10; j++) {
      c.save();
      c.rotate((j * turn) / 120);
      c.translate(0, 448);
      c.beginPath();
      c.moveTo(-8, -12);
      c.lineTo(8, 0);
      c.lineTo(-8, 12);
      c.moveTo(0, 16);
      c.lineTo(0, -16);
      if ((j + i) % 3) c.lineTo(10, -9);
      if (j % 2) c.lineTo(-10, 5);
      c.strokeStyle = '#e7b366';
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    }
  }
}

export function halo(c: Pen) {
  const gradient = c.createRadialGradient(512, 512, 0, 512, 512, 512);
  for (const [offset, alpha] of [
    [0, 1],
    [0.1, 0.55],
    [0.28, 0.19],
    [0.6, 0.05],
    [1, 0],
  ]) {
    gradient.addColorStop(offset, 'rgba(255,255,255,' + alpha + ')');
  }
  c.fillStyle = gradient;
  c.fillRect(0, 0, 1024, 1024);
}
