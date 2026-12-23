import { MathUtils } from 'three';
import type { PieceType } from './types';
import { cream, ink, noise, spike, stroke, type Brush, type sun } from './inkBrush';

export const attacks = {
  p: ['Twin Fang','Two swift cuts cross over the defender.','SLASH!'],
  n: ['Phantom Charge','A vaulted mace strike drives a ring across the board.','KRAK!'],
  r: ['Bastion Break','A shield rush tears open a fan of ink fractures.','THOOM!'],
  b: ['Prism Lance','A faceted spear pierces the guard.','PIERCE!'],
  q: ['Eclipse Waltz','Orbiting crescents close around the target.','SWEEP!'],
  k: ['Crownfall','The royal blade falls through a five-point crown.','CLASH!'],
} as const;

const {smoothstep: ease} = MathUtils;
const {PI} = Math;

// The point of contact is the local origin. All strokes scale with the
// shorter viewport dimension. The lance alone follows the full projected lane.
export function strike(c: Brush, piece: PieceType, colors: typeof sun, d: number,
    unit: number, sourceX: number, sourceY: number, variant: number) {
  if (d<-.5 || d>.46) return;
  const press = ease(d,-.38,0), fly = ease(d,0,.44);
  const radius = unit*.21;
  const hand = variant%2 ? -1 : 1;
  c.save();
  c.scale(radius,radius);
  c.lineJoin = 'round';
  c.globalAlpha = ease(d,-.5,-.22)*(1-ease(d,.16,.45));
  function blade(angle: number, u: number, width: number, tint: string) {
    if (!u) return;
    c.save();
    c.rotate(angle);
    c.scale(u,width);
    c.beginPath();
    c.moveTo(-1.68,.26);
    c.quadraticCurveTo(-.27,-.44,1.65,-.14);
    c.quadraticCurveTo(.25,-.14,-.5,.09);
    c.lineTo(-.21,-.055);
    c.closePath();
    stroke(c,ink,.052);
    c.fillStyle = tint;
    c.fill();
    spike(c,-.84,-.01,1.89,-.18,.029,cream);
    spike(c,-1.03,.21,1.54,-.21,.014,colors.bright);
    c.restore();
  }
  function wave(u: number, slope: number) {
    if (!u) return;
    c.save();
    c.globalAlpha *= 1-u;
    c.rotate(hand*.09);
    c.scale(1,slope);
    c.beginPath();
    c.arc(0,0,.15+u*1.55,0,PI*2);
    stroke(c,ink,.18);
    stroke(c,colors.hot,.125);
    stroke(c,cream,.049);
    c.restore();
  }
  switch (piece) {
    case 'p':
      blade(hand*.81,ease(d,-.29,-.12),1,colors.hot);
      blade(-hand*.61,ease(d,-.13,.025),1.15,colors.bright);
      break;
    case 'n':
      wave(ease(d,-.026,.36),.33);
      wave(ease(d,.07,.43),.28);
      blade(hand*1.18,ease(d,-.14,0),.62,colors.hot);
      break;
    case 'r':
      c.translate(0,.24);
      wave(ease(d,-.04,.36),.41);
      wave(ease(d,.03,.44),.49);
      for (let i=0;i<12;i++) {
        c.save();
        c.scale(1,.52);
        c.rotate(i*.524+hand*.26);
        const length = (1+noise(i)*.92)*ease(d,-.06,.14);
        c.beginPath();
        c.moveTo(0,0);
        c.lineTo(length*.46,-.095);
        c.lineTo(length*.38,.042);
        c.lineTo(length,.115);
        stroke(c,ink,.09);
        stroke(c,colors.bright,.022);
        c.translate(length,-.96*fly*noise(i+5));
        c.rotate(i+fly*4);
        c.fillStyle = i%2 ? colors.field : colors.hot;
        c.fillRect(-.054,-.074,.118,.15);
        c.strokeStyle = ink;
        c.lineWidth = .021;
        c.strokeRect(-.054,-.074,.118,.15);
        c.restore();
      }
      break;
    case 'b': {
      const span = Math.hypot(sourceX,sourceY)/radius;
      c.rotate(Math.atan2(-sourceY,-sourceX));
      const head = (ease(d,-.29,.04)-1)*span+.54*press;
      for (const sign of [-1,1]) {
        spike(c,head-.5,sign*.13,-span*.81,-sign*.12,.022,colors.bright);
      }
      c.beginPath();
      c.moveTo(head,0); c.lineTo(head-.71,.16);
      c.lineTo(-span,0); c.lineTo(head-.71,-.16);
      c.closePath();
      stroke(c,ink,.073);
      c.fillStyle = colors.hot;
      c.fill();
      spike(c,head-.71,0,.71,0,.124,cream);
      spike(c,head-.71,0,-span*.67,0,.064,colors.bright);
      for (let i=0;i<4;i++) {
        c.translate(-.46,0);
        c.beginPath();
        c.ellipse(head,0,.11,.35+.07*i,0,0,2*PI);
        stroke(c,ink,.055);
        stroke(c,colors.bright,.023);
      }
      break;
    }
    case 'q':
      c.rotate(hand*(press*1.43+fly*.62));
      for (let i=0;i<6;i++) {
        c.rotate(PI/3);
        c.save();
        c.translate(1.32-press*.88+fly*.7,0);
        c.rotate(-hand*.52);
        c.beginPath();
        c.moveTo(0,-.58);
        c.quadraticCurveTo(.57,0,0,.58);
        c.quadraticCurveTo(.24,-.1,0,-.58);
        stroke(c,ink,.075);
        c.fillStyle = i%2 ? cream : colors.hot;
        c.fill();
        spike(c,.42,0,.29,0,.043,colors.bright);
        spike(c,.5,-.1,0,.24,.028,cream);
        c.restore();
      }
      break;
    case 'k':
      c.rotate(hand*-.23);
      c.translate(0,-1.42+1.82*ease(d,-.21,.04));
      c.beginPath();
      c.moveTo(0,.26); c.lineTo(-.16,-.12); c.lineTo(-.19,-1.35);
      c.lineTo(-.64,-1.67); c.lineTo(-.36,-1.64); c.lineTo(-.28,-1.94);
      c.lineTo(-.16,-1.66); c.lineTo(0,-2.13); c.lineTo(.16,-1.66);
      c.lineTo(.28,-1.94); c.lineTo(.36,-1.64); c.lineTo(.64,-1.67);
      c.lineTo(.19,-1.35); c.lineTo(.16,-.12); c.closePath();
      stroke(c,ink,.09);
      c.fillStyle = colors.hot;
      c.fill();
      spike(c,0,-1.35,0,1.6,.16,cream);
      spike(c,0,-1.52,0,-.44,.115,colors.bright);
      spike(c,0,-1.52,0,.31,.115,colors.bright);
      for (const s of [-1,1]) spike(c,s*.27,-.15,s*.14,-1.1,.026,colors.bright);
      break;
  }
  c.restore();
}
