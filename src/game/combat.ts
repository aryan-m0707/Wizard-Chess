import * as THREE from 'three';
import { CombatCueKey, WizardAudio } from './audio';
import { resetRestPoses } from './pieces';
import { PieceRig, PieceType, squareToWorld } from './types';
import { WizardVFX } from './vfx';

const smooth = THREE.MathUtils.smoothstep;
const { sin, cos, PI } = Math;

// All times in animation seconds. A longer lane extends travel, never the strike.
const score: Record<PieceType, {
  hit: number; recovery: number; sound: CombatCueKey; lead: number;
  light: number; shake: number; white: number; black: number;
}> = {
  p: { hit: 0.65, recovery: 0.66, sound: 'pawn_slash', lead: 0.26, light: 1.8, shake: 0.042, white: 0x87eaff, black: 0xff8051 },
  n: { hit: 0.74, recovery: 0.54, sound: 'knight_leap', lead: 0.08, light: 2.6, shake: 0.076, white: 0x57caff, black: 0xff4c35 },
  r: { hit: 0.84, recovery: 0.81, sound: 'rook_slam', lead: 0.1, light: 2, shake: 0.12, white: 0xb5edff, black: 0xffab54 },
  b: { hit: 0.94, recovery: 0.76, sound: 'bishop_strike', lead: 0.125, light: 3.1, shake: 0.038, white: 0x73fff1, black: 0xff665f },
  q: { hit: 1.09, recovery: 0.8, sound: 'queen_full', lead: 1.09, light: 3.5, shake: 0.048, white: 0x753aff, black: 0xff2473 },
  k: { hit: 0.91, recovery: 0.84, sound: 'king_cleave', lead: 0.12, light: 3, shake: 0.09, white: 0xffe49a, black: 0xff933e },
};

function turn(current: number, target: number, fraction: number): number {
  return current + Math.atan2(sin(target-current), cos(target-current)) * fraction;
}

function pose(rig: PieceRig, joint: THREE.Object3D | undefined, x: number, y = 0, z = 0): void {
  if (!joint) return;
  const base = rig.restPoses.get(joint)?.rot;
  if (base) joint.rotation.set(base.x + x, base.y + y, base.z + z);
}

// Preserve the world pose when changing parent, then ease into the new grip.
class Grip {
  private readonly pos = new THREE.Vector3();
  private readonly rot = new THREE.Quaternion();
  private readonly neutral = new THREE.Quaternion();

  constructor(readonly sword?: THREE.Object3D, readonly hand?: THREE.Object3D, readonly sheath?: THREE.Object3D) {}

  update(t: number): void {
    const socket = t < 0.94 ? this.hand : this.sheath;
    const s = this.sword;
    if (!socket || !s) return;
    if (s.parent !== socket) {
      socket.attach(s);
      this.pos.copy(s.position);
      this.rot.copy(s.quaternion);
    }
    const k = t < 0.94 ? smooth(t, 0.12, 0.31) : smooth(t, 0.94, 1.14);
    s.position.copy(this.pos).multiplyScalar(1-k);
    s.quaternion.slerpQuaternions(this.rot, this.neutral, k);
  }

  reset(): void {
    if (this.sword && this.sheath && this.sword.parent !== this.sheath) this.sheath.add(this.sword);
  }
}

/** Per-capture state only. The game owns the move and removes the victim once. */
export class Capture {
  private readonly a: PieceRig;
  private readonly v: PieceRig;
  private readonly start: THREE.Vector3;
  private readonly end: THREE.Vector3;
  private readonly target: THREE.Vector3;
  private readonly contact: THREE.Vector3;
  private readonly axis: THREE.Vector3;
  private readonly side: THREE.Vector3;
  private readonly yaw: number;
  private readonly initialYaw: number;
  private readonly distance: number;
  private readonly tint: THREE.Color;
  private readonly core: THREE.Color;
  private readonly hex: number;
  private readonly left: Grip;
  private readonly right: Grip;
  private readonly tip = new THREE.Vector3();
  private readonly hilt = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private released = false;
  private sampled = false;
  private previous = -1;
  private step = 0;
  private shattered = false;
  private readonly hit: number;
  readonly duration: number;

  constructor(attacker: PieceRig, victim: PieceRig, from: string, to: string,
              private readonly vfx: WizardVFX, private readonly audio: WizardAudio,
              private readonly rate: number, private readonly pace: number, private readonly remove: () => void) {
    const a = this.a = attacker;
    this.v = victim;
    this.start = squareToWorld(from);
    this.end = squareToWorld(to);
    // In en passant the pawn is beside the attacker, off the destination tile.
    this.target = squareToWorld(victim.square);
    this.axis = this.target.clone().sub(this.start);
    this.distance = this.axis.length();
    this.axis.normalize();
    this.side = new THREE.Vector3(this.axis.z, 0, -this.axis.x);
    this.yaw = Math.atan2(this.axis.x, this.axis.z);
    this.initialYaw = a.root.rotation.y;
    this.left = new Grip(a.swordL, a.handSocketL, a.sheathSocketL);
    this.right = new Grip(a.swordR, a.handSocketR, a.sheathSocketR);
    const style = score[a.type];
    this.hex = a.color === 'w' ? style.white : style.black;
    this.tint = new THREE.Color(this.hex);
    this.core = new THREE.Color(a.color === 'w' ? 0xc5fbff : 0xffcd82);
    const lane = Math.max(0, this.distance - 2.4);
    this.hit = style.hit + (a.type === 'r' ? lane * 0.087 : 0);
    const caster = a.type === 'b' || a.type === 'q';
    this.duration = this.hit + style.recovery + (caster ? lane * 0.069 : 0);
    this.contact = this.target.clone().addScaledVector(this.axis, -0.21);
    this.contact.y = a.type === 'r' ? 0.32 : Math.min(a.type === 'p' ? 0.59 : 1.12, victim.baseHeight * 0.62);
    a.animState = caster ? 'casting' : 'attacking';
    this.vfx.combat.reset();
  }

  private crosses(time: number, mark: number): boolean {
    return this.previous < mark && time >= mark;
  }

  private cues(t: number): void {
    const type = this.a.type, style = score[type];
    const rate = this.rate;
    if (this.previous < 0) {
      if (type === 'b') {
        if (!this.audio.playCombatCue('bishop_charge', { rate, channel: 'combat_charge' })) this.audio.playAttackWindup(type);
      } else if (type !== 'p' && type !== 'q') this.audio.playAttackWindup(type);
    }
    if (type === 'p' && (this.crosses(t, 0.12) || this.crosses(t, 0.96))) {
      if (!this.audio.playCombatCue('pawn_draw', { rate, gain: 0.72, channel: 'pawn_draw' })) this.audio.playSwordDraw();
    }
    // Place the recorded transient near contact, including at fast pace.
    // The queen clip is a full cast and the paired slash begins on the first cut.
    const lead = type === 'q' || type === 'p' ? style.lead : style.lead * this.pace / rate;
    if (this.crosses(t, this.hit - lead)) {
      this.sampled = this.audio.playCombatCue(style.sound, { rate, channel: 'combat_strike' });
      if (!this.sampled && type === 'p') this.audio.playDualSlash();
      if (!this.sampled && type === 'q') this.audio.playCelestialCast();
    }
    if (type === 'q' && this.crosses(t, 0.61) && !this.sampled) this.audio.playCelestialBeam();
  }

  private blade(sword: THREE.Object3D | undefined, i: number, t: number, gain: number): void {
    if (!sword || gain <= 0) return;
    sword.getWorldPosition(this.hilt);
    sword.localToWorld(this.tip.set(0, -1.26, 0));
    this.reach(t, i ? this.hit : 0.48);
    this.vfx.combat.trail(i, t, this.hilt, this.tip, this.tint, gain);
  }

  private pawn(t: number): void {
    const a = this.a;
    const draw = smooth(t, 0, 0.26), wind = smooth(t, 0.18, 0.36);
    const cut = smooth(t, 0.35, 0.54), cross = smooth(t, 0.51, 0.72);
    const fold = smooth(t, 0.76, 0.98), rest = 1 - smooth(t, 1, 1.24);
    const weight = (wind - cross) * 0.12 + (cross - fold) * 0.25;
    pose(a, a.torso, weight, -0.35*wind + 0.78*cut - 0.85*cross + 0.42*fold);
    pose(a, a.rightArm, (-1.35*draw + 1.45*cut - 1.82*fold)*rest, (0.54*wind-1.08*cut+0.54*fold), 0.28*(draw-fold));
    pose(a, a.leftArm, (-1.24*draw + 1.36*cross - 1.84*fold)*rest, (-0.57*wind+1.12*cross-0.55*fold), -0.32*(draw-fold));
    if (t >= 0.12) {
      this.left.update(t);
      this.right.update(t);
      this.blade(a.swordR, 0, t, smooth(t, 0.29, 0.42) - smooth(t, 0.54, 0.73));
      this.blade(a.swordL, 1, t, smooth(t, 0.44, 0.57) - smooth(t, 0.71, 0.86));
    }
    if (this.crosses(t, 0.48)) this.vfx.spawnSparks(this.contact, this.hex, 5, 1.45);
    if (t > 0.48 && t < this.hit) pose(this.v, this.v.torso, -0.11*sin(PI*(t-0.48)/0.17), 0.1*cut);
  }

  // Carry the last few inches of a melee strike into the target. This keeps
  // the physical weapon outside taller victims and the flash at contact.
  private reach(t: number, mark: number): void {
    const flight = smooth(t, mark-0.095, mark);
    const fade = 1-smooth(t, mark, mark+0.085);
    if (!flight || !fade) return;
    this.p.lerpVectors(this.tip, this.contact, flight);
    this.vfx.combat.line(this.tip, this.p, 0.055, this.tint, flight*fade);
    this.vfx.combat.line(this.tip, this.p, 0.017, this.core, flight*fade);
  }

  private knight(t: number): void {
    const a = this.a;
    const rear = smooth(t, 0.04, 0.3), fall = smooth(t, 0.47, 0.76), rest = smooth(t, 0.8, 1.14);
    const tuck = rear - fall, drive = fall - rest;
    pose(a, a.steed, -0.31*tuck + 0.17*drive);
    pose(a, a.steedNeck, -0.19*tuck + 0.33*drive);
    pose(a, a.frontLeftLeg, -0.8*tuck + 0.24*drive);
    pose(a, a.frontRightLeg, -0.57*tuck + 0.32*drive);
    pose(a, a.backLeftLeg, 0.36*tuck);
    pose(a, a.backRightLeg, 0.49*tuck);
    pose(a, a.rightArm, 0.58*tuck + 2.38*drive, 0.33*drive, -0.22*tuck);
    if (a.effectOrigin && a.rightArm) {
      a.rightArm.getWorldPosition(this.hilt);
      a.effectOrigin.getWorldPosition(this.tip);
      this.reach(t, this.hit);
      this.vfx.combat.trail(0, t, this.hilt, this.tip, this.tint, (rear-rest)*1.22);
      this.vfx.combat.flare(this.tip, 0.15*(rear-rest), this.core, 1);
    }
    if (this.crosses(t, 0.27)) this.vfx.spawnDustPuff(this.start, 3, 0.65);
  }

  private rook(t: number, d: number): void {
    const a = this.a;
    const brace = smooth(t, 0, 0.36) - smooth(d, -0.24, 0);
    const strike = smooth(d, -0.21, 0.02) - smooth(d, 0.1, 0.58);
    pose(a, a.torso, -0.08*brace + 0.12*strike, -0.13*brace + 0.18*strike);
    pose(a, a.leftArm, -0.24*brace - 0.73*strike, -0.26*strike);
    pose(a, a.rightArm, 0.32*brace - 0.26*strike);
    if (d > -0.24 && d < 0.36) {
      const f = this.vfx.combat;
      const progress = smooth(d, -0.24, 0);
      const fade = 1 - smooth(d, 0.06, 0.36);
      const radius = 0.3 + 0.56*progress + 0.26*smooth(d, 0, 0.35);
      for (let i = -1-f.detail; i <= 1+f.detail; i++) {
        const angle = i*0.34;
        this.p.copy(a.root.position).setY(0.052).addScaledVector(this.side, i*0.095);
        for (let j = 1; j <= 4; j++) {
          this.q.copy(a.root.position).setY(0.052)
            .addScaledVector(this.axis, cos(angle)*radius*j/4)
            .addScaledVector(this.side, sin(angle)*radius*j/4 + 0.055*sin(j*4+i*3));
          f.line(this.p, this.q, 0.035, this.tint, progress*fade*1.5);
          this.p.copy(this.q);
        }
      }
    }
  }

  private king(t: number, d: number): void {
    const a = this.a, f = this.vfx.combat;
    const raise = smooth(t, 0.06, 0.57), cut = smooth(t, 0.68, 0.99), rest = smooth(t, 1.06, 1.58);
    const lift = raise-cut, follow = cut-rest;
    pose(a, a.torso, -0.08*lift + 0.16*follow, -0.28*lift + 0.18*follow);
    pose(a, a.rightArm, -2.58*lift - 0.55*follow, 0.16*lift, 0.56*sin(raise*PI) - 0.12*follow);
    if (a.crownOrb) {
      a.crownOrb.getWorldPosition(this.p);
      f.flare(this.p, 0.23*(raise-rest), this.core, 1.15);
      f.seal(this.p, 0.29, t*2, 8, this.tint, (raise-rest)*0.78);
    }
    if (a.effectOrigin && a.rightArm) {
      a.effectOrigin.getWorldPosition(this.tip);
      this.reach(t, this.hit);
      a.rightArm.getWorldPosition(this.hilt);
      f.trail(0, t, this.hilt, this.tip, this.tint, smooth(t, 0.59, 0.76) - smooth(d, 0.08, 0.28));
    }
    if (d >= 0) f.seal(this.p.copy(this.target).setY(0.06), 0.6, this.yaw, 8, this.tint, 1-smooth(d, 0.05, 0.45));
  }

  private cast(t: number, d: number, queen: boolean): void {
    const a = this.a, f = this.vfx.combat;
    const launch = queen ? 0.61 : 0.76;
    const draw = smooth(t, 0.05, launch-0.18);
    const send = smooth(t, launch-0.19, launch+0.025);
    const rest = smooth(d, 0.02, 0.44);
    const wind = draw-send, hold = send-rest;
    pose(a, a.torso, -0.095*wind + 0.12*hold, (queen ? -0.42 : -0.17)*wind + 0.22*hold);
    pose(a, a.rightArm, -0.26*wind + (queen ? 0.87 : 0.61)*hold, -0.27*hold, -0.28*wind);
    pose(a, a.leftArm, -1.36*wind - 0.64*hold, 0, 0.42*wind);
    pose(a, a.head, -0.14*wind + 0.09*hold);
    pose(a, a.staffRingA, 0, draw*PI*2 + send*PI*2);
    pose(a, a.staffRingB, -draw*PI*2 - send*PI*4);

    const gain = draw - smooth(d, 0, 0.24);
    if (gain <= 0) return;
    const wand = a.staffCrystal ?? a.effectOrigin ?? a.head ?? a.body;
    wand.getWorldPosition(this.tip);
    f.flare(this.tip, (queen ? 0.24 : 0.17)*gain, this.tint, 1.35);
    this.p.copy(this.start).setY(0.055);
    f.seal(this.p, 0.56, queen ? t*1.75 : -t*0.8, queen ? 5 : 6, this.tint, gain);
    if (!queen || t > launch) {
      this.p.copy(this.target).setY(0.06);
      f.seal(this.p, 0.54 + 0.18*rest, -t, queen ? 5 : 6, this.core, gain*0.86);
    }
    if (t < launch) return;
    if (!this.released) {
      this.released = true;
      this.origin.copy(this.tip);
      this.vfx.spawnImpactFlash(this.origin, this.hex, 1.6, 0.19);
    }
    const travel = Math.min(1, (t-launch)/(this.hit-launch));
    if (queen) {
      // A bright leading seed followed by counter-winding strands. Both ends
      // meet the actual weapon and hit point, even on a one-square capture.
      const count = 10 + 6*f.detail;
      const strands = f.detail ? 3 : 2;
      for (let i = 0; i < strands; i++) {
        for (let j = 0; j <= count; j++) {
          const u = Math.max(0, travel - (1-j/count)*0.62);
          const angle = u*PI*5 + (i-1)*PI;
          const r = i ? 0.2*sin(u*PI) : 0;
          this.q.lerpVectors(this.origin, this.contact, u).addScaledVector(this.side, r*cos(angle));
          this.q.y += 0.44*sin(u*PI) + r*sin(angle);
          if (j) f.line(this.p, this.q, i ? 0.036 : 0.055, i ? this.tint : this.core, gain*j/count*1.5);
          this.p.copy(this.q);
        }
        if (!i) {
          f.flare(this.p, 0.26, this.tint, gain*1.25);
          if (f.detail) f.seal(this.p, 0.18, t*8, 5, this.tint, gain);
        }
      }
    } else {
      // Stable zigzag with short branching filaments. Extend the bolt along
      // the lane, then let the afterimage fade without frame-random jitter.
      const count = 10 + f.detail*5;
      this.p.copy(this.tip);
      for (let i = 1; i <= count; i++) {
        const u = i/count*travel;
        const width = sin(u*PI)*0.16;
        this.q.lerpVectors(this.tip, this.contact, u).addScaledVector(this.side, width*sin(i*7.9));
        this.q.y += width*cos(i*8.5);
        f.line(this.p, this.q, 0.035, this.core, gain*1.75);
        if (f.detail) f.line(this.p, this.q, 0.088, this.tint, gain*0.4);
        if (f.detail === 2 && i%4 === 0) {
          this.hilt.copy(this.q).addScaledVector(this.side, width*2.3);
          this.hilt.y += 0.24;
          f.line(this.p, this.hilt, 0.02, this.tint, gain);
        }
        this.p.copy(this.q);
      }
      if (d >= 0) {
        this.p.copy(this.target).setY(0.08);
        this.q.copy(this.p).setY(2.5);
        f.line(this.p, this.q, 0.052, this.core, gain);
        f.line(this.p, this.q, 0.18, this.tint, gain*0.38);
      }
    }
  }

  private move(t: number, d: number): void {
    const a = this.a, type = a.type;
    const caster = type === 'q' || type === 'b';
    const knight = type === 'n', rook = type === 'r';
    const reach = type === 'k' ? 1.18 : knight ? 0.91 : rook ? 0.86 : 0.98;
    const advance = caster ? 0 : Math.max(0, this.distance - reach);
    const rush = smooth(t, knight ? 0.24 : rook ? 0.33 : 0.19, this.hit - (type === 'p' ? 0.14 : 0));
    const settle = smooth(t, this.hit + (knight ? 0 : 0.15), this.duration - 0.09);
    const root = a.root;
    root.position.copy(this.start).addScaledVector(this.axis, advance*rush).lerp(this.end, settle);
    const home = a.color === 'w' ? PI : 0;
    const aim = turn(this.initialYaw, this.yaw, smooth(t, 0, 0.25));
    const lane = Math.atan2(this.end.x-this.start.x, this.end.z-this.start.z);
    const facing = turn(aim, lane, smooth(d, 0.09, 0.34));
    root.rotation.y = turn(facing, home, smooth(t, this.duration-0.4, this.duration));
    if (knight) {
      const leap = THREE.MathUtils.clamp((t-0.25)/0.51, 0, 1);
      root.position.y = 4*leap*(1-leap)*1.08;
      return;
    }

    const stride = rush*Math.round(advance/0.85) + settle*Math.max(1, Math.round((this.distance-advance)/0.96));
    const swing = sin(stride*PI);
    const torso = a.torso ?? a.body;
    const base = a.restPoses.get(torso);
    if (base) torso.position.y = base.pos.y + Math.abs(swing)*(rook ? 0.048 : 0.086);
    pose(a, a.leftLeg, 0.38*swing);
    pose(a, a.rightLeg, -0.38*swing);
    if (stride >= this.step + 0.92) {
      this.step++;
      this.audio.playStep(rook || type === 'k');
      if (rook) this.vfx.spawnDustPuff(root.position, 3, 0.85);
    }
  }

  private impact(d: number): void {
    const type = this.a.type, style = score[type], f = this.vfx;
    const v = this.v;
    if (this.previous < this.hit) {
      v.animState = 'hit';
      if (this.sampled) this.audio.playShatter();
      else this.audio.playAttackImpact(type);
      f.spawnImpactFlash(this.contact, this.hex, style.light, 0.21);
      f.spawnSparks(this.contact, this.hex, type === 'p' ? 14 : 9, type === 'n' ? 2.5 : 1.95);
      f.addShake(style.shake);
      if (type === 'r' || type === 'n') {
        f.spawnShockwave(this.target, this.hex, type === 'r' ? 2.9 : 2.05, 0.38);
        f.spawnDustPuff(this.target, type === 'r' ? 6 : 3, 1.05);
      }
    }
    const magic = type === 'b' || type === 'q';
    const end = magic ? 0.24 : 0.18;
    const recoil = smooth(d, 0, 0.12);
    const breakUp = smooth(d, 0.085, end);
    if (!this.shattered) {
      const local = this.yaw - v.root.rotation.y;
      pose(v, v.torso ?? v.body, 0.33*recoil*cos(local), 0, -0.33*recoil*sin(local));
      pose(v, v.head, -0.25*recoil);
      pose(v, v.rightArm, -0.56*recoil);
      v.root.position.copy(this.target).addScaledVector(this.axis, 0.1*recoil);
      v.body.scale.setScalar(1-breakUp);
      if (magic) v.root.position.y = 0.38*breakUp;
      if (d >= end) {
        this.shattered = true;
        v.animState = 'defeat';
        if (!magic) f.spawnDebrisExplosion(this.target, v.color, type === 'r' ? 13 : 7, 0.28);
        else f.spawnSparks(this.target, this.hex, 13, 1.6);
        this.remove();
      }
    }
    const light = 1-smooth(d, 0.03, magic ? 0.35 : 0.21);
    f.combat.flare(this.contact, type === 'r' ? 0.22 : 0.32, this.core, light);
    if (type === 'q') {
      this.p.copy(this.target).setY(0.18 + d*2);
      f.combat.seal(this.p, 0.5*(1-breakUp), d*7, 5, this.tint, light);
    }
  }

  frame(t: number): void {
    const d = t - this.hit;
    this.cues(t);
    this.move(t, d);
    this.vfx.combat.begin();
    switch (this.a.type) {
      case 'p': this.pawn(t); break;
      case 'n': this.knight(t); break;
      case 'r': this.rook(t, d); break;
      case 'k': this.king(t, d); break;
      case 'q': this.cast(t, d, true); break;
      case 'b': this.cast(t, d, false); break;
    }
    if (d >= 0) this.impact(d);
    this.vfx.combat.flush();
    this.previous = t;
  }

  finish(interrupted: boolean): void {
    this.left.reset();
    this.right.reset();
    resetRestPoses(this.a);
    this.a.root.position.copy(this.end);
    this.a.root.rotation.y = this.a.color === 'w' ? PI : 0;
    this.a.animState = 'idle';
    this.vfx.combat.reset();
    if (interrupted) {
      this.vfx.clearCombat();
      this.audio.stopCombatCues();
    }
    if (!this.shattered) this.remove();
  }
}
