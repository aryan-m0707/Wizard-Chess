import * as T from 'three';
import { ink, cream, palette, noise, spike, stroke, wordmark } from './inkBrush';
import type { InkPortraits } from './inkPortraits';
import { squareToWorld, type PieceRig, type PieceType } from './types';

const { smoothstep: ease, clamp } = T.MathUtils;

const PIECE_WORDS: Record<PieceType, readonly string[]> = {
  p: ['TAK!', 'SHHK!', 'KLIK!'],
  n: ['WHOOSH!', 'FSSHT!', 'SWISH!'],
  r: ['THUD!', 'WHOOSH!', 'TAK!'],
  b: ['SWISH!', 'SHHK!', 'FSSHT!'],
  q: ['SWISH!', 'WHOOSH!', 'SHHK!'],
  k: ['THUD!', 'TAK!', 'KLIK!'],
};

const PIECE_WEIGHT: Record<PieceType, { lines: number; wordScale: number; trailWidth: number }> = {
  p: { lines: 8, wordScale: 0.92, trailWidth: 0.024 },
  n: { lines: 13, wordScale: 1.15, trailWidth: 0.032 },
  r: { lines: 12, wordScale: 1.24, trailWidth: 0.038 },
  b: { lines: 10, wordScale: 1.05, trailWidth: 0.026 },
  q: { lines: 12, wordScale: 1.1, trailWidth: 0.03 },
  k: { lines: 10, wordScale: 1.12, trailWidth: 0.034 },
};

// Non-blocking marks share one transparent layer. A new move, undo or
// context change cancels the previous warning, never the underlying input.
export class InkMotion {
  private readonly c = document.createElement('canvas').getContext('2d')!;
  private readonly from = new T.Vector3();
  private readonly to = new T.Vector3();
  private readonly p = new T.Vector3();
  private actor?: PieceRig;
  private start = 0;
  private landed = 0;
  private variant = -1;
  private moveCount = 0;
  private word = 'FSSHT!';
  private warning = false;
  private doubleCheck = false;
  private reduced = false;
  private low = false;
  progress = 0;

  constructor(private readonly source: HTMLCanvasElement, private readonly portraits: InkPortraits) {
    this.c.canvas.className = 'manhwa-ink';
    this.c.canvas.setAttribute('aria-hidden', 'true');
  }

  private show(actor: PieceRig, warning: boolean, low: boolean, reduced: boolean) {
    this.actor = actor;
    this.warning = warning;
    this.low = low;
    this.reduced = reduced;
    this.start = performance.now();
    this.progress = this.landed = 0;
    if (!this.c.canvas.isConnected) this.source.after(this.c.canvas);
  }

  begin(actor: PieceRig, destination: string, low: boolean, reduced: boolean) {
    this.cancel();
    if (reduced) return;
    this.doubleCheck = false;
    this.moveCount++;
    const bank = PIECE_WORDS[actor.type];
    this.variant = (this.variant + 1 + Math.floor(Math.random() * 2)) % bank.length;
    this.word = bank[this.variant];
    this.from.copy(actor.root.position);
    this.to.copy(squareToWorld(destination));
    this.show(actor, false, low, false);
  }

  land() {
    if (!this.actor || this.warning) return;
    this.progress = 1;
    this.landed = performance.now();
  }

  check(king: PieceRig, low: boolean, reduced: boolean, doubleCheck = false) {
    this.doubleCheck = doubleCheck;
    this.show(king, true, low, reduced);
    this.portraits.prepare(king.color, 'k', false, 0, low, true);
  }

  cancel() {
    this.actor = undefined;
    this.doubleCheck = false;
    this.c.canvas.remove();
  }

  draw(camera: T.PerspectiveCamera) {
    const actor = this.actor;
    if (!actor) return;
    const now = performance.now();
    const age = (now - this.start) / 1000;
    const after = this.landed ? (now - this.landed) / 1000 : 0;
    if (age > (this.warning ? (this.doubleCheck ? 0.96 : 0.84) : 2) || after > 0.22) return this.cancel();
    const w = this.source.clientWidth, h = this.source.clientHeight;
    if (!w || !h) return;
    const c = this.c, canvas = c.canvas;
    const ratio = Math.min(devicePixelRatio, 1.5, Math.sqrt((this.low ? 640000 : 1500000) / (w * h)));
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, w, h);
    if (this.warning) return this.king(actor, w, h, age, camera);

    const p = this.p.copy(this.from).setY(0.15).project(camera);
    if (Math.abs(p.z) > 1) return;
    const ax = (1 + p.x) * w * 0.5, ay = (1 - p.y) * h * 0.5;
    p.copy(this.to).setY(0.15).project(camera);
    if (Math.abs(p.z) > 1) return;
    const bx = (1 + p.x) * w * 0.5, by = (1 - p.y) * h * 0.5;
    const dx = bx - ax, dy = by - ay;
    const angle = Math.atan2(dy, dx);
    const size = clamp(Math.min(w, h) * 0.067, 23, 64);
    const weight = PIECE_WEIGHT[actor.type];
    const colors = palette(actor), v = this.variant, t = this.progress;

    p.copy(actor.root.position);
    p.y += 0.15;
    p.project(camera);
    const x = (1 + p.x) * w * 0.5, y = (1 - p.y) * h * 0.5;

    // Subtle trailing afterimage echo discs along the travel path
    if (!this.low && t > 0.08 && !this.landed) {
      c.save();
      for (let i = 1; i <= 3; i++) {
        const gt = Math.max(0, t - i * 0.09);
        const gx = ax + dx * gt, gy = ay + dy * gt;
        c.globalAlpha = 0.16 * (1 - i / 4) * ease(t, 0, 0.2);
        c.fillStyle = i % 2 ? colors.bright : colors.hot;
        c.beginPath();
        c.ellipse(gx, gy, size * (0.45 - i * 0.08), size * (0.28 - i * 0.05), angle, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.globalAlpha = ease(t, 0, 0.21) * (1 - ease(after, 0, 0.13));
    const lines = this.low ? Math.max(5, Math.floor(weight.lines * 0.55)) : weight.lines;
    for (let i = 0; i < lines; i++) {
      const length = Math.min(size * 3.1, Math.hypot(dx, dy)) * (0.37 + 0.6 * noise(i + v)) * ease(t, 0, 0.6);
      const off = (i % 2 ? -1 : 1) * size * (0.25 + 0.4 * noise(i + v + 20));
      spike(c, -size * 0.18, off, -length, off * 0.22, 1 + size * weight.trailWidth,
        i % 3 === 0 ? ink : i % 2 ? colors.hot : cream);
    }
    c.restore();

    if (this.landed) {
      c.save();
      c.translate(x, y);
      c.globalAlpha = 1 - ease(after, 0.035, 0.21);
      const burst = actor.type === 'r' ? 12 : 9;
      for (let i = 0; i < burst; i++) {
        const a = i * 2.399 + v, r = size * (0.47 + after * (actor.type === 'r' ? 2.4 : 2.0));
        spike(c, r * Math.cos(a), r * 0.46 * Math.sin(a),
          size * 0.51 * Math.cos(a), size * 0.4 * Math.sin(a),
          actor.type === 'r' ? 3.2 : 2.6, colors.bright);
      }
      c.restore();
    }

    // Vary word size so large emphatic lettering doesn't spam every move.
    const emphatic = this.moveCount % 3 === 0 || actor.type === 'n' || actor.type === 'r';
    const emphasis = v % 2 ? ease(t, 0.6, 0.95) : ease(t, 0.06, 0.45);
    c.save();
    c.globalAlpha = emphasis * (1 - ease(after, 0.07, 0.22)) * (emphatic ? 1 : 0.78);
    c.translate(
      clamp(x + (dx < 0 ? 1 : -1) * size * 1.35, size * 1.5, w - size * 1.5),
      clamp(y - size * 0.89, 34, h - 28)
    );
    const wordScale = weight.wordScale * (emphatic ? 1.82 : 1.18);
    wordmark(
      c,
      this.word,
      size * wordScale * (0.72 + 0.28 * emphasis + 0.14 * Math.sin(Math.PI * after / 0.22)),
      colors,
      -0.15 + clamp(dy / (Math.abs(dx) + 50), -0.16, 0.16)
    );
    c.restore();
  }

  private king(actor: PieceRig, w: number, h: number, age: number, camera: T.Camera) {
    const c = this.c, white = actor.color === 'w', colors = palette(actor);
    const end = this.doubleCheck ? 0.96 : 0.84;
    const width = Math.min(w * 0.98, h * 1.04, 880), height = width * 0.275;
    const reveal = this.reduced ? 1 : ease(age, 0, 0.115) - ease(age, end - 0.14, end);
    const art = this.portraits.get(actor.color, 'k', true);
    if (!this.reduced) this.portraits.prepare(actor.color, 'k', false, ease(age, 0.04, end - 0.12), this.low, true);
    const kingY = this.p.copy(actor.root.position).project(camera).y;
    const y = kingY > 0 ? h * 0.72 : h * 0.33;

    c.save();
    c.globalAlpha = this.reduced ? 1 : reveal;
    c.translate(w * 0.5 + (white ? -1 : 1) * (1 - reveal) * width * 0.45, y);
    c.scale(width / 760, height / 200);
    c.rotate(white ? -0.045 : 0.045);
    c.beginPath();
    c.moveTo(-374, -65); c.lineTo(371, -90); c.lineTo(324, 63); c.lineTo(-336, 89); c.closePath();
    stroke(c, ink, 19); stroke(c, cream, 10); stroke(c, this.doubleCheck ? '#ff323a' : ink, 6);
    c.clip();
    const side = white ? -1 : 1;
    const bg = c.createRadialGradient(side * 177, -15, 10, side * 177, -15, 460);
    bg.addColorStop(0, cream);
    bg.addColorStop(0.34, this.doubleCheck ? '#c91c36' : colors.field);
    bg.addColorStop(0.62, colors.deep);
    bg.addColorStop(1, '#991731');
    c.fillStyle = bg;
    c.fillRect(-400, -130, 800, 260);
    for (let i = 0; i < (this.doubleCheck ? 68 : 56); i++) {
      const dy = (noise(i) - 0.5) * 270;
      spike(c, i % 2 ? 380 : -380, dy, (i % 2 ? -1 : 1) * (75 + noise(i + 6) * 200), -dy * 0.44,
        1 + noise(i + 19) * 5, i % 3 ? ink : colors.hot);
    }
    if (this.doubleCheck) {
      // Dual diagonal threat slash indicators for double check
      spike(c, -390, -110, 780, 220, 6, '#ff323a');
      spike(c, -390, 110, 780, -220, 5, cream);
    }
    if (art) {
      c.save();
      c.translate(side * 176, 0);
      c.scale(side, -1);
      const size = this.reduced ? 350 : 325 + 42 * ease(age, 0, 0.65);
      c.shadowColor = ink;
      c.shadowOffsetX = 6;
      c.drawImage(art, -size * 0.5, -size * 0.6, size, size);
      c.restore();
    }
    c.translate(-side * 127, -3);
    wordmark(
      c,
      this.doubleCheck ? 'DOUBLE CHECK!' : 'CHECK!',
      this.doubleCheck ? 420 : (this.reduced ? 324 : 310 + 24 * ease(age, 0.1, 0.21)),
      { ...colors, hot: '#ff323a' },
      -0.076
    );
    c.restore();
  }
}
