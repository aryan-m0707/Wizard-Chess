import { Color, Vector3, MathUtils } from 'three';
import type { CombatStrokes } from './combatStrokes';

const { sin, cos, PI } = Math;
const tau = PI*2;
const smooth = MathUtils.smoothstep;
const gold = new Color(0xffcb65);
const white = new Color(0xfff7eb);

// All coordinates live in world space. The local horizontal basis follows
// the capture lane, so a Black cast mirrors its White counterpart.
export class SpellArt {
  private readonly p = new Vector3();
  private readonly q = new Vector3();
  private readonly center = new Vector3();
  private readonly head = new Vector3();
  private readonly tail = new Vector3();

  constructor(private readonly f: CombatStrokes, private readonly ink: Color,
              private readonly core: Color, private readonly axis: Vector3,
              private readonly side: Vector3) {}

  private radial(out: Vector3, at: Vector3, angle: number, r: number, tilt = 0) {
    out.copy(at).addScaledVector(this.side, cos(angle)*r).addScaledVector(this.axis, sin(angle)*r*cos(tilt));
    out.y += sin(angle)*r*sin(tilt);
    return out;
  }

  // A broken outer band carries lozenges at the cardinal points of each
  // star. Tilt the band about the transverse axis to surround a weapon.
  private band(at: Vector3, r: number, angle: number, points: number, tilt: number, color: Color, gain: number) {
    if (gain <= 0) return;
    const per = 4 + this.f.detail*2;
    for (let i = 0; i < points; i++) {
      const a = angle + i*tau/points;
      this.radial(this.p, at, a, r*0.89, tilt);
      for (let j = 1; j <= per; j++) {
        this.radial(this.q, at, a + tau*j/(points*per), j === per ? r*0.89 : r, tilt);
        this.f.line(this.p, this.q, 0.018, color, gain);
        this.p.copy(this.q);
      }
      this.radial(this.p, at, a, r*0.97, tilt);
      this.radial(this.q, at, a, r*1.15, tilt);
      this.f.line(this.p, this.q, 0.036, this.core, gain);
      if (this.f.detail) {
        for (let j = -1; j <= 1; j += 2) {
          this.radial(this.q, at, a+j*0.07, r*1.06, tilt);
          this.f.line(this.p, this.q, 0.014, color, gain);
          this.radial(this.head, at, a, r*1.2, tilt);
          this.f.line(this.q, this.head, 0.014, color, gain);
        }
      }
    }
  }

  star(at: Vector3, radius: number, intensity: number) {
    this.f.halo(at, radius*2.5, this.ink, intensity*0.22);
    this.f.halo(at, radius, this.ink, intensity*1.35);
    this.f.halo(at, radius*0.52, white, intensity*2.1);
    const rays = 5 + 2*this.f.detail;
    for (let i = 0; i < rays; i++) {
      const a = i*tau/rays + 0.37;
      this.radial(this.q, at, a, radius*(i%2 ? 1.28 : 2.1), 1.23);
      this.f.shard(at, this.q, radius*0.18, this.core, intensity*1.7);
    }
  }

  // Deterministic streaks accelerate into the focus, then peel out of
  // the detonation. No per-frame particle objects or random flickering.
  private motes(at: Vector3, t: number, r: number, h: number, gain: number, mode: 'draw'|'rise'|'burst') {
    if (gain <= 0) return;
    const n = 9 + 10*this.f.detail;
    for (let i = 0; i < n; i++) {
      const u = mode === 'burst' ? Math.min(1, t*(1.4 + (i%5)*0.19)) : (i*0.618 + t*1.55)%1;
      const a = i*1.741 + (mode === 'burst' ? u*0.52 : u*2.7);
      const spread = (0.63 + 0.37*sin(i*17)) * r;
      const distance = mode === 'burst' ? spread*(1-(1-u)**3) : mode === 'rise' ? r*(1-u*0.78) : spread*(1-u);
      this.radial(this.p, at, a, distance);
      this.p.y += h*(mode === 'draw' ? (1-u)*sin(7*i) : mode === 'rise' ? u : u*(1.6+0.5*cos(i)-u));
      this.q.copy(this.p);
      this.q.y += 0.08 + 0.055*(i%3);
      if (mode !== 'rise') {
        const step = mode === 'burst' ? 0.26 : 0.083;
        this.q.addScaledVector(this.side, cos(a)*step).addScaledVector(this.axis, sin(a)*step);
      }
      this.f.shard(this.p, this.q, 0.035 + 0.016*(i%3), i%3 ? this.ink : this.core, gain*sin(PI*u)*2.4);
    }
  }

  royal(foot: Vector3, orb: Vector3, tip: Vector3, contact: Vector3, t: number, gain: number, flight: number, fade: number) {
    const f = this.f;
    if (gain > 0) {
      this.center.copy(foot).setY(0.056);
      f.seal(this.center, 0.64, -t, 8, this.core, gain);
      this.band(this.center, 0.77, t, 8, 0, this.ink, gain);
      this.star(orb, 0.09 + gain*0.14, gain);
      this.band(orb, 0.39, t*3, 8, 0.18, this.ink, gain);
      this.motes(orb, t, 1.58, 1.38, gain, 'draw');
      // Two jagged conductors carry the crown's current into the blade.
      for (let i = 0; i <= f.detail; i++) {
        this.p.copy(orb);
        for (let j = 1; j <= 14; j++) {
          const u = j/14, a = u*7 + t*12 + i*2.1;
          const r = sin(PI*u)*(0.14 + 0.06*sin(j*17+t*25));
          this.q.lerpVectors(orb, tip, u).addScaledVector(this.side, r*cos(a));
          this.q.y += r*sin(a);
          f.line(this.p, this.q, 0.024, i ? this.ink : this.core, gain);
          this.p.copy(this.q);
        }
      }
    }
    if (flight <= 0 || fade <= 0) return;
    this.center.lerpVectors(tip, contact, flight);
    this.center.y += sin(flight*PI)*0.33;
    f.beam(tip, this.center, 0.45, this.ink, fade*0.86);
    f.beam(tip, this.center, 0.1, this.core, fade*2);
    this.star(this.center, 0.21, fade);
    // Echo the blade's downward sweep with nested crescents. The leading
    // point follows the cast until the edge reaches the contact position.
    for (let layer = 0; layer <= f.detail; layer++) {
      for (let i = 0; i <= 20; i++) {
        const u = i/20;
        this.q.copy(this.center).addScaledVector(this.axis, sin(u*PI)*0.42 - u*u*0.92)
          .addScaledVector(this.side, (layer-1)*0.14*sin(u*PI));
        this.q.y += (1.86 - layer*0.16)*sin(u*1.65);
        if (i) f.beam(this.p, this.q, layer ? 0.052 : 0.24, layer === 1 ? this.core : this.ink,
          fade*flight*(1-u)*1.7, i > 1);
        this.p.copy(this.q);
      }
    }
    for (let i = -1; i <= 1; i += 2) {
      this.p.copy(tip);
      for (let j = 1; j <= 12; j++) {
        const u = j/12;
        this.q.lerpVectors(tip, this.center, u).addScaledVector(this.side, i*sin(PI*u)*0.18);
        this.q.y += 0.18*sin(PI*u);
        f.line(this.p, this.q, 0.026, gold, fade);
        this.p.copy(this.q);
      }
    }
  }

  wand(at: Vector3, t: number, gain: number) {
    if (gain <= 0) return;
    const a = t + 9*t*t;
    this.star(at, 0.12+0.15*gain, gain);
    this.band(at, 0.56*gain, a, 5, 1.05, this.ink, gain*1.4);
    this.band(at, 0.43*gain, -a, 5, -0.82, gold, gain);
    this.f.seal(at, 0.36*gain, -a, 5, this.core, gain);
    this.motes(at, t, 1.25, 0.94, gain, 'draw');
    for (let i = 0; i < 2+this.f.detail; i++) {
      for (let j = 0; j <= 14; j++) {
        const u = j/14;
        this.radial(this.q, at, a + i*PI/2 + u*4.8, (1-u)*0.91, 0.65);
        this.q.y -= (1-u)*0.65;
        if (j) this.f.beam(this.p, this.q, 0.075, i%2 ? this.ink : this.core, gain*u, j > 1);
        this.p.copy(this.q);
      }
    }
  }

  comet(start: Vector3, end: Vector3, distance: number, travel: number, fade: number) {
    if (fade <= 0) return;
    const steps = 14 + 7*this.f.detail;
    const length = Math.min(0.94, 4.6/distance);
    const turns = 1.25 + distance*0.19;
    for (let i = 0; i < 3+this.f.detail; i++) {
      for (let j = 0; j <= steps; j++) {
        const v = j/steps, u = Math.max(0, travel-length*(1-v)*fade);
        const a = i*PI/2 + tau*(turns*u - travel*0.61);
        const r = i ? (0.24+0.12*fade)*sin(PI*v)*sin(PI*u)**0.45 : 0;
        this.q.lerpVectors(start, end, u).addScaledVector(this.side, r*cos(a));
        this.q.y += (0.52+0.06*distance)*sin(PI*u) + r*sin(a);
        if (j && u > 0) {
          const gain = v*fade;
          if (!i) {
            this.f.beam(this.p, this.q, 0.48, this.ink, gain*0.83);
            this.f.beam(this.p, this.q, 0.1, this.core, gain*2.3);
          } else {
            this.f.beam(this.p, this.q, i === 3 ? 0.048 : i === 4 ? 0.065 : 0.14,
              i === 3 ? gold : i === 4 ? this.core : this.ink, gain*1.7, j > 1 && u > length/steps);
          }
        }
        this.p.copy(this.q);
      }
    }
    this.center.copy(this.p);
    this.star(this.center, 0.31, fade);
    this.band(this.center, 0.34, travel*9, 5, 1.27, this.core, fade);
  }

  ritual(at: Vector3, t: number, gain: number, descent: number, fade: number, height: number) {
    if (gain <= 0) return;
    this.center.copy(at).setY(0.06);
    this.f.seal(this.center, 0.56, t*1.6, 6, this.core, gain*1.4);
    this.band(this.center, 0.69, -2*t, 6, 0, this.ink, gain);
    if (this.f.detail) {
      this.center.y = 0.17 + smooth(t, 0.23, 0.87)*0.41;
      this.band(this.center, 0.52, 2.8*t, 6, 0, this.core, gain*0.75);
    }
    this.motes(at, t, 0.54, height*0.82, gain, 'rise');
    this.center.y = height;
    this.f.seal(this.center, 0.51, -t*2, 6, this.ink, gain);
    this.band(this.center, 0.64, 2*t, 6, 0.34, gold, gain);
    this.star(this.center, 0.2, gain);
    if (descent <= 0 || fade <= 0) return;
    this.tail.copy(at).setY(height + (0.06-height)*descent);
    this.f.beam(this.center, this.tail, 0.92, this.ink, fade*0.51);
    this.f.beam(this.center, this.tail, 0.38, this.ink, fade*1.3);
    this.f.beam(this.center, this.tail, 0.125, white, fade*2.5);
    for (let i = 0; i < 4+2*this.f.detail; i++) {
      const a = i*2.4 + t*2;
      this.radial(this.p, this.center, a, 0.28 + 0.13*cos(i*5+t*12));
      this.radial(this.q, this.tail, a, 0.16);
      this.f.line(this.p, this.q, i%2 ? 0.014 : 0.026, i%2 ? this.ink : this.core, fade);
    }
  }

  nova(at: Vector3, d: number, points: number) {
    const fade = 1-smooth(d, 0.07, 0.57);
    if (!fade) return;
    const queen = points === 5;
    const r = 0.29 + (queen ? 1.16 : 0.93)*(1-(1-Math.min(1,d/0.52))**3);
    this.center.copy(at).setY(0.07);
    this.f.seal(this.center, r, -d*2, points, this.ink, fade*1.6);
    this.band(this.center, r*1.12, d*3, points, 0, this.core, fade);
    this.center.y = 0.68;
    this.star(this.center, 0.46*fade, fade);
    if (queen) {
      this.band(this.center, r*0.86, -d*6, 5, 0.52, gold, fade);
      this.band(this.center, r, d*6, 5, -0.52, this.ink, fade);
      for (let i = 0; i < 10; i++) {
        this.radial(this.q, this.center, i*tau/10+d*2, r*1.3);
        this.q.y += r*(i%2 ? 0.45 : 1.22);
        this.f.shard(this.center, this.q, i%2 ? 0.09 : 0.17, i%2 ? gold : this.ink, fade*1.8);
      }
    }
    this.motes(this.center, d, queen ? 1.43 : 1.12, 1.35, fade, 'burst');
  }
}
