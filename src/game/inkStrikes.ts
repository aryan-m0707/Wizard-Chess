import { MathUtils } from 'three';
import type { PieceType } from './types';
import { cracks, cream, ink, noise, spike, stroke, type Brush, type sun } from './inkBrush';

export interface AttackVariantMeta {
  name: string;
  description: string;
  word: string;
}

export const attackVariants: Record<PieceType, readonly [AttackVariantMeta, AttackVariantMeta, AttackVariantMeta]> = {
  p: [
    { name: 'Twin Fang', description: 'Two swift cuts cross over the defender.', word: 'SLASH!' },
    { name: 'Crosscut Rush', description: 'Triple jagged blitz strikes rake diagonally.', word: 'SHHK!' },
    { name: 'Silent Execution', description: 'One razor-thin horizontal severing flash.', word: 'SLICE!' },
  ],
  n: [
    { name: 'Phantom Charge', description: 'A vaulted mace strike drives a ring across the board.', word: 'KRAK!' },
    { name: 'Skybreaker', description: 'A descending meteor slam shatters the tile.', word: 'CRASH!' },
    { name: 'Midnight Cavalry', description: 'Curved phantom hoof streaks slice through the target.', word: 'STRIKE!' },
  ],
  r: [
    { name: 'Bastion Break', description: 'A shield rush tears open a fan of ink fractures.', word: 'THOOM!' },
    { name: 'Iron Avalanche', description: 'Cascading block impacts crush straight forward.', word: 'CRUSH!' },
    { name: 'Fortress Collapse', description: 'Towering stone pillars split outward into rubble.', word: 'SHATTER!' },
  ],
  b: [
    { name: 'Prism Lance', description: 'A faceted spear pierces the guard.', word: 'PIERCE!' },
    { name: 'Sacred Severance', description: 'Twin diagonal cross-beams carve a diamond.', word: 'CLEAVE!' },
    { name: 'Judgment Line', description: 'A blinding vertical-angled needle flashes across.', word: 'SEAR!' },
  ],
  q: [
    { name: 'Eclipse Waltz', description: 'Orbiting crescents close around the target.', word: 'SWEEP!' },
    { name: 'Crimson Dominion', description: 'A sovereign ring bursts royal thorn spikes.', word: 'REIGN!' },
    { name: 'Sovereign Tempest', description: 'Spiral cyclone arcs engulf the defender.', word: 'STORM!' },
  ],
  k: [
    { name: 'Crownfall', description: 'The royal blade falls through a five-point crown.', word: 'CLASH!' },
    { name: 'Royal Execution', description: 'A wide horizontal guillotine arc severs the line.', word: 'FALL!' },
    { name: 'Last Sovereign', description: 'A radiant star-crown detonation claims the square.', word: 'END!' },
  ],
};

// Backwards-compatible default tuple export for existing callers.
export const attacks = {
  p: ['Twin Fang', 'Two swift cuts cross over the defender.', 'SLASH!'],
  n: ['Phantom Charge', 'A vaulted mace strike drives a ring across the board.', 'KRAK!'],
  r: ['Bastion Break', 'A shield rush tears open a fan of ink fractures.', 'THOOM!'],
  b: ['Prism Lance', 'A faceted spear pierces the guard.', 'PIERCE!'],
  q: ['Eclipse Waltz', 'Orbiting crescents close around the target.', 'SWEEP!'],
  k: ['Crownfall', 'The royal blade falls through a five-point crown.', 'CLASH!'],
} as const;

const { smoothstep: ease } = MathUtils;
const { PI } = Math;

// Point of contact is the local origin. All strokes scale with the shorter
// viewport dimension; styleIndex selects 1 of 3 distinct compositions per piece.
export function strike(
  c: Brush,
  piece: PieceType,
  colors: typeof sun,
  d: number,
  unit: number,
  sourceX: number,
  sourceY: number,
  variant: number,
  styleIndex = 0
) {
  if (d < -0.5 || d > 0.46) return;
  const press = ease(d, -0.38, 0), fly = ease(d, 0, 0.44);
  const radius = unit * 0.21;
  const hand = variant % 2 ? -1 : 1;
  const style = ((styleIndex % 3) + 3) % 3;

  c.save();
  c.scale(radius, radius);
  c.lineJoin = 'round';
  c.globalAlpha = ease(d, -0.5, -0.22) * (1 - ease(d, 0.16, 0.45));

  function blade(angle: number, u: number, width: number, tint: string) {
    if (!u) return;
    c.save();
    c.rotate(angle);
    c.scale(u, width);
    c.beginPath();
    c.moveTo(-1.68, 0.26);
    c.quadraticCurveTo(-0.27, -0.44, 1.65, -0.14);
    c.quadraticCurveTo(0.25, -0.14, -0.5, 0.09);
    c.lineTo(-0.21, -0.055);
    c.closePath();
    stroke(c, ink, 0.052);
    c.fillStyle = tint;
    c.fill();
    spike(c, -0.84, -0.01, 1.89, -0.18, 0.029, cream);
    spike(c, -1.03, 0.21, 1.54, -0.21, 0.014, colors.bright);
    c.restore();
  }

  function wave(u: number, slope: number, scale = 1) {
    if (!u) return;
    c.save();
    c.globalAlpha *= 1 - u;
    c.rotate(hand * 0.09);
    c.scale(scale, slope * scale);
    c.beginPath();
    c.arc(0, 0, 0.15 + u * 1.55, 0, PI * 2);
    stroke(c, ink, 0.18);
    stroke(c, colors.hot, 0.125);
    stroke(c, cream, 0.049);
    c.restore();
  }

  switch (piece) {
    case 'p':
      if (style === 1) {
        // Crosscut Rush: 3 staggered tight diagonal blitz slashes
        blade(hand * 0.55, ease(d, -0.32, -0.15), 0.72, colors.hot);
        blade(hand * 0.92, ease(d, -0.2, -0.04), 0.78, cream);
        blade(-hand * 0.45, ease(d, -0.1, 0.05), 0.95, colors.bright);
      } else if (style === 2) {
        // Silent Execution: razor horizontal severing flash line
        const u = ease(d, -0.18, 0.04);
        c.save();
        c.rotate(hand * 0.06);
        spike(c, -2.1 * u, 0, 4.2 * u, 0, 0.22 * (1 - fly * 0.7), ink);
        spike(c, -2.0 * u, 0, 4.0 * u, 0, 0.09 * (1 - fly * 0.5), cream);
        spike(c, -1.7 * u, 0, 3.4 * u, 0, 0.04, colors.hot);
        wave(ease(d, -0.02, 0.35), 0.2, 0.85);
        c.restore();
      } else {
        // Twin Fang (original)
        blade(hand * 0.81, ease(d, -0.29, -0.12), 1, colors.hot);
        blade(-hand * 0.61, ease(d, -0.13, 0.025), 1.15, colors.bright);
      }
      break;

    case 'n':
      if (style === 1) {
        // Skybreaker: descending vertical meteor slam + star fractures
        const drop = ease(d, -0.28, 0.02);
        c.save();
        c.translate(0, -1.7 + drop * 1.7);
        spike(c, 0, -1.4, 0, 1.5, 0.24, colors.hot);
        spike(c, 0, -1.2, 0, 1.3, 0.1, cream);
        c.restore();
        cracks(c, 0, 0.18, 1.65, 10, ease(d, -0.02, 0.3), colors, 31);
        wave(ease(d, 0, 0.38), 0.28, 1.2);
      } else if (style === 2) {
        // Midnight Cavalry: twin curved sweeping crescent hoof trails
        for (let i = 0; i < 3; i++) {
          c.save();
          c.rotate(hand * (0.45 + i * 0.34));
          c.beginPath();
          c.arc(-0.3, 0.2, 0.85 + i * 0.28, -PI * 0.65, -PI * 0.65 + ease(d, -0.26 + i * 0.04, 0.08) * PI * 1.1);
          stroke(c, ink, 0.14 - i * 0.02);
          stroke(c, i === 1 ? cream : colors.hot, 0.065);
          c.restore();
        }
        wave(ease(d, -0.02, 0.36), 0.35);
      } else {
        // Phantom Charge (original)
        wave(ease(d, -0.026, 0.36), 0.33);
        wave(ease(d, 0.07, 0.43), 0.28);
        blade(hand * 1.18, ease(d, -0.14, 0), 0.62, colors.hot);
      }
      break;

    case 'r':
      if (style === 1) {
        // Iron Avalanche: 3 stacked advancing impact walls
        for (let i = 0; i < 3; i++) {
          const u = ease(d, -0.26 + i * 0.08, 0.02 + i * 0.08);
          if (!u) continue;
          const x = hand * (-1.3 + i * 0.65 + u * 0.55);
          c.save();
          c.translate(x, 0.15 - i * 0.1);
          c.fillStyle = i % 2 ? colors.hot : colors.field;
          c.strokeStyle = ink;
          c.lineWidth = 0.07;
          c.beginPath();
          c.rect(-0.22, -0.95, 0.44, 1.4);
          c.fill();
          c.stroke();
          c.restore();
        }
        wave(ease(d, -0.02, 0.38), 0.45, 1.15);
      } else if (style === 2) {
        // Fortress Collapse: tall vertical shatter slabs tilting outward
        c.translate(0, 0.2);
        cracks(c, 0, 0, 1.9, 12, ease(d, -0.05, 0.28), colors, 52);
        for (let i = -2; i <= 2; i++) {
          c.save();
          c.translate(i * 0.34, -0.35 + fly * 0.45 * Math.abs(i));
          c.rotate(i * (0.14 + fly * 0.45));
          c.fillStyle = i % 2 ? colors.hot : colors.bright;
          c.strokeStyle = ink;
          c.lineWidth = 0.05;
          c.fillRect(-0.12, -0.65, 0.24, 0.9);
          c.strokeRect(-0.12, -0.65, 0.24, 0.9);
          c.restore();
        }
      } else {
        // Bastion Break (original)
        c.translate(0, 0.24);
        wave(ease(d, -0.04, 0.36), 0.41);
        wave(ease(d, 0.03, 0.44), 0.49);
        for (let i = 0; i < 12; i++) {
          c.save();
          c.scale(1, 0.52);
          c.rotate(i * 0.524 + hand * 0.26);
          const length = (1 + noise(i) * 0.92) * ease(d, -0.06, 0.14);
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(length * 0.46, -0.095);
          c.lineTo(length * 0.38, 0.042);
          c.lineTo(length, 0.115);
          stroke(c, ink, 0.09);
          stroke(c, colors.bright, 0.022);
          c.translate(length, -0.96 * fly * noise(i + 5));
          c.rotate(i + fly * 4);
          c.fillStyle = i % 2 ? colors.field : colors.hot;
          c.fillRect(-0.054, -0.074, 0.118, 0.15);
          c.strokeStyle = ink;
          c.lineWidth = 0.021;
          c.strokeRect(-0.054, -0.074, 0.118, 0.15);
          c.restore();
        }
      }
      break;

    case 'b': {
      const span = Math.hypot(sourceX, sourceY) / radius;
      c.rotate(Math.atan2(-sourceY, -sourceX));
      if (style === 1) {
        // Sacred Severance: twin crossed prism blades creating a diamond seal
        for (const ang of [0.46, -0.46]) {
          c.save();
          c.rotate(ang);
          const u = ease(d, -0.22, 0.05);
          spike(c, -1.8 * u, 0, 3.6 * u, 0, 0.17, ink);
          spike(c, -1.7 * u, 0, 3.4 * u, 0, 0.08, colors.hot);
          spike(c, -1.6 * u, 0, 3.2 * u, 0, 0.032, cream);
          c.restore();
        }
        c.beginPath();
        const r = 0.52 * ease(d, -0.05, 0.25);
        c.moveTo(0, -r); c.lineTo(r * 0.72, 0); c.lineTo(0, r); c.lineTo(-r * 0.72, 0); c.closePath();
        stroke(c, ink, 0.08); stroke(c, cream, 0.03);
      } else if (style === 2) {
        // Judgment Line: sharp piercing lance + sunburst ticks
        const head = (ease(d, -0.32, 0.02) - 1) * span + 0.65 * press;
        spike(c, head, 0, -span, 0, 0.22, ink);
        spike(c, head, 0, -span, 0, 0.09, cream);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * PI * 2 + fly * 0.4;
          spike(c, 0, 0, Math.cos(a) * 1.15 * ease(d, -0.03, 0.28), Math.sin(a) * 1.15 * ease(d, -0.03, 0.28), 0.045, colors.bright);
        }
      } else {
        // Prism Lance (original)
        const head = (ease(d, -0.29, 0.04) - 1) * span + 0.54 * press;
        for (const sign of [-1, 1]) {
          spike(c, head - 0.5, sign * 0.13, -span * 0.81, -sign * 0.12, 0.022, colors.bright);
        }
        c.beginPath();
        c.moveTo(head, 0); c.lineTo(head - 0.71, 0.16);
        c.lineTo(-span, 0); c.lineTo(head - 0.71, -0.16);
        c.closePath();
        stroke(c, ink, 0.073);
        c.fillStyle = colors.hot;
        c.fill();
        spike(c, head - 0.71, 0, 0.71, 0, 0.124, cream);
        spike(c, head - 0.71, 0, -span * 0.67, 0, 0.064, colors.bright);
        for (let i = 0; i < 4; i++) {
          c.translate(-0.46, 0);
          c.beginPath();
          c.ellipse(head, 0, 0.11, 0.35 + 0.07 * i, 0, 0, 2 * PI);
          stroke(c, ink, 0.055);
          stroke(c, colors.bright, 0.023);
        }
      }
      break;
    }

    case 'q':
      if (style === 1) {
        // Crimson Dominion: sovereign thorn ring bursting outward
        const r = 0.2 + ease(d, -0.18, 0.3) * 1.45;
        c.beginPath();
        c.arc(0, 0, r, 0, PI * 2);
        stroke(c, ink, 0.14);
        stroke(c, colors.hot, 0.06);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * PI * 2 + hand * press * 0.5;
          spike(c, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4,
            Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, 0.09, i % 2 ? cream : colors.bright);
        }
      } else if (style === 2) {
        // Sovereign Tempest: double spiral ribbon cyclone
        c.rotate(hand * (press * 2.1 + fly * 1.4));
        for (let ring = 0; ring < 2; ring++) {
          for (let i = 0; i < 4; i++) {
            c.rotate(PI / 2);
            c.beginPath();
            c.arc(0, 0, 0.65 + ring * 0.45 + fly * 0.45, 0, 0.95);
            stroke(c, ink, 0.12);
            stroke(c, ring === 0 ? cream : colors.hot, 0.055);
          }
        }
      } else {
        // Eclipse Waltz (original)
        c.rotate(hand * (press * 1.43 + fly * 0.62));
        for (let i = 0; i < 6; i++) {
          c.rotate(PI / 3);
          c.save();
          c.translate(1.32 - press * 0.88 + fly * 0.7, 0);
          c.rotate(-hand * 0.52);
          c.beginPath();
          c.moveTo(0, -0.58);
          c.quadraticCurveTo(0.57, 0, 0, 0.58);
          c.quadraticCurveTo(0.24, -0.1, 0, -0.58);
          stroke(c, ink, 0.075);
          c.fillStyle = i % 2 ? cream : colors.hot;
          c.fill();
          spike(c, 0.42, 0, 0.29, 0, 0.043, colors.bright);
          spike(c, 0.5, -0.1, 0, 0.24, 0.028, cream);
          c.restore();
        }
      }
      break;

    case 'k':
      if (style === 1) {
        // Royal Execution: wide sweeping guillotine blade arc
        const u = ease(d, -0.22, 0.06);
        c.save();
        c.rotate(hand * (-0.35 + u * 0.7));
        c.beginPath();
        c.arc(0, 0.25, 1.45, -PI * 0.85, -PI * 0.15);
        stroke(c, ink, 0.22 * (1 - fly * 0.4));
        stroke(c, colors.hot, 0.11);
        stroke(c, cream, 0.04);
        c.restore();
        cracks(c, 0, 0.15, 1.4, 8, ease(d, 0, 0.35), colors, 88);
      } else if (style === 2) {
        // Last Sovereign: blazing 8-point crown star burst
        const r = 0.25 + ease(d, -0.14, 0.26) * 1.5;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * PI * 2;
          const len = i % 2 ? r * 0.7 : r * 1.25;
          spike(c, 0, 0, Math.cos(a) * len, Math.sin(a) * len, 0.16, ink);
          spike(c, 0, 0, Math.cos(a) * len * 0.9, Math.sin(a) * len * 0.9, 0.08, i % 2 ? colors.bright : cream);
        }
        wave(ease(d, -0.02, 0.38), 0.36, 1.25);
      } else {
        // Crownfall (original)
        c.rotate(hand * -0.23);
        c.translate(0, -1.42 + 1.82 * ease(d, -0.21, 0.04));
        c.beginPath();
        c.moveTo(0, 0.26); c.lineTo(-0.16, -0.12); c.lineTo(-0.19, -1.35);
        c.lineTo(-0.64, -1.67); c.lineTo(-0.36, -1.64); c.lineTo(-0.28, -1.94);
        c.lineTo(-0.16, -1.66); c.lineTo(0, -2.13); c.lineTo(0.16, -1.66);
        c.lineTo(0.28, -1.94); c.lineTo(0.36, -1.64); c.lineTo(0.64, -1.67);
        c.lineTo(0.19, -1.35); c.lineTo(0.16, -0.12); c.closePath();
        stroke(c, ink, 0.09);
        c.fillStyle = colors.hot;
        c.fill();
        spike(c, 0, -1.35, 0, 1.6, 0.16, cream);
        spike(c, 0, -1.52, 0, -0.44, 0.115, colors.bright);
        spike(c, 0, -1.52, 0, 0.31, 0.115, colors.bright);
        for (const s of [-1, 1]) spike(c, s * 0.27, -0.15, s * 0.14, -1.1, 0.026, colors.bright);
      }
      break;
  }
  c.restore();
}
