import * as THREE from 'three';
import { CombatCueKey, WizardAudio } from './audio';
import { AttackEvents, attackTiming, type AttackEvent } from './attackTiming';
import { SpellArt } from './spellArt';
import { resetRestPoses } from './pieces';
import { PieceRig, PieceType, squareToWorld } from './types';
import { WizardVFX } from './vfx';

const smooth = THREE.MathUtils.smoothstep;
const { sin, cos, PI } = Math;

// All times in animation seconds. A longer lane extends travel, never the strike.
const score: Record<PieceType, {
  sound: CombatCueKey; lead: number;
  light: number; shake: number; white: number; black: number;
}> = {
  p: { sound: 'pawn_slash', lead: 0.26, light: 1.8, shake: 0.042, white: 0x87eaff, black: 0xff8051 },
  n: { sound: 'knight_leap', lead: 0.08, light: 2.6, shake: 0.076, white: 0x57caff, black: 0xff4c35 },
  r: { sound: 'rook_slam', lead: 0.1, light: 2, shake: 0.12, white: 0xb5edff, black: 0xffab54 },
  b: { sound: 'bishop_strike', lead: 0.125, light: 3.1, shake: 0.038, white: 0x41ddff, black: 0xff506b },
  q: { sound: 'queen_full', lead: 1.09, light: 3.5, shake: 0.048, white: 0x9145ff, black: 0xff237f },
  k: { sound: 'king_cleave', lead: 0.12, light: 3, shake: 0.09, white: 0xffbc37, black: 0xff8727 },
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
  private sampled = false;
  private previous = -1;
  private step = 0;
  private shattered = false;
  private readonly timing: ReturnType<typeof attackTiming>;
  private readonly markers: [AttackEvent['phase'], number][];
  private readonly art?: SpellArt;
  private readonly hit: number;
  readonly duration: number;

  constructor(attacker: PieceRig, victim: PieceRig, private readonly from: string, private readonly to: string,
              private readonly vfx: WizardVFX, private readonly audio: WizardAudio,
              private readonly rate: number, private readonly pace: number, private readonly remove: () => void,
              private readonly events: AttackEvents, private readonly height: number,
              private readonly ink?: { readonly reduced: boolean }) {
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
    const royal = a.type === 'k';
    const caster = a.type === 'b' || a.type === 'q';
    this.core = new THREE.Color(royal ? 0xfff3b7 : a.color === 'w' ? 0xc5fbff : 0xffcd82);
    if (!ink && (royal || caster)) this.art = new SpellArt(vfx.combat, this.tint, this.core, this.axis, this.side);
    this.timing = attackTiming(a.type, this.distance);
    this.markers = Object.entries(this.timing) as typeof this.markers;
    this.hit = this.timing.impact;
    this.duration = this.timing.recovered;
    this.contact = this.target.clone().addScaledVector(this.axis, -0.21);
    this.contact.y = a.type === 'r' ? 0.32 : Math.min(a.type === 'p' ? 0.59 : 1.12, victim.baseHeight * 0.62);
    if (a.type === 'q') this.contact.set(this.target.x, victim.baseHeight, this.target.z);
    a.animState = caster ? 'casting' : 'attacking';
    this.vfx.combat.reset();
    this.emit('anticipation', 0);
  }

  private crosses(time: number, mark: number): boolean {
    return this.previous < mark && time >= mark;
  }

  private emit(phase: AttackEvent['phase'], time: number) {
    this.events.emit({ phase, timeMs: time*1000, impactMs: this.hit*1000, pace: this.pace,
      piece: this.a.type, side: this.a.color, from: this.from, to: this.to, victim: this.v.square });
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
    if (this.crosses(t, Math.max(0, this.hit - lead))) {
      this.sampled = this.audio.playCombatCue(style.sound, { rate, channel: 'combat_strike' });
      if (!this.sampled && type === 'p') this.audio.playDualSlash();
      if (!this.sampled && type === 'q') this.audio.playCelestialCast();
    }
    if (type === 'q' && this.crosses(t, this.timing.release) && !this.sampled) this.audio.playCelestialBeam();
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
    const a = this.a, mark = this.timing;
    const raise = smooth(t, 0, mark.peak), cut = smooth(t, mark.gesture, this.hit + 0.05);
    const rest = smooth(d, 0.09, 0.69), lift = raise-cut, follow = cut-rest;
    pose(a, a.torso, -0.12*lift + 0.22*follow, -0.34*lift + 0.25*follow);
    pose(a, a.head, -0.12*lift + 0.08*follow);
    pose(a, a.leftArm, -0.48*lift - 0.19*follow, 0, 0.29*lift);
    pose(a, a.rightArm, -2.58*lift - 0.55*follow, 0.16*lift, 0.48*sin(raise*PI) - 0.12*follow);
    pose(a, a.crownRing, 0, raise*PI*2);
    (a.crownOrb ?? a.head ?? a.body).getWorldPosition(this.origin);
    (a.effectOrigin ?? a.kingSword ?? a.body).getWorldPosition(this.tip);
    (a.rightArm ?? a.body).getWorldPosition(this.hilt);
    const gain = smooth(t, mark.charge, mark.peak) - smooth(d, -0.1, 0.42);
    this.art!.royal(a.root.position, this.origin, this.tip, this.contact, t, gain,
      smooth(t, mark.release, this.hit), 1-smooth(d, 0, 0.14));
    this.vfx.combat.trail(0, t, this.hilt, this.tip, this.tint, smooth(t, mark.gesture, mark.release) - smooth(d, 0.03, 0.21));
    if (t < mark.release) this.vfx.spawnImpactFlash(this.origin, this.hex, gain*1.15, 0.16);
  }

  private bishop(t: number, d: number): void {
    const a = this.a, mark = this.timing;
    const aim = smooth(t, 0, mark.peak);
    const fire = smooth(t, mark.gesture, mark.release);
    const rest = smooth(d, .08, .50);
    const wind = aim-fire, hold = fire-rest;
    // Both GLBs carry the crook and orb socket on RightArm, with no
    // independent wrist. The shoulder pitches the shaft along local +Z.
    const pitch = 1.27 + Math.atan2(1-this.contact.y,this.distance);
    pose(a, a.torso ?? a.body, -.06*wind + .13*hold, -.24*wind - .12*hold);
    pose(a, a.head, .08*wind - .1*hold, .18*wind + .1*hold);
    pose(a, a.rightArm, .65*wind + pitch*hold, -.16*hold, -.22*wind);
    (a.effectOrigin ?? a.head ?? a.body).getWorldPosition(this.tip);
    const gain = smooth(t,mark.charge,mark.peak) - smooth(d,.02,.26);
    if (t < mark.release) this.vfx.spawnImpactFlash(this.tip,this.hex,gain*1.45,.18);
    this.art!.stormbolt(this.tip,this.contact,t,gain,
      THREE.MathUtils.clamp((t-mark.release)/(this.hit-mark.release),0,1),1-smooth(d,.04,.22));
  }

  private queen(t: number, d: number): void {
    const a = this.a, mark = this.timing;
    const draw = smooth(t,0,mark.peak);
    const send = smooth(t,mark.gesture,mark.release);
    const wind = draw-send, hold = send-smooth(d,.05,.51);
    pose(a, a.torso ?? a.body, -.12*wind + .15*hold, -.46*wind + .25*hold);
    pose(a, a.rightArm, -.31*wind + .73*hold, -.25*hold, -.44*sin(draw*PI) - .14*wind);
    pose(a, a.leftArm, -1.15*wind - .68*hold, 0, .48*wind);
    pose(a, a.head, -.16*wind + .09*hold);
    const spin = Math.min(1,t/mark.release)**2;
    pose(a, a.staffRingA, 0, spin*PI*4);
    pose(a, a.staffRingB, -spin*PI*6);
    (a.staffCrystal ?? a.effectOrigin ?? a.head ?? a.body).getWorldPosition(this.tip);
    const glow = smooth(t,mark.charge,mark.peak) - smooth(t,mark.release,mark.impact);
    if (t < mark.release) this.vfx.spawnImpactFlash(this.tip,this.hex,glow*1.45,.18);
    if (this.crosses(t,mark.release)) this.vfx.spawnImpactFlash(this.tip,this.hex,2.1,.19);
    const invocation = smooth(t,mark.invocation!,mark.peak) - smooth(d,.15,.54);
    this.art!.wand(this.tip,t,smooth(t,mark.charge,mark.invocation!) - smooth(t,.58,mark.peak));
    // First contact is the victim's crown, independent of model or ceiling.
    const fraction = (this.height-this.contact.y)/(this.height-.06);
    const descent = d < 0 ? fraction*smooth(t,mark.release,this.hit) : fraction+(1-fraction)*smooth(d,0,.07);
    this.art!.ritual(this.tip,this.target,t,invocation,glow,descent,1-smooth(d,.075,.36),this.height);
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
      if (rook && !this.ink) this.vfx.spawnDustPuff(root.position, 3, 0.85);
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
    if (this.art) {
      if (type === 'b') this.art.discharge(this.contact, this.target, d);
      else this.art.nova(this.target, d, type === 'q' ? 5 : 8);
      if (this.crosses(d+this.hit, this.timing.shockwave!)) {
        f.spawnShockwave(this.target, this.hex, type === 'q' ? 4.1 : type === 'b' ? 1.95 : 3.45, 0.38);
      }
    }
    const recoil = smooth(d, 0, 0.12);
    const breakUp = smooth(d, 0.085, end);
    if (!this.shattered) {
      const local = this.yaw - v.root.rotation.y;
      pose(v, v.torso ?? v.body, 0.33*recoil*cos(local), 0, -0.33*recoil*sin(local));
      pose(v, v.head, -0.25*recoil);
      pose(v, v.rightArm, -0.56*recoil);
      v.root.position.copy(this.target).addScaledVector(this.axis, 0.1*recoil);
      v.body.scale.setScalar(1-breakUp);
      if (type === 'q') {
        v.root.position.y = 0.54*recoil;
        v.root.rotation.y = (v.color === 'w' ? PI : 0) + 1.45*breakUp;
      } else if (type === 'b') {
        v.root.position.addScaledVector(this.side,.048*sin(d*87)*(1-breakUp));
        v.root.position.y = .09*recoil*(1-breakUp);
      } else if (type === 'k') {
        v.root.position.addScaledVector(this.axis, 0.16*recoil);
      }
      if (d >= end) {
        this.shattered = true;
        v.animState = 'defeat';
        if (!magic) f.spawnDebrisExplosion(this.target, v.color, type === 'r' ? 13 : 7, 0.28);
        else f.spawnSparks(this.target, this.hex, 13, 1.6);
        this.remove();
      }
    }
    const light = 1-smooth(d, 0.03, magic ? 0.35 : 0.21);
    if (this.art) f.combat.halo(this.contact, 0.31, this.core, light);
    else f.combat.flare(this.contact, type === 'r' ? 0.22 : 0.32, this.core, light);
  }

  // Stage a physical strike against the shared score. All ink effects are
  // projected by the compositor, with no Classic spell, debris or flash calls.
  private inkFrame(t: number, d: number) {
    const a = this.a, v = this.v;
    const wind = smooth(t,0,this.timing.peak);
    const strike = smooth(d,-.245,.035);
    const rest = smooth(d,.06,.45);
    const brace = wind-strike, drive = strike-rest;
    this.move(t,d);
    if (this.crosses(t,this.timing.charge)) {
      const chargeKey = a.type === 'k' ? 'manhwa_king_windup'
        : a.type === 'b' ? 'manhwa_bishop_charge'
        : a.type === 'r' ? 'manhwa_rook_rush'
        : a.type === 'q' ? 'manhwa_queen_invoke'
        : null;
      if (!chargeKey || !this.audio.playCombatCue(chargeKey, { rate: this.rate, gain: 0.85, channel: 'combat_charge' })) {
        this.audio.playSwordDraw();
      }
    }
    if (a.type === 'q' && this.crosses(t,this.timing.release)) {
      this.audio.playCombatCue('manhwa_queen_sweep', { rate: this.rate, gain: 0.9, channel: 'combat_strike' });
    }
    switch (a.type) {
      case 'p': {
        const cut = smooth(t,.28,.48)-strike;
        this.left.update(t);
        this.right.update(t);
        pose(a,a.torso,.16*drive,.65*cut-.39*drive);
        pose(a,a.leftArm,-1.1*brace+.48*drive,-.41*brace,.19*drive);
        pose(a,a.rightArm,-1.21*brace+1.49*cut,.45*brace,-.24*drive);
        break;
      }
      case 'n':
        pose(a,a.steed,-.32*brace+.21*drive);
        pose(a,a.steedNeck,-.2*brace+.28*drive);
        pose(a,a.frontLeftLeg,-.84*brace+.22*drive);
        pose(a,a.frontRightLeg,-.61*brace+.33*drive);
        pose(a,a.backLeftLeg,.41*brace);
        pose(a,a.backRightLeg,.54*brace);
        pose(a,a.rightArm,.54*brace+2.1*drive,.26*drive,-.26*brace);
        break;
      case 'r':
        pose(a,a.torso,.32*brace-.14*drive,-.22*brace+.28*drive);
        pose(a,a.leftArm,-.63*brace-1.1*drive);
        pose(a,a.rightArm,-.43*brace-.9*drive);
        break;
      case 'b':
        pose(a,a.torso,-.1*brace+.24*drive,.41*brace-.45*drive);
        pose(a,a.rightArm,-1.18*brace+.56*drive,.43*drive,-.14*brace);
        pose(a,a.head,.19*brace);
        break;
      case 'q':
        pose(a,a.torso,-.12*brace+.16*drive,-.64*brace+.57*drive);
        pose(a,a.rightArm,-.85*brace+.46*drive,.34*drive,.27*brace);
        pose(a,a.leftArm,-.74*brace,-.22*drive,-.86*brace);
        pose(a,a.staffRingA,0,wind*PI*2);
        break;
      case 'k':
        pose(a,a.torso,-.22*brace+.27*drive,-.41*brace+.64*drive);
        pose(a,a.rightArm,-1.4*brace+.72*drive,.15*drive,.33*brace);
        pose(a,a.leftArm,-.7*brace+.43*drive);
        break;
    }
    if (d<0 || this.shattered) return;
    if (this.previous<this.hit) {
      v.animState = 'hit';
      if (a.type === 'n') {
        this.audio.playCombatCue('manhwa_hitstop_flash', { rate: this.rate, gain: 0.86, channel: 'manhwa_hitstop' });
        this.audio.playCombatCue('manhwa_knight_krak', { rate: this.rate, gain: 0.92, channel: 'combat_strike' });
      } else if (a.type === 'k') {
        this.audio.playCombatCue('manhwa_king_clash', { rate: this.rate, gain: 0.92, channel: 'combat_strike' });
      }
      this.audio.playShatter();
    }
    const recoil = this.ink?.reduced ? 0 : smooth(d,0,.13);
    v.root.position.copy(this.target).addScaledVector(this.axis,.19*recoil);
    pose(v,v.torso ?? v.body,-.33*recoil,0,.17*recoil);
    pose(v,v.head,-.25*recoil);
    if (t >= this.timing.defeat) {
      v.animState = 'defeat';
      this.shattered = true;
      this.remove();
    }
  }

  private classicFrame(t: number, d: number) {
    this.cues(t);
    this.move(t, d);
    this.vfx.combat.begin();
    switch (this.a.type) {
      case 'p': this.pawn(t); break;
      case 'n': this.knight(t); break;
      case 'r': this.rook(t, d); break;
      case 'k': this.king(t, d); break;
      case 'q': this.queen(t, d); break;
      case 'b': this.bishop(t, d); break;
    }
    if (d >= 0) this.impact(d);
    this.vfx.combat.flush();
  }

  frame(t: number): void {
    if (this.ink) this.inkFrame(t,t-this.hit);
    else this.classicFrame(t,t-this.hit);
    for (const [phase, time] of this.markers) {
      if (time > 0 && this.crosses(t, time)) this.emit(phase, time);
    }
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
      this.emit('cancelled', Math.max(0, this.previous));
      this.vfx.clearCombat();
      this.audio.stopCombatCues();
    }
    if (!this.shattered) this.remove();
  }
}
