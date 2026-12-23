import type { PieceRig } from './types';

export const ink = '#09071a', cream = '#fff5d4';
export const sun = { bright:'#ffe58c', hot:'#ff9622', field:'#214daa', deep:'#101332' };
export const dusk = { bright:'#ff96bf', hot:'#ed174c', field:'#8c1856', deep:'#210c38' };
export const palette = (rig: PieceRig) => rig.color === 'w' ? sun : dusk;
export const noise = (i: number) => {
  const n = Math.sin(i*143.91+1.34)*43215;
  return n-Math.floor(n);
};

export type Brush = CanvasRenderingContext2D;

// Original angular display alphabet on a 32 × 52 grid. Cache the compound
// paths so even a fast double step only builds each word once.
const glyphs: Record<string,string> = {
  A:'M-2 52L10 1L26 -2L33 51L21 53L20 41H12L9 51ZM14 31H20L18 15Z',
  C:'M32 0L30 17L20 18V11L12 13L11 41L20 40L22 32L32 30L29 50L7 53L0 46L2 9L9 2Z',
  E:'M2 2L32 -1L30 10L13 12V21L27 19L26 29L12 31V41L32 38L29 50L0 53Z',
  F:'M2 2L33 -1L30 10L13 12V22L28 20L26 31L12 32L11 50L0 53Z',
  H:'M1 2L13 0L12 21L21 19L22 2L33 -1L31 51L20 53L21 30L12 32L11 51L0 53Z',
  I:'M7 3L26 -2L22 49L8 53Z',
  K:'M2 1L13 -1L12 21L24 0L36 -2L19 25L33 53L19 50L11 31L10 51L0 53Z',
  L:'M2 2L14 -1L12 41L32 37L30 50L0 53Z',
  M:'M0 52L2 1L12 -1L17 21L23 1L33 -2L32 51L23 53V26L16 42L10 26V50Z',
  O:'M8 2L25 -1L33 5L31 44L25 51L6 53L0 46L1 9ZM13 12L11 42L20 40L22 10Z',
  P:'M2 2L26 -1L33 6L30 28L12 35L11 50L0 53ZM13 12L12 24L21 20L22 10Z',
  R:'M2 2L26 -1L32 6L31 24L22 30L34 53L20 50L12 32L11 50L0 53ZM13 12L12 23L21 19L22 10Z',
  S:'M31 -1L29 11L12 12L11 19L31 26L30 44L24 51L0 53L2 41L20 39V33L1 25L2 8L9 2Z',
  T:'M0 2L35 -1L33 10L23 11L20 51L9 53L11 12L0 14Z',
  U:'M1 1L13 -1L12 41L21 39L22 2L33 -1L31 44L25 51L6 53L0 46Z',
  W:'M0 2L10 0L11 29L17 11L23 28L24 2L35 -2L30 50L21 53L16 34L11 50L3 53Z',
  '!':'M9 1L27 -3L20 34L10 37ZM9 41L22 38L19 51L6 53Z',
};
const words = new Map<string,Path2D>();
export function wordmark(c: Brush, text: string, width: number, colors: typeof sun, angle = -.14) {
  let path = words.get(text);
  if (!path) {
    path = new Path2D();
    [...text].forEach((ch,i) => path!.addPath(new Path2D(glyphs[ch]),
      new DOMMatrix().translate(i*36,i%2 ? 1 : -1).rotate(i%2 ? 2 : -2)));
    words.set(text,path);
  }
  c.save();
  c.rotate(angle);
  const s = width/(text.length*36);
  c.scale(s,s);
  c.transform(1,0,-.16,1,0,0);
  c.translate(4-text.length*18,-26);
  const paint = c.createLinearGradient(0,0,0,54);
  paint.addColorStop(0,cream);
  paint.addColorStop(.5,colors.bright);
  paint.addColorStop(.52,colors.hot);
  paint.addColorStop(1,colors.bright);
  c.lineJoin = 'round';
  c.strokeStyle = ink;
  c.lineWidth = 10;
  c.translate(-2,5);
  c.stroke(path);
  c.translate(2,-5);
  c.lineWidth = 7;
  c.stroke(path);
  c.fillStyle = paint;
  c.fill(path,'evenodd');
  c.restore();
}
export function stroke(c: Brush, color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

// A tapered brush mark. All scatter is indexed, so it stays coherent as it travels.
export function spike(c: Brush, x: number, y: number, dx: number, dy: number, width: number, color: string) {
  const s = width/Math.max(1,Math.hypot(dx,dy));
  c.beginPath();
  c.moveTo(x-dy*s,y+dx*s);
  c.lineTo(x+dx,y+dy);
  c.lineTo(x+dy*s,y-dx*s);
  c.fillStyle = color;
  c.fill();
}
