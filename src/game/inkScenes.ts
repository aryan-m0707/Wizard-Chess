import * as T from 'three';
import {
  cracks,
  cream,
  halftone,
  ink,
  noise,
  sidePalette,
  spike,
  stroke,
  titleBanner,
  wordmark,
  type Brush,
} from './inkBrush';
import type { InkPortraits } from './inkPortraits';
import type { PieceColor, PieceType } from './types';
import { squareToWorld } from './types';

const { smoothstep: ease, clamp } = T.MathUtils;

export const PROMOTION_TITLES: Record<'q' | 'r' | 'b' | 'n', { title: string; subtitle: string }> = {
  q: { title: 'SOVEREIGN ASCENSION', subtitle: 'The crown awakens in sweeping brilliance.' },
  r: { title: 'FORTRESS AWAKENING', subtitle: 'Bastion stone rises into unyielding iron.' },
  b: { title: 'DIVINE ASCENSION', subtitle: 'Faceted light pierces the diagonal lane.' },
  n: { title: 'PHANTOM REBIRTH', subtitle: 'Steel hooves thunder into midnight legend.' },
};

export type InkSceneKind =
  | {
      type: 'checkmate';
      winner: PieceColor;
      loser: PieceColor;
      checkers: Array<{ color: PieceColor; type: PieceType }>;
      defeatedSquare: string;
      durationMs: number;
    }
  | {
      type: 'promotion';
      color: PieceColor;
      piece: 'q' | 'r' | 'b' | 'n';
      durationMs: number;
    }
  | {
      type: 'endgame';
      outcome: 'victory' | 'defeat' | 'draw';
      winner: PieceColor | null;
      loser: PieceColor | null;
      durationMs: number;
    };

// Dedicated non-blocking Manhwa overlay for Checkmate (Stages A-E),
// Promotion Awakenings (Q/R/B/N), and Endgame Artwork (Victory/Defeat/Draw).
// Reuses cached GLB InkPortraits and pure Canvas 2D vector art.
export class InkScenes {
  private readonly c: Brush = document.createElement('canvas').getContext('2d')!;
  private readonly proj = new T.Vector3();
  private active: InkSceneKind | null = null;
  private start = 0;
  private low = false;
  private reduced = false;

  constructor(private readonly source: HTMLCanvasElement, private readonly portraits: InkPortraits) {
    this.c.canvas.className = 'manhwa-ink manhwa-scene';
    this.c.canvas.setAttribute('aria-hidden', 'true');
  }

  get isActive(): boolean {
    return this.active !== null;
  }

  private mount(scene: InkSceneKind, low: boolean, reduced: boolean): void {
    this.active = scene;
    this.low = low;
    this.reduced = reduced;
    this.start = performance.now();
    if (!this.c.canvas.isConnected) this.source.after(this.c.canvas);
  }

  playCheckmate(
    winner: PieceColor,
    loser: PieceColor,
    checkers: Array<{ color: PieceColor; type: PieceType }>,
    defeatedSquare: string,
    durationMs: number,
    low: boolean,
    reduced: boolean
  ): void {
    const safeCheckers = checkers.length ? checkers.slice(0, 2) : [{ color: winner, type: 'q' as PieceType }];
    this.portraits.prepare(loser, 'k', false, 0, low, true);
    for (const ch of safeCheckers) {
      this.portraits.prepare(ch.color, ch.type, true, 0.5, low);
    }
    this.mount({ type: 'checkmate', winner, loser, checkers: safeCheckers, defeatedSquare, durationMs }, low, reduced);
  }

  playPromotion(color: PieceColor, piece: 'q' | 'r' | 'b' | 'n', low: boolean, reduced: boolean, durationMs = 1550): void {
    this.portraits.prepare(color, 'p', true, 0.25, low);
    this.portraits.prepare(color, piece, true, 0.72, low);
    this.mount({ type: 'promotion', color, piece, durationMs }, low, reduced);
  }

  playEndgame(
    outcome: 'victory' | 'defeat' | 'draw',
    winner: PieceColor | null,
    loser: PieceColor | null,
    low: boolean,
    reduced: boolean,
    durationMs = 2600
  ): void {
    if (outcome === 'draw') {
      this.portraits.prepare('w', 'k', true, 0.2, low);
      this.portraits.prepare('b', 'k', true, 0.2, low);
    } else if (outcome === 'victory' && winner) {
      this.portraits.prepare(winner, 'k', true, 0.55, low);
      this.portraits.prepare(winner, 'q', true, 0.4, low);
      this.portraits.prepare(winner, 'n', true, 0.35, low);
    } else if (loser) {
      this.portraits.prepare(loser, 'k', false, 0.85, low, true);
    }
    this.mount({ type: 'endgame', outcome, winner, loser, durationMs }, low, reduced);
  }

  cancel(): void {
    this.active = null;
    this.c.canvas.remove();
  }

  draw(camera: T.PerspectiveCamera): void {
    const scene = this.active;
    if (!scene) return;
    const elapsed = performance.now() - this.start;
    if (elapsed >= scene.durationMs) {
      this.cancel();
      return;
    }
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
    const u = clamp(elapsed / scene.durationMs, 0, 1);

    if (scene.type === 'checkmate') this.drawCheckmate(c, w, h, u, scene, camera);
    else if (scene.type === 'promotion') this.drawPromotion(c, w, h, u, scene);
    else this.drawEndgame(c, w, h, u, scene);
  }

  private drawCheckmate(
    c: Brush,
    w: number,
    h: number,
    u: number,
    scene: Extract<InkSceneKind, { type: 'checkmate' }>,
    camera: T.PerspectiveCamera
  ): void {
    const winCol = sidePalette(scene.winner);
    const loseCol = sidePalette(scene.loser);
    const dots = halftone(c);
    const unit = Math.min(w, h);
    const whiteLost = scene.loser === 'w';

    if (this.reduced) {
      c.save();
      c.globalAlpha = ease(u, 0, 0.14) * (1 - ease(u, 0.84, 1));
      c.fillStyle = 'rgba(9, 7, 26, 0.62)';
      c.fillRect(0, 0, w, h);
      const art = this.portraits.get(scene.loser, 'k', true);
      if (art) {
        c.save();
        c.translate(w * 0.5, h * 0.44);
        c.scale(1, -1);
        const s = unit * 0.56;
        c.drawImage(art, -s * 0.5, -s * 0.5, s, s);
        c.restore();
      }
      titleBanner(c, 'CHECKMATE!', Math.min(w * 0.86, unit * 1.15), winCol, 1, -0.05, 0, 6);
      c.restore();
      return;
    }

    // Stage A (0.00-0.18): Final Move Pressure & Environmental Darkening
    if (u < 0.78) {
      const dark = ease(u, 0, 0.12) * (1 - ease(u, 0.62, 0.78));
      c.save();
      c.globalAlpha = 0.64 * dark;
      c.fillStyle = ink;
      c.fillRect(0, 0, w, h);
      c.restore();
      if (u < 0.24) {
        const rays = this.low ? 22 : 44;
        c.save();
        c.globalAlpha = ease(u, 0, 0.08) * (1 - ease(u, 0.14, 0.24));
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2 + u * 0.4;
          const r = Math.hypot(w, h) * 0.55;
          spike(c, w * 0.5 + Math.cos(a) * r, h * 0.5 + Math.sin(a) * r,
            -Math.cos(a) * unit * (0.18 + noise(i) * 0.3), -Math.sin(a) * unit * (0.18 + noise(i) * 0.3),
            1.5 + noise(i + 5) * 4, i % 3 ? ink : winCol.bright);
        }
        c.restore();
      }
    }

    // Stage B (0.15-0.44): The King Realizes Defeat — Large Portrait & Fractured Border
    if (u >= 0.14 && u < 0.48) {
      const bu = (u - 0.14) / 0.34;
      const alpha = ease(bu, 0, 0.15) * (1 - ease(bu, 0.8, 1));
      const kingPose = ease(bu, 0, 0.72);
      this.portraits.prepare(scene.loser, 'k', false, kingPose, this.low, true);
      const art = this.portraits.get(scene.loser, 'k', true);
      const panelW = Math.min(w * 0.86, unit * 1.18);
      const panelH = Math.min(h * 0.62, panelW * 0.62);
      const dir = whiteLost ? -1 : 1;
      c.save();
      c.globalAlpha = alpha;
      c.translate(w * 0.5 + dir * (1 - ease(bu, 0, 0.18)) * panelW * 0.28, h * 0.47);
      c.rotate(dir * 0.032);
      c.beginPath();
      c.moveTo(-panelW * 0.5, -panelH * 0.45);
      c.lineTo(panelW * 0.48, -panelH * 0.5);
      c.lineTo(panelW * 0.52, panelH * 0.46);
      c.lineTo(-panelW * 0.47, panelH * 0.51);
      c.closePath();
      stroke(c, ink, 22);
      stroke(c, cream, 10);
      stroke(c, winCol.hot, 4);
      c.clip();
      const grad = c.createRadialGradient(-dir * panelW * 0.15, 0, 20, 0, 0, panelW * 0.62);
      grad.addColorStop(0, loseCol.field);
      grad.addColorStop(0.58, loseCol.deep);
      grad.addColorStop(1, ink);
      c.fillStyle = grad;
      c.fillRect(-panelW, -panelH, panelW * 2, panelH * 2);
      if (dots) { c.fillStyle = dots; c.fillRect(-panelW, -panelH, panelW * 2, panelH * 2); }
      // Opposite faction rim light sweep across defeated king
      c.fillStyle = winCol.hot + '2e';
      c.fillRect(dir > 0 ? -panelW : 0, -panelH, panelW, panelH * 2);
      for (let i = 0; i < (this.low ? 20 : 42); i++) {
        const dy = (noise(i) - 0.5) * panelH * 1.4;
        spike(c, i % 2 ? -panelW * 0.52 : panelW * 0.52, dy,
          (i % 2 ? 1 : -1) * panelW * (0.2 + noise(i + 4) * 0.25), -dy * 0.3, 1.5 + noise(i + 9) * 3.5,
          i % 4 ? ink : winCol.bright);
      }
      if (art) {
        c.save();
        c.translate(dir * panelW * 0.06, panelH * 0.08);
        c.scale(dir * -1, -1);
        const s = panelH * (1.28 + 0.12 * ease(bu, 0.2, 0.9));
        c.shadowColor = winCol.hot;
        c.shadowOffsetX = -dir * 8;
        c.drawImage(art, -s * 0.5, -s * 0.55, s, s);
        c.restore();
      }
      c.restore();
    }

    // Stage C (0.40-0.78): Final Split-Panel Composition (Actual Checkers vs Defeated King)
    if (u >= 0.38 && u < 0.80) {
      const cu = (u - 0.38) / 0.42;
      const alpha = ease(cu, 0, 0.14) * (1 - ease(cu, 0.82, 1));
      const slide = ease(cu, 0, 0.2);
      c.save();
      c.globalAlpha = alpha;
      // Right/Left opposing panels
      const kingSide = whiteLost ? 1 : -1;
      const bandY = h * 0.46;
      const bandH = Math.min(h * 0.48, unit * 0.62);

      // Defeated King panel
      c.save();
      c.beginPath();
      c.moveTo(w * 0.5 - kingSide * 18, bandY - bandH * 0.55);
      c.lineTo(kingSide > 0 ? w : 0, bandY - bandH * 0.44);
      c.lineTo(kingSide > 0 ? w : 0, bandY + bandH * 0.55);
      c.lineTo(w * 0.5 + kingSide * 32, bandY + bandH * 0.46);
      c.closePath();
      stroke(c, ink, 16);
      stroke(c, cream, 7);
      c.clip();
      c.fillStyle = loseCol.deep;
      c.fillRect(0, bandY - bandH, w, bandH * 2);
      const kArt = this.portraits.get(scene.loser, 'k', true);
      if (kArt) {
        c.save();
        c.translate(w * (0.5 + kingSide * 0.24) + kingSide * (1 - slide) * w * 0.2, bandY + bandH * 0.04);
        c.scale(-kingSide, -1);
        const ks = bandH * 1.48;
        c.drawImage(kArt, -ks * 0.5, -ks * 0.58, ks, ks);
        c.restore();
      }
      c.restore();

      // Checking piece(s) panel (handles single checkmate AND double checkmate!)
      const count = scene.checkers.length;
      c.save();
      c.beginPath();
      c.moveTo(w * 0.5 - kingSide * 18, bandY - bandH * 0.55);
      c.lineTo(kingSide > 0 ? 0 : w, bandY - bandH * 0.62);
      c.lineTo(kingSide > 0 ? 0 : w, bandY + bandH * 0.38);
      c.lineTo(w * 0.5 + kingSide * 32, bandY + bandH * 0.46);
      c.closePath();
      stroke(c, ink, 18);
      stroke(c, cream, 8);
      c.clip();
      const wg = c.createLinearGradient(0, bandY - bandH * 0.5, w, bandY + bandH * 0.5);
      wg.addColorStop(0, winCol.field);
      wg.addColorStop(0.55, winCol.hot);
      wg.addColorStop(1, winCol.deep);
      c.fillStyle = wg;
      c.fillRect(0, bandY - bandH, w, bandH * 2);
      if (dots) { c.fillStyle = dots; c.fillRect(0, bandY - bandH, w, bandH * 2); }
      scene.checkers.forEach((checker, idx) => {
        this.portraits.prepare(checker.color, checker.type, true, clamp(cu * 1.1, 0, 1), this.low);
        const art = this.portraits.get(checker.color, checker.type);
        if (!art) return;
        const spread = count === 2 ? (idx === 0 ? -0.11 : 0.08) : 0;
        const cx = w * (0.5 - kingSide * (0.24 + spread)) - kingSide * (1 - slide) * w * 0.2;
        c.save();
        c.translate(cx, bandY + (count === 2 ? (idx === 0 ? -bandH * 0.08 : bandH * 0.14) : 0));
        c.scale(kingSide, -1);
        const cs = bandH * (count === 2 ? 1.15 : 1.52);
        c.shadowColor = ink;
        c.shadowOffsetX = 6;
        c.drawImage(art, -cs * 0.5, -cs * 0.58, cs, cs);
        c.restore();
      });
      c.restore();

      // Decisive fracture slash along split diagonal
      cracks(c, w * 0.5, bandY, unit * 0.28, 10, ease(cu, 0.06, 0.35), winCol, 17);
      c.restore();
    }

    // Stage D (0.48-0.86): Custom CHECKMATE! Typography with Staggered Entrances
    if (u >= 0.46 && u < 0.88) {
      const du = (u - 0.46) / 0.42;
      const alpha = ease(du, 0, 0.08) * (1 - ease(du, 0.82, 1));
      const shake = du < 0.28 ? (1 - du / 0.28) * 10 : 0;
      c.save();
      c.globalAlpha = alpha;
      c.translate(w * 0.5 + (noise(du * 120) - 0.5) * shake, h * (0.54 + (1 - ease(du, 0, 0.18)) * -0.04));
      titleBanner(c, 'CHECKMATE!', Math.min(w * 0.9, unit * 1.28), winCol, ease(du, 0, 0.55), -0.06, du < 0.25 ? 0.5 : 0, 9);
      c.restore();
    }

    // Stage E (0.68-1.00): Royal Defeat Board Cracks & Drifting Ink Fragments
    if (u >= 0.65) {
      const eu = (u - 0.65) / 0.35;
      const world = squareToWorld(scene.defeatedSquare).setY(0.12);
      this.proj.copy(world).project(camera);
      if (Math.abs(this.proj.z) < 1) {
        const kx = (1 + this.proj.x) * w * 0.5;
        const ky = (1 - this.proj.y) * h * 0.5;
        c.save();
        c.globalAlpha = (1 - ease(eu, 0.65, 1)) * 0.9;
        cracks(c, kx, ky, unit * 0.24, this.low ? 8 : 14, ease(eu, 0, 0.35), loseCol, 91);
        for (let i = 0; i < (this.low ? 10 : 20); i++) {
          const a = i * 2.39996;
          const dist = unit * (0.04 + eu * (0.14 + noise(i) * 0.22));
          spike(c, kx + Math.cos(a) * dist, ky + Math.sin(a) * dist * 0.6 - eu * unit * 0.08,
            Math.cos(a) * 14, Math.sin(a) * 10 - 6, 3 + noise(i + 4) * 3, i % 3 ? ink : winCol.bright);
        }
        c.restore();
      }
    }
  }

  private drawPromotion(
    c: Brush,
    w: number,
    h: number,
    u: number,
    scene: Extract<InkSceneKind, { type: 'promotion' }>
  ): void {
    const col = sidePalette(scene.color);
    const meta = PROMOTION_TITLES[scene.piece];
    const unit = Math.min(w, h);
    const dots = halftone(c);
    const reveal = ease(u, 0.32, 0.62);
    const alpha = this.reduced ? ease(u, 0, 0.14) * (1 - ease(u, 0.82, 1)) : ease(u, 0, 0.1) * (1 - ease(u, 0.86, 1));

    c.save();
    c.globalAlpha = alpha;
    // Soft focus backdrop
    c.fillStyle = 'rgba(9, 7, 26, 0.48)';
    c.fillRect(0, 0, w, h);

    // Narrow vertical awakening panel with piece-specific shape
    const pw = Math.min(w * 0.56, unit * 0.62);
    const ph = Math.min(h * 0.66, unit * 0.82);
    c.save();
    c.translate(w * 0.5, h * 0.44);
    c.beginPath();
    if (scene.piece === 'q') {
      // Sweeping royal arch panel
      c.moveTo(-pw * 0.52, -ph * 0.44);
      c.quadraticCurveTo(0, -ph * 0.62, pw * 0.52, -ph * 0.44);
      c.lineTo(pw * 0.44, ph * 0.48);
      c.lineTo(-pw * 0.44, ph * 0.48);
    } else if (scene.piece === 'r') {
      // Heavy fortress monolith panel
      c.rect(-pw * 0.48, -ph * 0.46, pw * 0.96, ph * 0.92);
    } else if (scene.piece === 'b') {
      // Sharp diagonal prism panel
      c.moveTo(-pw * 0.36, -ph * 0.52);
      c.lineTo(pw * 0.54, -ph * 0.34);
      c.lineTo(pw * 0.36, ph * 0.52);
      c.lineTo(-pw * 0.54, ph * 0.34);
    } else {
      // Dynamic slanted Knight panel
      c.moveTo(-pw * 0.42, -ph * 0.5);
      c.lineTo(pw * 0.54, -ph * 0.42);
      c.lineTo(pw * 0.42, ph * 0.5);
      c.lineTo(-pw * 0.54, ph * 0.42);
    }
    c.closePath();
    stroke(c, ink, 20);
    stroke(c, cream, 8);
    stroke(c, col.bright, 3);
    c.clip();

    const grad = c.createRadialGradient(0, -ph * 0.1, 10, 0, 0, ph * 0.65);
    grad.addColorStop(0, cream);
    grad.addColorStop(0.28, col.bright);
    grad.addColorStop(0.64, col.field);
    grad.addColorStop(1, col.deep);
    c.fillStyle = grad;
    c.fillRect(-pw, -ph, pw * 2, ph * 2);
    if (dots) { c.fillStyle = dots; c.fillRect(-pw, -ph, pw * 2, ph * 2); }

    if (!this.reduced) {
      const rays = this.low ? 14 : 28;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2 + u * (scene.piece === 'q' ? 0.9 : scene.piece === 'n' ? 1.3 : 0.25);
        spike(c, Math.cos(a) * pw * 0.72, Math.sin(a) * ph * 0.72,
          -Math.cos(a) * pw * 0.45, -Math.sin(a) * ph * 0.45, 2 + noise(i) * 4, i % 3 ? cream : col.hot);
      }
    }

    // Brief Pawn opening before silhouette awakens into promoted piece
    const pawnArt = this.portraits.get(scene.color, 'p');
    const promoArt = this.portraits.get(scene.color, scene.piece);
    if (u < 0.38 && pawnArt) {
      c.save();
      c.globalAlpha = 1 - ease(u, 0.22, 0.38);
      c.scale(1, -1);
      const ps = ph * 0.92;
      c.drawImage(pawnArt, -ps * 0.5, -ps * 0.56, ps, ps);
      c.restore();
    }
    if (promoArt && u >= 0.2) {
      c.save();
      c.scale(1, -1);
      const s = ph * (0.98 + 0.14 * reveal);
      if (reveal < 0.65) {
        c.filter = `brightness(${(0.08 + reveal * 1.4).toFixed(2)})`;
      }
      c.drawImage(promoArt, -s * 0.5, -s * 0.58, s, s);
      c.filter = 'none';
      c.restore();
    }
    c.restore();

    // Custom awakening title underneath panel
    c.save();
    c.translate(w * 0.5, h * 0.8);
    titleBanner(c, meta.title, Math.min(w * 0.84, unit * 1.08), col, this.reduced ? 1 : ease(u, 0.28, 0.75), -0.04, 0, 6);
    c.restore();
    c.restore();
  }

  private drawEndgame(
    c: Brush,
    w: number,
    h: number,
    u: number,
    scene: Extract<InkSceneKind, { type: 'endgame' }>
  ): void {
    const unit = Math.min(w, h);
    const alpha = ease(u, 0, 0.16) * (1 - ease(u, 0.84, 1));
    const dots = halftone(c);
    c.save();
    c.globalAlpha = alpha;

    if (scene.outcome === 'draw') {
      const colW = sidePalette('w'), colB = sidePalette('b');
      const bandY = h * 0.25, bandH = Math.min(h * 0.36, unit * 0.44);
      // Left White King
      c.save();
      c.beginPath();
      c.moveTo(0, bandY - bandH * 0.5);
      c.lineTo(w * 0.51, bandY - bandH * 0.44);
      c.lineTo(w * 0.49, bandY + bandH * 0.52);
      c.lineTo(0, bandY + bandH * 0.45);
      c.closePath();
      stroke(c, ink, 14); stroke(c, cream, 6); c.clip();
      c.fillStyle = colW.deep; c.fillRect(0, 0, w, h);
      if (dots) { c.fillStyle = dots; c.fillRect(0, 0, w, h); }
      const wArt = this.portraits.get('w', 'k');
      if (wArt) { c.save(); c.translate(w * 0.3, bandY); c.scale(1, -1); const s = bandH * 1.3; c.drawImage(wArt, -s * 0.5, -s * 0.58, s, s); c.restore(); }
      c.restore();

      // Right Black King
      c.save();
      c.beginPath();
      c.moveTo(w * 0.51, bandY - bandH * 0.44);
      c.lineTo(w, bandY - bandH * 0.5);
      c.lineTo(w, bandY + bandH * 0.45);
      c.lineTo(w * 0.49, bandY + bandH * 0.52);
      c.closePath();
      stroke(c, ink, 14); stroke(c, cream, 6); c.clip();
      c.fillStyle = colB.deep; c.fillRect(0, 0, w, h);
      if (dots) { c.fillStyle = dots; c.fillRect(0, 0, w, h); }
      const bArt = this.portraits.get('b', 'k');
      if (bArt) { c.save(); c.translate(w * 0.7, bandY); c.scale(-1, -1); const s = bandH * 1.3; c.drawImage(bArt, -s * 0.5, -s * 0.58, s, s); c.restore(); }
      c.restore();

      c.save();
      c.translate(w * 0.5, bandY + bandH * 0.56);
      wordmark(c, 'DRAW', Math.min(w * 0.46, unit * 0.56), { ...colW, hot: '#d7a955' }, -0.04);
      c.restore();
    } else if (scene.outcome === 'victory' && scene.winner) {
      const col = sidePalette(scene.winner);
      const bandY = h * 0.23, bandH = Math.min(h * 0.36, unit * 0.46);
      c.save();
      c.beginPath();
      c.moveTo(w * 0.08, bandY - bandH * 0.46);
      c.lineTo(w * 0.92, bandY - bandH * 0.54);
      c.lineTo(w * 0.88, bandY + bandH * 0.48);
      c.lineTo(w * 0.12, bandY + bandH * 0.52);
      c.closePath();
      stroke(c, ink, 16); stroke(c, cream, 7); c.clip();
      const grad = c.createRadialGradient(w * 0.5, bandY, 18, w * 0.5, bandY, w * 0.5);
      grad.addColorStop(0, cream); grad.addColorStop(0.32, col.bright); grad.addColorStop(0.7, col.field); grad.addColorStop(1, col.deep);
      c.fillStyle = grad; c.fillRect(0, 0, w, h);
      if (dots) { c.fillStyle = dots; c.fillRect(0, 0, w, h); }
      const qArt = this.portraits.get(scene.winner, 'q');
      const nArt = this.portraits.get(scene.winner, 'n');
      const kArt = this.portraits.get(scene.winner, 'k');
      if (qArt) { c.save(); c.globalAlpha = 0.72; c.translate(w * 0.28, bandY + bandH * 0.08); c.scale(1, -1); const s = bandH * 1.1; c.drawImage(qArt, -s * 0.5, -s * 0.58, s, s); c.restore(); }
      if (nArt) { c.save(); c.globalAlpha = 0.72; c.translate(w * 0.72, bandY + bandH * 0.08); c.scale(-1, -1); const s = bandH * 1.15; c.drawImage(nArt, -s * 0.5, -s * 0.58, s, s); c.restore(); }
      if (kArt) { c.save(); c.translate(w * 0.5, bandY + bandH * 0.02); c.scale(1, -1); const s = bandH * 1.4; c.drawImage(kArt, -s * 0.5, -s * 0.58, s, s); c.restore(); }
      c.restore();

      c.save();
      c.translate(w * 0.5, bandY + bandH * 0.52);
      titleBanner(c, 'VICTORY!', Math.min(w * 0.68, unit * 0.85), col, this.reduced ? 1 : ease(u, 0.05, 0.42), -0.05, 0, 7);
      c.restore();
    } else if (scene.loser) {
      const col = sidePalette(scene.loser);
      const bandY = h * 0.23, bandH = Math.min(h * 0.34, unit * 0.42);
      c.save();
      c.beginPath();
      c.moveTo(w * 0.14, bandY - bandH * 0.45);
      c.lineTo(w * 0.86, bandY - bandH * 0.5);
      c.lineTo(w * 0.82, bandY + bandH * 0.48);
      c.lineTo(w * 0.18, bandY + bandH * 0.52);
      c.closePath();
      stroke(c, ink, 16); stroke(c, '#6f6b82', 5); c.clip();
      c.fillStyle = '#120e1c'; c.fillRect(0, 0, w, h);
      const kArt = this.portraits.get(scene.loser, 'k', true);
      if (kArt) { c.save(); c.globalAlpha = 0.82; c.translate(w * 0.5, bandY + bandH * 0.1); c.scale(1, -1); const s = bandH * 1.3; c.drawImage(kArt, -s * 0.5, -s * 0.58, s, s); c.restore(); }
      cracks(c, w * 0.5, bandY, unit * 0.22, 8, 1, col, 44);
      c.restore();

      c.save();
      c.translate(w * 0.5, bandY + bandH * 0.5);
      titleBanner(c, 'DEFEAT', Math.min(w * 0.58, unit * 0.72), { ...col, bright: '#ff96a8', hot: '#c93855' }, this.reduced ? 1 : ease(u, 0.05, 0.42), -0.04, 0, 6);
      c.restore();
    }
    c.restore();
  }
}
