import type { PieceRig } from './types';

export const ink = '#09071a', cream = '#fff5d4';
export const sun = { bright:'#ffe58c', hot:'#ff9622', field:'#214daa', deep:'#101332' };
export const dusk = { bright:'#ff96bf', hot:'#ed174c', field:'#8c1856', deep:'#210c38' };
export const palette = (rig: PieceRig) => rig.color === 'w' ? sun : dusk;
export const sidePalette = (color: 'w' | 'b') => color === 'w' ? sun : dusk;
export const noise = (i: number) => {
  const n = Math.sin(i*143.91+1.34)*43215;
  return n-Math.floor(n);
};

export type Brush = CanvasRenderingContext2D;

// Complete angular hand-cut display alphabet on a 32 x 52 grid.
// Zero external font dependencies; compound paths cached per glyph/word.
const glyphs: Record<string,string> = {
  A:'M-2 52L10 1L26 -2L33 51L21 53L20 41H12L9 51ZM14 31H20L18 15Z',
  B:'M1 2L26 -1L32 8L27 23L34 32L29 50L1 53ZM12 12V22L21 20L22 11ZM12 31V42L22 40L23 30Z',
  C:'M32 0L30 17L20 18V11L12 13L11 41L20 40L22 32L32 30L29 50L7 53L0 46L2 9L9 2Z',
  D:'M1 2L24 -1L33 10L31 42L22 52L0 53ZM12 13L11 41L20 40L22 15Z',
  E:'M2 2L32 -1L30 10L13 12V21L27 19L26 29L12 31V41L32 38L29 50L0 53Z',
  F:'M2 2L33 -1L30 10L13 12V22L28 20L26 31L12 32L11 50L0 53Z',
  G:'M32 2L29 14L13 13L11 41L22 40V31H16L17 22L33 21L30 49L8 53L0 45L2 8Z',
  H:'M1 2L13 0L12 21L21 19L22 2L33 -1L31 51L20 53L21 30L12 32L11 51L0 53Z',
  I:'M7 3L26 -2L22 49L8 53Z',
  J:'M21 0L33 -2L30 44L21 53L4 52L0 41L10 38L13 42L20 40Z',
  K:'M2 1L13 -1L12 21L24 0L36 -2L19 25L33 53L19 50L11 31L10 51L0 53Z',
  L:'M2 2L14 -1L12 41L32 37L30 50L0 53Z',
  M:'M0 52L2 1L12 -1L17 21L23 1L33 -2L32 51L23 53V26L16 42L10 26V50Z',
  N:'M1 52L2 1L13 -1L22 28L23 0L33 -2L31 51L21 53L12 24L11 51Z',
  O:'M8 2L25 -1L33 5L31 44L25 51L6 53L0 46L1 9ZM13 12L11 42L20 40L22 10Z',
  P:'M1 2L26 -1L33 6L30 28L12 35L11 50L0 53ZM13 12L12 24L21 20L22 10Z',
  Q:'M8 2L25 -1L33 5L31 42L36 48L28 55L22 50L6 53L0 46L1 9ZM13 12L11 42L20 40L22 10Z',
  R:'M1 2L26 -1L32 6L31 24L22 30L34 53L20 50L12 32L11 50L0 53ZM13 12L12 23L21 19L22 10Z',
  S:'M31 -1L29 11L12 12L11 19L31 26L30 44L24 51L0 53L2 41L20 39V33L1 25L2 8L9 2Z',
  T:'M0 2L35 -1L33 10L23 11L20 51L9 53L11 12L0 14Z',
  U:'M1 1L13 -1L12 41L21 39L22 2L33 -1L31 44L25 51L6 53L0 46Z',
  V:'M0 2L12 0L17 34L23 -1L34 -2L22 52L11 53Z',
  W:'M0 2L10 0L11 29L17 11L23 28L24 2L35 -2L30 50L21 53L16 34L11 50L3 53Z',
  X:'M1 2L13 0L17 18L24 -1L34 -2L22 26L34 52L22 53L16 34L10 53L0 51L11 26Z',
  Y:'M0 2L12 0L17 20L24 -1L35 -2L22 30L21 52L10 53L11 30Z',
  Z:'M1 2L33 -1L31 12L14 39L32 37L30 51L0 53L2 40L19 13L0 15Z',
  '!':'M9 1L27 -3L20 34L10 37ZM9 41L22 38L19 51L6 53Z',
  '-':'M4 22L28 20L27 31L3 33Z',
  ' ':'',
};

const words = new Map<string,Path2D>();
const singleGlyphs = new Map<string,Path2D>();
let cachedDots: CanvasPattern | null = null;

function glyphPath(ch: string): Path2D | null {
  const key = ch.toUpperCase();
  const raw = glyphs[key];
  if (!raw) return null;
  let path = singleGlyphs.get(key);
  if (!path) {
    path = new Path2D(raw);
    singleGlyphs.set(key, path);
  }
  return path;
}

export function halftone(c: Brush): CanvasPattern | null {
  if (cachedDots) return cachedDots;
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 6;
  const dot = stamp.getContext('2d')!;
  dot.fillStyle = '#09041b59';
  dot.beginPath();
  dot.arc(3,3,1.35,0,Math.PI*2);
  dot.fill();
  cachedDots = c.createPattern(stamp,'repeat');
  return cachedDots;
}

export function wordmark(c: Brush, text: string, width: number, colors: typeof sun, angle = -.14) {
  const upper = text.toUpperCase();
  let path = words.get(upper);
  if (!path) {
    path = new Path2D();
    [...upper].forEach((ch,i) => {
      const d = glyphs[ch];
      if (!d) return;
      path!.addPath(new Path2D(d),
        new DOMMatrix().translate(i*36,i%2 ? 1 : -1).rotate(i%2 ? 2 : -2));
    });
    words.set(upper,path);
  }
  c.save();
  c.rotate(angle);
  const s = width/(Math.max(1,upper.length)*36);
  c.scale(s,s);
  c.transform(1,0,-.16,1,0,0);
  c.translate(4-upper.length*18,-26);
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

/**
 * Individually animated comic title lettering with staggered entrances,
 * heavy ink extrusion, asymmetric tilt, and optional impact shatter.
 */
export function titleBanner(
  c: Brush,
  text: string,
  width: number,
  colors: typeof sun,
  progress: number,
  angle = -.09,
  distort = 0,
  extrude = 7
) {
  const upper = text.toUpperCase();
  const len = Math.max(1, upper.length);
  const step = 36;
  const s = width / (len * step);
  c.save();
  c.rotate(angle);
  c.scale(s, s);
  c.transform(1, 0, -.16 + distort * 0.08, 1 + distort * 0.14, 0, 0);
  c.translate(-(len * step) * 0.5, -26);
  c.lineJoin = 'round';

  const paint = c.createLinearGradient(0, -4, 0, 56);
  paint.addColorStop(0, cream);
  paint.addColorStop(.46, colors.bright);
  paint.addColorStop(.52, colors.hot);
  paint.addColorStop(1, colors.bright);

  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    const p = glyphPath(ch);
    if (!p) continue;
    const localStart = (i / len) * 0.48;
    const local = Math.max(0, Math.min(1, (progress - localStart) / 0.34));
    if (local <= 0) continue;
    const pop = local < 1 ? 1.55 - 0.55 * (1 - Math.pow(1 - local, 3)) : 1;
    const drop = (1 - local) * -32;
    const jitter = distort * (noise(i * 7) - 0.5) * 14;
    c.save();
    c.globalAlpha = Math.min(1, local * 1.8);
    c.translate(i * step + 16, 26 + drop + (i % 2 ? 1.5 : -1.5) + jitter);
    c.rotate((i % 2 ? 0.04 : -0.04) + (1 - local) * (i % 2 ? 0.32 : -0.32));
    c.scale(pop, pop);
    c.translate(-16, -26);
    c.strokeStyle = ink;
    c.lineWidth = 12;
    c.translate(-extrude * 0.45, extrude);
    c.stroke(p);
    c.translate(extrude * 0.45, -extrude);
    c.lineWidth = 8;
    c.stroke(p);
    c.fillStyle = paint;
    c.fill(p, 'evenodd');
    c.restore();
  }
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

// Deterministic branching ink fractures radiating from an impact point.
export function cracks(
  c: Brush,
  cx: number,
  cy: number,
  radius: number,
  count: number,
  progress: number,
  colors: typeof sun,
  seed = 1
) {
  if (progress <= 0) return;
  c.save();
  c.translate(cx, cy);
  c.scale(1, 0.56);
  for (let i = 0; i < count; i++) {
    const baseA = (i / count) * Math.PI * 2 + noise(i + seed) * 0.38;
    const len = radius * (0.55 + noise(i * 3 + seed) * 0.65) * progress;
    const mid = len * 0.52;
    const bend = (noise(i * 7 + seed) - 0.5) * 0.38;
    const mx = Math.cos(baseA + bend) * mid;
    const my = Math.sin(baseA + bend) * mid;
    const ex = Math.cos(baseA) * len;
    const ey = Math.sin(baseA) * len;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(mx, my);
    c.lineTo(ex, ey);
    stroke(c, ink, Math.max(3, radius * 0.048 * (1 - i % 3 * 0.18)));
    stroke(c, i % 3 === 0 ? colors.hot : colors.bright, Math.max(1, radius * 0.015));
    if (progress > 0.35 && i % 2 === 0) {
      const ba = baseA + (i % 4 === 0 ? 0.52 : -0.52);
      const bl = len * 0.42;
      c.beginPath();
      c.moveTo(mx, my);
      c.lineTo(mx + Math.cos(ba) * bl, my + Math.sin(ba) * bl);
      stroke(c, ink, Math.max(2, radius * 0.025));
    }
  }
  c.restore();
}
