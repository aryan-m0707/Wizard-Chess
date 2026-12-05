import * as THREE from 'three';
import { WizardAudio } from './audio';
import { resetRestPoses } from './pieces';
import { PieceRig, squareToWorld } from './types';
import { WizardVFX } from './vfx';

function sleepFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export class PieceAnimator {
  public speedMultiplier = 1.0;
  private cinematicAborted = false;

  public abortCinematic(): void {
    this.cinematicAborted = true;
  }

  public resetCinematicAbort(): void {
    this.cinematicAborted = false;
  }

  private cueRate(): number {
    return THREE.MathUtils.clamp(1 + (this.speedMultiplier - 1) * 0.45, 0.9, 1.38);
  }

  constructor(
    private readonly vfx: WizardVFX,
    private readonly audio: WizardAudio
  ) {}

  private async runTimed(
    duration: number,
    onUpdate: (t: number, dt: number) => void,
    cancellable = false
  ): Promise<void> {
    let elapsed = 0;
    let last = performance.now();
    const effDuration = Math.max(0.01, duration / this.speedMultiplier);
    while (elapsed < effDuration) {
      if (cancellable && this.cinematicAborted) break;
      const now = await sleepFrame();
      if (cancellable && this.cinematicAborted) break;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      onUpdate(Math.min(1, elapsed / effDuration), dt * this.speedMultiplier);
    }
    onUpdate(1, 0);
  }

  public async rotateTowards(rig: PieceRig, targetYaw: number, duration = 0.2): Promise<void> {
    const startYaw = rig.root.rotation.y;
    await this.runTimed(duration, (t) => {
      rig.root.rotation.y = lerpAngle(startYaw, targetYaw, easeInOutQuad(t));
    });
  }

  public async walkTo(
    rig: PieceRig,
    startPos: THREE.Vector3,
    endPos: THREE.Vector3,
    setIdleOnEnd = true
  ): Promise<void> {
    const dist = startPos.distanceTo(endPos);
    if (dist < 0.01) {
      if (setIdleOnEnd) rig.animState = 'idle';
      return;
    }

    rig.animState = 'moving';
    const targetYaw = Math.atan2(endPos.x - startPos.x, endPos.z - startPos.z);
    await this.rotateTowards(rig, targetYaw, 0.16);

    if (rig.type === 'n') {
      await this.gallopLeap(rig, startPos, endPos, 0.7);
      if (setIdleOnEnd) rig.animState = 'idle';
      return;
    }

    const heavy = rig.type === 'r' || rig.type === 'k';
    const speed = heavy ? 2.55 : 3.25;
    const duration = Math.max(0.38, Math.min(1.15, dist / speed));
    const stepFreq = heavy ? 8.5 : 12.0;
    let nextStepPhase = Math.PI * 0.5;

    const bRest = rig.restPoses.get(rig.body);
    const bBaseY = bRest ? bRest.pos.y : 0;
    const bBaseZ = bRest ? bRest.pos.z : 0;
    const bBaseRotX = bRest ? bRest.rot.x : 0;
    const bBaseRotY = bRest ? bRest.rot.y : 0;
    const bBaseRotZ = bRest ? bRest.rot.z : 0;

    await this.runTimed(duration, (t) => {
      const e = easeInOutQuad(t);
      rig.root.position.lerpVectors(startPos, endPos, e);

      const phase = t * duration * stepFreq;
      const swing = Math.sin(phase);
      const bob = Math.abs(Math.sin(phase)) * (heavy ? 0.06 : 0.085);
      rig.body.position.y = bBaseY + bob;
      rig.body.position.z = THREE.MathUtils.lerp(rig.body.position.z, bBaseZ, Math.min(1, t * 6));
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, bBaseRotX, Math.min(1, t * 6));
      rig.body.rotation.y = THREE.MathUtils.lerp(rig.body.rotation.y, bBaseRotY, Math.min(1, t * 6));
      rig.body.rotation.z = bBaseRotZ + Math.cos(phase) * 0.035;

      if (rig.torso) {
        const tBase = rig.restPoses.get(rig.torso);
        if (tBase) {
          rig.torso.rotation.x = tBase.rot.x + (heavy ? 0.05 : 0.08);
          rig.torso.rotation.y = tBase.rot.y + swing * 0.06;
        }
      }
      if (rig.head) {
        const hBase = rig.restPoses.get(rig.head);
        if (hBase) {
          rig.head.rotation.y = hBase.rot.y - swing * 0.05;
        }
      }

      if (rig.leftLeg && rig.rightLeg) {
        rig.leftLeg.rotation.x = swing * 0.45;
        rig.rightLeg.rotation.x = -swing * 0.45;
      }
      if (rig.leftArm && rig.rightArm) {
        const lBase = rig.restPoses.get(rig.leftArm);
        const rBase = rig.restPoses.get(rig.rightArm);
        rig.leftArm.rotation.x = (lBase ? lBase.rot.x : 0) - swing * 0.24;
        rig.rightArm.rotation.x = (rBase ? rBase.rot.x : 0) + swing * 0.24;
      } else if (rig.rightArm) {
        const rBase = rig.restPoses.get(rig.rightArm);
        rig.rightArm.rotation.x = (rBase ? rBase.rot.x : 0) + swing * 0.18;
      }

      if (phase >= nextStepPhase) {
        nextStepPhase += Math.PI;
        this.audio.playStep(heavy);
        this.vfx.spawnDustPuff(rig.root.position, heavy ? 5 : 3, heavy ? 0.85 : 0.55);
      }
    });

    // Smooth settle back to neutral stance so transition to continuous idle breathing never snaps
    const settleStart = new Map<THREE.Object3D, { pos: THREE.Vector3; rot: THREE.Euler }>();
    rig.restPoses.forEach((_, obj) => {
      if (obj === rig.root) return;
      settleStart.set(obj, { pos: obj.position.clone(), rot: obj.rotation.clone() });
    });
    await this.runTimed(0.11, (t) => {
      const e = easeInOutQuad(t);
      rig.restPoses.forEach((rest, obj) => {
        if (obj === rig.root) return;
        const s = settleStart.get(obj);
        if (!s) return;
        obj.position.lerpVectors(s.pos, rest.pos, e);
        obj.rotation.x = THREE.MathUtils.lerp(s.rot.x, rest.rot.x, e);
        obj.rotation.y = THREE.MathUtils.lerp(s.rot.y, rest.rot.y, e);
        obj.rotation.z = THREE.MathUtils.lerp(s.rot.z, rest.rot.z, e);
      });
    });

    resetRestPoses(rig);
    if (setIdleOnEnd) {
      rig.animState = 'idle';
    }
  }

  private async gallopLeap(
    rig: PieceRig,
    startPos: THREE.Vector3,
    endPos: THREE.Vector3,
    duration: number
  ): Promise<void> {
    this.audio.playStep(true);
    this.vfx.spawnDustPuff(startPos, 6, 0.9);

    await this.runTimed(duration, (t) => {
      const e = easeInOutQuad(t);
      rig.root.position.lerpVectors(startPos, endPos, e);

      const arc = Math.sin(t * Math.PI) * 1.5;
      rig.body.position.y = arc;

      if (rig.steed) {
        rig.steed.rotation.x = Math.cos(t * Math.PI) * -0.3;
      }
      if (rig.frontLeftLeg && rig.frontRightLeg && rig.backLeftLeg && rig.backRightLeg) {
        const kick = Math.sin(t * Math.PI * 2.5) * 0.55;
        rig.frontLeftLeg.rotation.x = -0.95 + kick * 0.4;
        rig.frontRightLeg.rotation.x = -0.65 - kick * 0.4;
        rig.backLeftLeg.rotation.x = 0.4 - kick * 0.3;
        rig.backRightLeg.rotation.x = 0.35 + kick * 0.3;
      }
      if (rig.rightArm) {
        rig.rightArm.rotation.x = -0.45 - Math.sin(t * Math.PI) * 0.6;
      }
    });

    this.audio.playStep(true);
    this.vfx.spawnDustPuff(endPos, 8, 1.15);
    this.vfx.addShake(0.09);
    resetRestPoses(rig);
  }

  public async executeCapture(
    attacker: PieceRig,
    victim: PieceRig,
    fromSq: string,
    toSq: string,
    onShatterVictim: () => void
  ): Promise<void> {
    const startPos = squareToWorld(fromSq);
    const targetPos = squareToWorld(toSq);
    const dir = targetPos.clone().sub(startPos);
    const dist = dir.length();
    const dirNorm = dist > 0.001 ? dir.clone().normalize() : new THREE.Vector3(0, 0, 1);
    const attackYaw = Math.atan2(dirNorm.x, dirNorm.z);
    const accentHex = attacker.color === 'w' ? 0x62d8ff : 0xff5a36;

    const isCaster = attacker.type === 'b' || attacker.type === 'q';
    attacker.animState = isCaster ? 'casting' : 'attacking';
    victim.animState = 'hit';

    this.audio.beginCombatDuck();
    try {
      await this.rotateTowards(attacker, attackYaw, 0.16);

      if (attacker.type === 'n') {
        await this.knightCaptureFinisher(attacker, victim, startPos, targetPos, accentHex, onShatterVictim);
        resetRestPoses(attacker);
      } else {
        // Every piece attacks cleanly from its own square, destroys the enemy, then peacefully advances to targetPos.
        switch (attacker.type) {
          case 'p':
            await this.pawnFinisher(attacker, victim, targetPos, onShatterVictim);
            await this.sheathePawnSwords(attacker);
            break;
          case 'r':
            await this.rookFinisher(attacker, victim, targetPos, accentHex, onShatterVictim);
            break;
          case 'b':
            await this.bishopFinisher(attacker, victim, targetPos, onShatterVictim);
            break;
          case 'q':
            await this.queenFinisher(attacker, victim, targetPos, attackYaw, onShatterVictim);
            break;
          case 'k':
            await this.kingFinisher(attacker, victim, targetPos, attackYaw, onShatterVictim);
            break;
        }

        // Peacefully march from origin square onto the captured square (keeping animState='moving' until home turn finishes)
        await this.walkTo(attacker, attacker.root.position.clone(), targetPos, false);
      }

      victim.animState = 'defeat';
      const homeYaw = attacker.color === 'w' ? Math.PI : 0;
      await this.rotateTowards(attacker, homeYaw, 0.22);
      attacker.root.position.copy(targetPos);
      resetRestPoses(attacker);
      attacker.root.visible = true;
      attacker.body.visible = true;
      attacker.animState = 'idle';
    } finally {
      this.audio.endCombatDuck();
    }
  }

  private attachToSocket(obj: THREE.Object3D | undefined, socket: THREE.Object3D | undefined): void {
    if (!obj || !socket) return;
    socket.attach(obj);
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
  }

  private async sheathePawnSwords(rig: PieceRig): Promise<void> {
    if (!rig.leftArm || !rig.rightArm || !rig.swordL || !rig.swordR) return;
    const lBase = rig.restPoses.get(rig.leftArm);
    const rBase = rig.restPoses.get(rig.rightArm);
    const lx0 = lBase ? lBase.rot.x : 0;
    const lz0 = lBase ? lBase.rot.z : 0;
    const rx0 = rBase ? rBase.rot.x : 0;
    const rz0 = rBase ? rBase.rot.z : 0;

    // 1. Raise both blades over shoulders back toward crossed scabbards
    await this.runTimed(0.20, (t) => {
      const e = easeInOutQuad(t);
      rig.leftArm!.rotation.x = THREE.MathUtils.lerp(lx0 - 1.15, lx0 - 2.55, e);
      rig.leftArm!.rotation.z = THREE.MathUtils.lerp(lz0 + 0.35, lz0 - 0.38, e);
      rig.rightArm!.rotation.x = THREE.MathUtils.lerp(rx0 - 1.15, rx0 - 2.55, e);
      rig.rightArm!.rotation.z = THREE.MathUtils.lerp(rz0 - 0.35, rz0 + 0.38, e);
    });

    if (!this.audio.playCombatCue('pawn_draw', { gain: 0.72, rate: this.cueRate(), channel: 'pawn_draw' })) {
      this.audio.playSwordDraw();
    }
    this.attachToSocket(rig.swordL, rig.sheathSocketL);
    this.attachToSocket(rig.swordR, rig.sheathSocketR);

    // 2. Relax arms cleanly back down to rest pose
    await this.runTimed(0.20, (t) => {
      const e = easeInOutQuad(t);
      rig.leftArm!.rotation.x = THREE.MathUtils.lerp(lx0 - 2.55, lx0, e);
      rig.leftArm!.rotation.z = THREE.MathUtils.lerp(lz0 - 0.38, lz0, e);
      rig.rightArm!.rotation.x = THREE.MathUtils.lerp(rx0 - 2.55, rx0, e);
      rig.rightArm!.rotation.z = THREE.MathUtils.lerp(rz0 + 0.38, rz0, e);
    });
  }

  private async pawnFinisher(
    attacker: PieceRig,
    victim: PieceRig,
    targetPos: THREE.Vector3,
    onShatter: () => void
  ): Promise<void> {
    const fireHex = attacker.color === 'w' ? 0x4fd2ff : 0xff4d2e;
    const hasDualSwords = Boolean(
      attacker.leftArm &&
        attacker.rightArm &&
        attacker.swordL &&
        attacker.swordR &&
        attacker.handSocketL &&
        attacker.handSocketR &&
        attacker.sheathSocketL &&
        attacker.sheathSocketR
    );

    if (!hasDualSwords) {
      // Fallback for non-GLB procedural rig
      this.audio.playAttackWindup('p');
      await this.runTimed(0.28, (t) => {
        const e = easeOutBack(t);
        attacker.body.position.y = 0.08 * e;
        if (attacker.leftArm) attacker.leftArm.rotation.x = -1.1 * e;
        if (attacker.rightArm) attacker.rightArm.rotation.x = -2.25 * e;
      });
      await this.runTimed(0.14, (t) => {
        if (attacker.rightArm) attacker.rightArm.rotation.x = THREE.MathUtils.lerp(-2.25, 0.8, t);
        attacker.body.rotation.x = THREE.MathUtils.lerp(0, 0.28, t);
      });
      this.audio.playAttackImpact('p');
      this.vfx.spawnImpactFlash(targetPos.clone().setY(0.9), fireHex, 10, 0.3);
      this.vfx.spawnSlashArc(targetPos, attacker.root.rotation.y, fireHex, 0.45);
      this.vfx.spawnShockwave(targetPos, fireHex, 2.0, 0.45);
      this.vfx.spawnDebrisExplosion(targetPos, victim.color, 32, 1.05);
      this.vfx.addShake(0.18);
      onShatter();
      await this.runTimed(0.25, () => {});
      return;
    }

    const lBase = attacker.restPoses.get(attacker.leftArm!)!;
    const rBase = attacker.restPoses.get(attacker.rightArm!)!;
    const torsoBase = attacker.torso ? attacker.restPoses.get(attacker.torso) : undefined;
    const headBase = attacker.head ? attacker.restPoses.get(attacker.head) : undefined;

    // 1. Reach back smoothly to grip both sword hilts over the shoulders
    await this.runTimed(0.20, (t) => {
      const e = easeInOutQuad(t);
      attacker.leftArm!.rotation.x = lBase.rot.x - 2.55 * e;
      attacker.leftArm!.rotation.z = lBase.rot.z - 0.38 * e;
      attacker.rightArm!.rotation.x = rBase.rot.x - 2.55 * e;
      attacker.rightArm!.rotation.z = rBase.rot.z + 0.38 * e;
      if (attacker.torso && torsoBase) attacker.torso.rotation.x = torsoBase.rot.x + 0.14 * e;
      if (attacker.head && headBase) attacker.head.rotation.x = headBase.rot.x - 0.12 * e;
    });

    // 2. Simultaneously draw both blades out of the crossed back scabbards into combat stance
    if (!this.audio.playCombatCue('pawn_draw', { rate: this.cueRate(), channel: 'pawn_draw' })) {
      this.audio.playSwordDraw();
    }
    this.attachToSocket(attacker.swordL, attacker.handSocketL);
    this.attachToSocket(attacker.swordR, attacker.handSocketR);

    await this.runTimed(0.24, (t) => {
      const e = easeOutBack(t);
      attacker.leftArm!.rotation.x = THREE.MathUtils.lerp(lBase.rot.x - 2.55, lBase.rot.x - 1.28, e);
      attacker.leftArm!.rotation.z = THREE.MathUtils.lerp(lBase.rot.z - 0.38, lBase.rot.z + 0.58, e);
      attacker.leftArm!.rotation.y = lBase.rot.y + 0.35 * e;
      attacker.rightArm!.rotation.x = THREE.MathUtils.lerp(rBase.rot.x - 2.55, rBase.rot.x - 1.28, e);
      attacker.rightArm!.rotation.z = THREE.MathUtils.lerp(rBase.rot.z + 0.38, rBase.rot.z - 0.58, e);
      attacker.rightArm!.rotation.y = rBase.rot.y - 0.35 * e;
      if (attacker.torso && torsoBase) attacker.torso.rotation.x = THREE.MathUtils.lerp(torsoBase.rot.x + 0.14, torsoBase.rot.x - 0.08, e);
    });

    // Brief ready combat stance pulse + blade sparks
    await this.runTimed(0.11, () => {
      if (Math.random() < 0.45) {
        const p = new THREE.Vector3();
        attacker.handSocketR!.getWorldPosition(p);
        this.vfx.spawnSparks(p, fireHex, 2, 1.5);
      }
    });

    // 3. Fierce Dual-Sword X Cross-Slash!
    let usedSampledSlash = false;
    let trailed = false;
    await this.runTimed(0.20, (t) => {
      const e = easeInOutQuad(t);
      attacker.leftArm!.rotation.x = THREE.MathUtils.lerp(lBase.rot.x - 1.28, lBase.rot.x + 0.55, e);
      attacker.leftArm!.rotation.z = THREE.MathUtils.lerp(lBase.rot.z + 0.58, lBase.rot.z - 0.65, e);
      attacker.leftArm!.rotation.y = THREE.MathUtils.lerp(lBase.rot.y + 0.35, lBase.rot.y - 0.52, e);

      attacker.rightArm!.rotation.x = THREE.MathUtils.lerp(rBase.rot.x - 1.28, rBase.rot.x + 0.55, e);
      attacker.rightArm!.rotation.z = THREE.MathUtils.lerp(rBase.rot.z - 0.58, rBase.rot.z + 0.65, e);
      attacker.rightArm!.rotation.y = THREE.MathUtils.lerp(rBase.rot.y - 0.35, rBase.rot.y + 0.52, e);

      if (attacker.torso && torsoBase) {
        attacker.torso.rotation.x = THREE.MathUtils.lerp(torsoBase.rot.x - 0.08, torsoBase.rot.x + 0.28, e);
      }
      attacker.body.position.y = Math.sin(t * Math.PI) * 0.09;
      victim.body.rotation.x = -0.26 * t;

      if (t >= 0.42 && !trailed) {
        trailed = true;
        usedSampledSlash = this.audio.playCombatCue('pawn_slash', { rate: this.cueRate(), channel: 'combat_strike' });
        if (!usedSampledSlash) this.audio.playDualSlash();
        const hitCenter = targetPos.clone().setY(0.68);
        this.vfx.spawnSwordTrail(hitCenter, attacker.root.rotation.y, 0.55, fireHex, 0.28);
        this.vfx.spawnSwordTrail(hitCenter, attacker.root.rotation.y, -0.55, fireHex, 0.28);
        this.vfx.spawnSparks(hitCenter, 0xffe49e, 14, 4.2);
      }
    });

    // 4. Synchronized impact & enemy stone shatter
    if (usedSampledSlash) {
      this.audio.playShatter();
    } else {
      this.audio.playAttackImpact('p');
    }
    this.vfx.spawnImpactFlash(targetPos.clone().setY(0.85), fireHex, 11, 0.32);
    this.vfx.spawnShockwave(targetPos, fireHex, 2.2, 0.46);
    this.vfx.spawnDebrisExplosion(targetPos, victim.color, 34, 1.08);
    this.vfx.addShake(0.2);
    onShatter();

    // Hold follow-through stance briefly, then walkTo + sheathePawnSwords runs!
    await this.runTimed(0.18, (t) => {
      const e = easeInOutQuad(t);
      attacker.leftArm!.rotation.x = THREE.MathUtils.lerp(lBase.rot.x + 0.55, lBase.rot.x - 1.15, e);
      attacker.leftArm!.rotation.z = THREE.MathUtils.lerp(lBase.rot.z - 0.65, lBase.rot.z + 0.35, e);
      attacker.rightArm!.rotation.x = THREE.MathUtils.lerp(rBase.rot.x + 0.55, rBase.rot.x - 1.15, e);
      attacker.rightArm!.rotation.z = THREE.MathUtils.lerp(rBase.rot.z + 0.65, rBase.rot.z - 0.35, e);
      if (attacker.torso && torsoBase) {
        attacker.torso.rotation.x = THREE.MathUtils.lerp(torsoBase.rot.x + 0.28, torsoBase.rot.x, e);
      }
    });
  }

  private async knightCaptureFinisher(
    attacker: PieceRig,
    victim: PieceRig,
    startPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    accentHex: number,
    onShatter: () => void
  ): Promise<void> {
    this.audio.playAttackWindup('n');
    const slamHex = attacker.color === 'w' ? 0xffc857 : 0xff4726;
    let strikeStarted = false;
    let usedSampledStrike = false;
    let shattered = false;

    // Rearing charge & meteor leap
    await this.runTimed(0.84, (t) => {
      const moveT = Math.min(1, t / 0.78);
      attacker.root.position.lerpVectors(startPos, targetPos, easeInOutQuad(moveT));

      const arc = Math.sin(moveT * Math.PI) * 2.15;
      attacker.body.position.y = arc;

      if (attacker.steed) {
        attacker.steed.rotation.x =
          moveT < 0.55 ? -0.4 * (moveT / 0.55) : THREE.MathUtils.lerp(-0.4, 0.38, (moveT - 0.55) / 0.45);
      }
      if (attacker.rightArm) {
        attacker.rightArm.rotation.x =
          moveT < 0.6 ? -2.2 * (moveT / 0.6) : THREE.MathUtils.lerp(-2.2, 0.85, (moveT - 0.6) / 0.4);
      }
      if (Math.random() < 0.4) {
        this.vfx.spawnSparks(attacker.root.position.clone().setY(arc + 0.45), slamHex, 2, 1.6);
      }

      if (t >= 0.60 && !strikeStarted) {
        strikeStarted = true;
        usedSampledStrike = this.audio.playCombatCue('knight_leap', { rate: this.cueRate(), channel: 'combat_strike' });
      }

      if (t >= 0.74 && !shattered) {
        shattered = true;
        if (usedSampledStrike) {
          this.audio.playShatter();
        } else {
          this.audio.playAttackImpact('n');
        }
        this.vfx.spawnImpactFlash(targetPos.clone().setY(1.0), slamHex, 14, 0.36);
        this.vfx.spawnShockwave(targetPos, slamHex, 2.9, 0.58);
        this.vfx.spawnShockwave(targetPos, accentHex, 2.1, 0.42);
        this.vfx.spawnDebrisExplosion(targetPos, victim.color, 36, 1.25);
        this.vfx.addShake(0.28);
        onShatter();
      }
    });
  }

  private async rookFinisher(
    attacker: PieceRig,
    victim: PieceRig,
    targetPos: THREE.Vector3,
    accentHex: number,
    onShatter: () => void
  ): Promise<void> {
    // Advance close to the victim's square before delivering the melee shield bash & slam
    const startPos = attacker.root.position.clone();
    const toTarget = targetPos.clone().sub(startPos);
    const dist = toTarget.length();
    if (dist > 1.35) {
      const dirNorm = toTarget.normalize();
      const approachPos = targetPos.clone().addScaledVector(dirNorm, -1.05);
      await this.walkTo(attacker, startPos, approachPos, false);
      attacker.animState = 'attacking';
      await this.rotateTowards(attacker, Math.atan2(dirNorm.x, dirNorm.z), 0.1);
    }

    this.audio.playAttackWindup('r');
    const impactHex = attacker.color === 'w' ? 0xd9a84e : 0xff7b29;
    const bBase = attacker.restPoses.get(attacker.body);
    const lBase = attacker.leftArm ? attacker.restPoses.get(attacker.leftArm) : undefined;
    const rBase = attacker.rightArm ? attacker.restPoses.get(attacker.rightArm) : undefined;
    const baseBy = bBase ? bBase.pos.y : 0;
    const baseBz = bBase ? bBase.pos.z : 0;

    // 1. Brace heavy tower shield in front & coil fortress weight backward
    await this.runTimed(0.32, (t) => {
      const e = easeInOutQuad(t);
      attacker.body.position.z = baseBz - 0.14 * e;
      attacker.body.rotation.x = -0.14 * e;
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.y = lBase.rot.y + 0.55 * e;
        attacker.leftArm.rotation.x = lBase.rot.x - 0.18 * e;
      }
      if (attacker.rightArm && rBase) {
        attacker.rightArm.rotation.x = rBase.rot.x + 0.35 * e;
      }
    });

    // 2. Heavy Shield Bash ram forward!
    this.vfx.spawnDustPuff(attacker.root.position.clone().setY(0.1), 8, 1.3);
    await this.runTimed(0.16, (t) => {
      const e = Math.min(1, t * 1.15);
      attacker.body.position.z = THREE.MathUtils.lerp(baseBz - 0.14, baseBz + 0.24, e);
      attacker.body.rotation.x = THREE.MathUtils.lerp(-0.14, 0.24, e);
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.y = THREE.MathUtils.lerp(lBase.rot.y + 0.55, lBase.rot.y + 0.85, e);
        attacker.leftArm.rotation.x = THREE.MathUtils.lerp(lBase.rot.x - 0.18, lBase.rot.x + 0.28, e);
      }
    });

    // Shield bash jolts target backward with sparks & dust
    this.audio.playStep(true);
    this.vfx.spawnImpactFlash(targetPos.clone().setY(0.85), impactHex, 10, 0.28);
    this.vfx.spawnSparks(targetPos.clone().setY(0.85), impactHex, 14, 2.8);
    this.vfx.spawnDustPuff(targetPos, 10, 1.5);
    this.vfx.addShake(0.22);
    victim.body.position.z -= 0.16;
    victim.body.rotation.x = -0.22;

    // 3. Fortress rises slightly then slams straight down with immense stone weight!
    await this.runTimed(0.24, (t) => {
      const e = easeOutBack(t);
      attacker.body.position.y = baseBy + 0.32 * e;
      attacker.body.position.z = THREE.MathUtils.lerp(baseBz + 0.24, baseBz + 0.12, t);
      attacker.body.rotation.x = THREE.MathUtils.lerp(0.24, -0.1, t);
    });

    await this.runTimed(0.12, (t) => {
      attacker.body.position.y = THREE.MathUtils.lerp(baseBy + 0.32, baseBy - 0.06, t);
      attacker.body.rotation.x = THREE.MathUtils.lerp(-0.1, 0.16, t);
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.x = THREE.MathUtils.lerp(lBase.rot.x + 0.28, lBase.rot.x - 0.05, t);
      }
    });

    // 4. Physical seismic crush — stone debris, shockwave, heavy dust clouds (no arcane magic circles)
    if (this.audio.playCombatCue('rook_slam', { rate: this.cueRate(), channel: 'combat_strike' })) {
      this.audio.playShatter();
    } else {
      this.audio.playAttackImpact('r');
    }
    this.vfx.spawnImpactFlash(targetPos.clone().setY(0.65), impactHex, 14, 0.36);
    this.vfx.spawnShockwave(targetPos, impactHex, 3.6, 0.56);
    this.vfx.spawnShockwave(targetPos, accentHex, 2.4, 0.44);
    this.vfx.spawnDustPuff(targetPos, 18, 2.2);
    this.vfx.spawnDustPuff(attacker.root.position.clone().setY(0.1), 10, 1.6);
    this.vfx.spawnDebrisExplosion(targetPos, victim.color, 44, 1.42);
    this.vfx.addShake(0.42);
    onShatter();

    await this.runTimed(0.28, (t) => {
      const e = easeInOutQuad(t);
      attacker.body.position.y = THREE.MathUtils.lerp(baseBy - 0.06, baseBy, e);
      attacker.body.position.z = THREE.MathUtils.lerp(baseBz + 0.12, baseBz, e);
      attacker.body.rotation.x = THREE.MathUtils.lerp(0.16, bBase ? bBase.rot.x : 0, e);
    });
  }

  /**
   * BISHOP: Raises Shepherd's Crook Magic Staff, summons spinning magic circles,
   * unleashes crackling forked 3D lightning bolts straight from the crook orb into the enemy,
   * detonating them in an electric light-pillar explosion before marching onto the square!
   */
  private async bishopFinisher(
    attacker: PieceRig,
    victim: PieceRig,
    targetPos: THREE.Vector3,
    onShatter: () => void
  ): Promise<void> {
    if (!this.audio.playCombatCue('bishop_charge', { rate: this.cueRate(), channel: 'combat_charge' })) {
      this.audio.playAttackWindup('b');
    }
    const boltHex = attacker.color === 'w' ? 0x5ae6ff : 0xff3f6c;

    this.vfx.spawnMagicCircle(attacker.root.position, boltHex, 0.72, 0.95);
    this.vfx.spawnMagicCircle(targetPos, boltHex, 0.85, 0.95);

    // 1. Raise Shepherd's Crook staff and charge orb
    await this.runTimed(0.4, (t) => {
      const e = easeInOutQuad(t);
      if (attacker.rightArm) attacker.rightArm.rotation.x = -1.15 * e;
      if (attacker.leftArm) attacker.leftArm.rotation.x = -1.1 * e;
      attacker.body.position.y = Math.sin(t * Math.PI) * 0.1;

      if (Math.random() < 0.5 && attacker.effectOrigin) {
        const p = new THREE.Vector3();
        attacker.effectOrigin.getWorldPosition(p);
        this.vfx.spawnSparks(p, boltHex, 3, 1.4);
      }
    });

    // 2. Sustained crackling lightning storm from staff orb into enemy piece!
    const originPos = new THREE.Vector3();
    if (attacker.effectOrigin) {
      attacker.effectOrigin.getWorldPosition(originPos);
    } else {
      originPos.copy(attacker.root.position).add(new THREE.Vector3(0, 1.5, 0));
    }
    const impactCenter = targetPos.clone().add(new THREE.Vector3(0, 0.85, 0));

    this.vfx.spawnImpactFlash(originPos, boltHex, 10, 0.45);
    this.vfx.spawnImpactFlash(impactCenter, boltHex, 14, 0.48);
    this.vfx.spawnProjectile(originPos, impactCenter, boltHex, 0.22, 0.35);

    const usedSampledStrike = this.audio.playCombatCue('bishop_strike', { rate: this.cueRate(), channel: 'combat_strike' });
    let nextBoltAt = 0;
    await this.runTimed(0.42, (t) => {
      if (t >= nextBoltAt) {
        nextBoltAt += 0.22;
        this.vfx.spawnArcaneBeam(originPos, impactCenter, boltHex, 0.22);
        this.vfx.spawnArcaneBeam(originPos, impactCenter, 0xffffff, 0.16);
        this.vfx.spawnSparks(impactCenter, boltHex, 8, 3.2);
      }
      // Enemy convulses violently under lightning current
      victim.body.position.x = (Math.random() - 0.5) * 0.14;
      victim.body.position.z = (Math.random() - 0.5) * 0.14;
      victim.body.position.y = 0.15 + Math.random() * 0.08;
    });

    // 3. Cataclysmic electric detonation
    if (usedSampledStrike) {
      this.audio.playShatter();
    } else {
      this.audio.playAttackImpact('b');
    }
    this.vfx.spawnLightPillar(targetPos, boltHex, 4.4, 0.52, 0.48);
    this.vfx.spawnShockwave(targetPos, boltHex, 3.0, 0.55);
    this.vfx.spawnDebrisExplosion(targetPos, victim.color, 38, 1.25);
    this.vfx.addShake(0.26);
    onShatter();
    await this.runTimed(0.28, () => {});
  }

  private async queenFinisher(
    attacker: PieceRig,
    victim: PieceRig,
    targetPos: THREE.Vector3,
    _yaw: number,
    onShatter: () => void
  ): Promise<void> {
    const usedSampledQueen = this.audio.playCombatCue('queen_full', { rate: this.cueRate(), channel: 'combat_strike' });
    if (!usedSampledQueen) {
      this.audio.playCelestialCast();
    }
    const isWhite = attacker.color === 'w';
    const celestialHex = isWhite ? 0x2cb8ff : 0xffaa2b;
    const celestialBright = isWhite ? 0x7ae2ff : 0xffe07a;
    const celestialCore = isWhite ? 0xe6f8ff : 0xfff3c4;

    const rBase = attacker.rightArm ? attacker.restPoses.get(attacker.rightArm) : undefined;
    const lBase = attacker.leftArm ? attacker.restPoses.get(attacker.leftArm) : undefined;
    const hBase = attacker.head ? attacker.restPoses.get(attacker.head) : undefined;
    const origEmissives = new Map<THREE.MeshStandardMaterial, number>();

    // Flare Queen's celestial staff crystal & spawn rotating arcane symbols + floating motes
    attacker.glowMeshes?.forEach((m) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && typeof mat.emissiveIntensity === 'number') {
        origEmissives.set(mat, mat.emissiveIntensity);
      }
    });

    this.vfx.spawnMagicCircle(attacker.root.position, celestialHex, 0.82, 1.35);
    this.vfx.spawnCelestialMotes(attacker.root.position, celestialBright, 18, 0.78, true);

    // 1. Raise majestic celestial staff & begin invocation
    await this.runTimed(0.46, (t, dt) => {
      const e = easeInOutQuad(t);
      if (attacker.rightArm && rBase) {
        attacker.rightArm.rotation.x = rBase.rot.x - 0.82 * e;
        attacker.rightArm.rotation.z = rBase.rot.z - 0.16 * e;
      }
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.x = lBase.rot.x - 1.15 * e;
      }
      if (attacker.head && hBase) {
        attacker.head.rotation.x = hBase.rot.x - 0.14 * e;
      }
      if (attacker.staffRingA) attacker.staffRingA.rotation.y += dt * 7.5;
      if (attacker.staffRingB) attacker.staffRingB.rotation.x -= dt * 9.0;
      origEmissives.forEach((baseVal, mat) => {
        mat.emissiveIntensity = baseVal + 3.0 * e;
      });

      if (Math.random() < 0.45 && attacker.effectOrigin) {
        const p = new THREE.Vector3();
        attacker.effectOrigin.getWorldPosition(p);
        this.vfx.spawnSparks(p, celestialBright, 2, 1.6);
      }
    });

    // 2. Mysterious celestial sky vortex forms high above the targeted enemy
    this.vfx.spawnCelestialVortex(targetPos, celestialHex, 1.45, 1.28, celestialBright);
    this.vfx.spawnMagicCircle(targetPos, celestialHex, 0.92, 1.15);
    this.vfx.spawnCelestialMotes(targetPos, celestialBright, 14, 0.72, true);

    await this.runTimed(0.36, (t, dt) => {
      if (attacker.staffRingA) attacker.staffRingA.rotation.y += dt * 9.5;
      if (attacker.staffRingB) attacker.staffRingB.rotation.x -= dt * 11.0;
      // Target trembles under the gathering celestial pull above
      victim.body.position.y = 0.16 * t;
      victim.body.position.x = (Math.random() - 0.5) * 0.06;
      victim.body.position.z = (Math.random() - 0.5) * 0.06;
    });

    // 3. Powerful column of celestial energy descends from the overhead vortex
    if (!usedSampledQueen) {
      this.audio.playCelestialBeam();
    }
    this.vfx.spawnCelestialColumn(targetPos, celestialHex, 4.5, 0.58, 0.74, celestialCore);
    this.vfx.spawnImpactFlash(targetPos.clone().setY(1.2), celestialBright, 13, 0.52);
    this.vfx.addShake(0.18);

    // Clone victim materials locally so glowing cracks affect ONLY the captured piece (never shared board materials!)
    const victimClonedMats: THREE.MeshStandardMaterial[] = [];
    const clonedMap = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    victim.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m.userData.isHitbox) return;
      const orig = m.material;
      if (Array.isArray(orig)) {
        m.material = orig.map((om) => {
          if (!om || !(om as THREE.MeshStandardMaterial).isMeshStandardMaterial) return om;
          let cloned = clonedMap.get(om);
          if (!cloned) {
            cloned = (om as THREE.MeshStandardMaterial).clone();
            clonedMap.set(om, cloned);
            victimClonedMats.push(cloned);
          }
          return cloned;
        });
      } else if (orig && (orig as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        let cloned = clonedMap.get(orig);
        if (!cloned) {
          cloned = (orig as THREE.MeshStandardMaterial).clone();
          clonedMap.set(orig, cloned);
          victimClonedMats.push(cloned);
        }
        m.material = cloned;
      }
    });

    this.vfx.spawnGlowingCracks(targetPos, celestialBright, 12);

    await this.runTimed(0.36, (t, dt) => {
      if (attacker.staffRingA) attacker.staffRingA.rotation.y += dt * 8.0;
      if (attacker.staffRingB) attacker.staffRingB.rotation.x -= dt * 9.5;
      victim.body.position.x = (Math.random() - 0.5) * 0.14;
      victim.body.position.z = (Math.random() - 0.5) * 0.14;
      victim.body.position.y = 0.16 + Math.sin(t * Math.PI * 6) * 0.04;
      victimClonedMats.forEach((mat) => {
        mat.emissive.setHex(celestialHex);
        mat.emissiveIntensity = 1.6 * t;
      });
    });

    // 4. Celestial disintegration into stone fragments & lingering magical dust
    if (usedSampledQueen) {
      this.audio.playShatter();
    } else {
      this.audio.playAttackImpact('q');
    }
    this.vfx.spawnImpactFlash(targetPos.clone().setY(0.95), celestialBright, 15, 0.48);
    this.vfx.spawnShockwave(targetPos, celestialHex, 3.4, 0.65);
    this.vfx.spawnShockwave(targetPos, celestialBright, 2.3, 0.48);
    this.vfx.spawnDebrisExplosion(targetPos.clone().setY(0.65), victim.color, 40, 1.32);
    this.vfx.spawnCelestialMotes(targetPos, celestialBright, 24, 1.1, false);
    this.vfx.addShake(0.28);
    onShatter();
    victimClonedMats.forEach((mat) => mat.dispose());

    // 5. Gradually lower staff & fade celestial intensity before Queen advances
    await this.runTimed(0.32, (t, dt) => {
      const e = easeInOutQuad(t);
      if (attacker.rightArm && rBase) {
        attacker.rightArm.rotation.x = THREE.MathUtils.lerp(rBase.rot.x - 0.82, rBase.rot.x, e);
        attacker.rightArm.rotation.z = THREE.MathUtils.lerp(rBase.rot.z - 0.16, rBase.rot.z, e);
      }
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.x = THREE.MathUtils.lerp(lBase.rot.x - 1.15, lBase.rot.x, e);
      }
      if (attacker.head && hBase) {
        attacker.head.rotation.x = THREE.MathUtils.lerp(hBase.rot.x - 0.14, hBase.rot.x, e);
      }
      if (attacker.staffRingA) attacker.staffRingA.rotation.y += dt * 4.0;
      if (attacker.staffRingB) attacker.staffRingB.rotation.x -= dt * 5.0;
      origEmissives.forEach((baseVal, mat) => {
        mat.emissiveIntensity = THREE.MathUtils.lerp(baseVal + 3.0, baseVal, e);
      });
    });
  }

  private async kingFinisher(
    attacker: PieceRig,
    victim: PieceRig,
    targetPos: THREE.Vector3,
    yaw: number,
    onShatter: () => void
  ): Promise<void> {
    this.audio.playAttackWindup('k');
    const royalHex = attacker.color === 'w' ? 0xffd269 : 0xff5a29;
    const bBase = attacker.restPoses.get(attacker.body);
    const rBase = attacker.rightArm ? attacker.restPoses.get(attacker.rightArm) : undefined;
    const lBase = attacker.leftArm ? attacker.restPoses.get(attacker.leftArm) : undefined;
    const bodyBaseY = bBase ? bBase.pos.y : 0;
    const bodyBaseRotY = bBase ? bBase.rot.y : 0;
    const swordMid = attacker.root.position.clone().lerp(targetPos, 0.58).setY(0.95);

    // 1. King grips greatsword firmly, bends/leans to the side in heavy royal preparation
    await this.runTimed(0.42, (t) => {
      const e = easeInOutQuad(t);
      if (attacker.rightArm && rBase) {
        attacker.rightArm.rotation.x = rBase.rot.x - 1.35 * e;
        attacker.rightArm.rotation.z = rBase.rot.z - 0.48 * e;
      }
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.x = lBase.rot.x - 0.95 * e;
        attacker.leftArm.rotation.z = lBase.rot.z + 0.36 * e;
      }
      attacker.body.rotation.y = bodyBaseRotY - 0.36 * e;
      attacker.body.rotation.z = -0.22 * e;
      attacker.body.rotation.x = -0.10 * e;
      if (Math.random() < 0.45 && attacker.effectOrigin) {
        const p = new THREE.Vector3();
        attacker.effectOrigin.getWorldPosition(p);
        this.vfx.spawnSparks(p, royalHex, 3, 1.8);
      }
    });

    // 2. Explosive 180-degree crushing spin/slash attack with full armored authority
    let trailSpawned = false;
    let usedSampledCleave = false;
    let shattered = false;
    await this.runTimed(0.34, (t) => {
      const swing = t * t * (3 - 2 * t);
      attacker.body.rotation.y = THREE.MathUtils.lerp(bodyBaseRotY - 0.36, bodyBaseRotY + Math.PI, swing);
      attacker.body.rotation.z = THREE.MathUtils.lerp(-0.22, 0.16, swing);
      attacker.body.rotation.x = THREE.MathUtils.lerp(-0.10, 0.24, swing);
      attacker.body.position.y = bodyBaseY + Math.sin(t * Math.PI) * 0.14;

      if (attacker.rightArm && rBase) {
        attacker.rightArm.rotation.x = THREE.MathUtils.lerp(rBase.rot.x - 1.35, rBase.rot.x - 0.55, swing);
        attacker.rightArm.rotation.z = THREE.MathUtils.lerp(rBase.rot.z - 0.48, rBase.rot.z + 0.88, swing);
      }
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.x = THREE.MathUtils.lerp(lBase.rot.x - 0.95, lBase.rot.x - 0.25, swing);
      }

      if (!trailSpawned && t >= 0.35) {
        trailSpawned = true;
        usedSampledCleave = this.audio.playCombatCue('king_cleave', { rate: this.cueRate(), channel: 'combat_strike' });
        this.vfx.spawnSwordTrail(swordMid, yaw, -0.28, royalHex, 0.34);
        this.vfx.spawnSwordTrail(swordMid.clone().setY(1.15), yaw + 0.4, 0.22, 0xffedb0, 0.28);
      }

      if (!shattered && t >= 0.72) {
        shattered = true;
        if (usedSampledCleave) {
          this.audio.playShatter();
        } else {
          this.audio.playAttackImpact('k');
        }
        this.vfx.spawnImpactFlash(targetPos.clone().setY(1.0), royalHex, 18, 0.46);
        this.vfx.spawnSlashArc(targetPos, yaw, royalHex, 0.25);
        this.vfx.spawnShockwave(targetPos, royalHex, 3.8, 0.65);
        this.vfx.spawnDustPuff(targetPos, 14, 1.8);
        this.vfx.spawnDebrisExplosion(targetPos, victim.color, 44, 1.45);
        this.vfx.addShake(0.42);
        onShatter();
      }
    });

    // 3. Heavy follow-through pause then authoritative turn back forward
    await this.runTimed(0.16, () => {});
    await this.runTimed(0.24, (t) => {
      const e = easeInOutQuad(t);
      attacker.body.rotation.y = THREE.MathUtils.lerp(bodyBaseRotY + Math.PI, bodyBaseRotY, e);
      attacker.body.rotation.z = THREE.MathUtils.lerp(0.16, bBase ? bBase.rot.z : 0, e);
      attacker.body.rotation.x = THREE.MathUtils.lerp(0.24, bBase ? bBase.rot.x : 0, e);
      if (attacker.rightArm && rBase) {
        attacker.rightArm.rotation.x = THREE.MathUtils.lerp(rBase.rot.x - 0.55, rBase.rot.x, e);
        attacker.rightArm.rotation.z = THREE.MathUtils.lerp(rBase.rot.z + 0.88, rBase.rot.z, e);
      }
      if (attacker.leftArm && lBase) {
        attacker.leftArm.rotation.x = THREE.MathUtils.lerp(lBase.rot.x - 0.25, lBase.rot.x, e);
        attacker.leftArm.rotation.z = THREE.MathUtils.lerp(lBase.rot.z + 0.36, lBase.rot.z, e);
      }
    });
  }

  /**
   * Dramatic Royal Checkmate Defeat:
   * 1. Defeated King staggers and loses grip; crown & sword power dims.
   * 2. Greatsword detaches & clatters onto the stone board with metallic/stone audio & dust.
   * 3. King loses balance and collapses gracefully opposite the fallen sword.
   */
  public async kingCheckmateDefeat(king: PieceRig, durationScale = 1.0): Promise<void> {
    this.audio.beginCombatDuck();
    try {
      king.animState = 'defeat';
      const kingPos = king.root.position.clone();
      const royalHex = king.color === 'w' ? 0x62d8ff : 0xffaa2b;
      const sc = Math.max(0.35, durationScale);

      const torsoTarget: THREE.Object3D = king.torso ?? king.body;
      const tBase = king.restPoses.get(torsoTarget) ?? {
        pos: torsoTarget.position.clone(),
        rot: torsoTarget.rotation.clone(),
        scale: torsoTarget.scale.clone(),
      };
      const rBase = king.rightArm ? king.restPoses.get(king.rightArm) : undefined;
      const hBase = king.head ? king.restPoses.get(king.head) : undefined;

      const emissiveOrig = new Map<THREE.MeshStandardMaterial, number>();
      const clonedKingMats = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      king.glowMeshes?.forEach((m) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && typeof mat.emissiveIntensity === 'number') {
          let cloned = clonedKingMats.get(mat);
          if (!cloned) {
            cloned = mat.clone();
            clonedKingMats.set(mat, cloned);
            emissiveOrig.set(cloned, cloned.emissiveIntensity);
          }
          m.material = cloned;
        }
      });

      // 1. Royal stagger — King recoils slightly, head bows, crown & blade glow flicker
      this.audio.playAttackWindup('k');
      await this.runTimed(
        0.72 * sc,
        (t) => {
          const e = easeInOutQuad(t);
          torsoTarget.rotation.x = tBase.rot.x - 0.08 * e;
          torsoTarget.rotation.z = tBase.rot.z + 0.06 * e;
          if (king.head && hBase) {
            king.head.rotation.x = hBase.rot.x + 0.24 * e;
          }
          if (king.rightArm && rBase) {
            king.rightArm.rotation.x = rBase.rot.x + 0.22 * e;
          }
          emissiveOrig.forEach((base, mat) => {
            mat.emissiveIntensity = base * (1 - 0.35 * e + Math.sin(t * 28) * 0.22);
          });
        },
        true
      );

      // 2. Greatsword slips free from King's hand and clatters onto the stone tile
      const sword = king.kingSword;
      if (sword) {
        king.root.attach(sword);
        const swStartPos = sword.position.clone();
        const swStartRot = sword.rotation.clone();
        const swEndPos = new THREE.Vector3(swStartPos.x + 0.52, 0.06, swStartPos.z + 0.54);
        const swEndRotX = swStartRot.x - Math.PI * 0.48;
        const swEndRotY = swStartRot.y + 0.48;
        const swEndRotZ = swStartRot.z + 0.18;
        let swordLanded = false;

        await this.runTimed(
          0.78 * sc,
          (t) => {
            const dropT = Math.min(1, t / 0.72);
            const grav = dropT * dropT;
            const bounce = t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) * 0.055 : 0;

            sword.position.x = THREE.MathUtils.lerp(swStartPos.x, swEndPos.x, dropT);
            sword.position.z = THREE.MathUtils.lerp(swStartPos.z, swEndPos.z, dropT);
            sword.position.y = THREE.MathUtils.lerp(swStartPos.y, swEndPos.y, grav) + bounce;

            sword.rotation.x = THREE.MathUtils.lerp(swStartRot.x, swEndRotX, grav);
            sword.rotation.y = THREE.MathUtils.lerp(swStartRot.y, swEndRotY, dropT);
            sword.rotation.z = THREE.MathUtils.lerp(swStartRot.z, swEndRotZ, dropT);

            if (!swordLanded && t >= 0.72 && !this.cinematicAborted) {
              swordLanded = true;
              this.audio.playSwordDrop();
              const dropWorld = new THREE.Vector3();
              sword.getWorldPosition(dropWorld);
              dropWorld.y = 0.08;
              this.vfx.spawnSparks(dropWorld, royalHex, 10, 2.4);
              this.vfx.spawnDustPuff(dropWorld, 6, 0.9);
            }
          },
          true
        );
      }

      if (!this.cinematicAborted) {
        await this.runTimed(0.24 * sc, () => {}, true);
      }

      // 3. Dramatic royal collapse opposite the fallen sword while pedestal stays grounded
      const startTiltX = torsoTarget.rotation.x;
      const startTiltZ = torsoTarget.rotation.z;
      const endTiltX = tBase.rot.x - 1.40;
      const endTiltZ = tBase.rot.z - 0.22;
      let collapsedImpact = false;

      await this.runTimed(
        1.25 * sc,
        (t) => {
          let fallP: number;
          if (t < 0.78) {
            const nt = t / 0.78;
            fallP = nt * nt * nt;
          } else {
            const bt = (t - 0.78) / 0.22;
            fallP = 1 - Math.sin(bt * Math.PI) * 0.045;
          }

          torsoTarget.rotation.x = THREE.MathUtils.lerp(startTiltX, endTiltX, fallP);
          torsoTarget.rotation.z = THREE.MathUtils.lerp(startTiltZ, endTiltZ, fallP);
          torsoTarget.position.y = tBase.pos.y - 0.04 * fallP;

          if (king.rightArm && rBase) {
            king.rightArm.rotation.x = THREE.MathUtils.lerp(rBase.rot.x + 0.22, rBase.rot.x - 0.35, fallP);
          }
          if (king.head && hBase) {
            king.head.rotation.x = THREE.MathUtils.lerp(hBase.rot.x + 0.24, hBase.rot.x - 0.12, fallP);
          }

          emissiveOrig.forEach((base, mat) => {
            mat.emissiveIntensity = Math.max(0.08, base * (0.65 * (1 - fallP) + 0.06));
          });

          if (!collapsedImpact && t >= 0.78 && !this.cinematicAborted) {
            collapsedImpact = true;
            this.audio.playKingCollapse();
            this.vfx.spawnShockwave(kingPos, royalHex, 2.6, 0.58);
            this.vfx.spawnDustPuff(kingPos.clone().add(new THREE.Vector3(0, 0.1, -0.45)), 16, 1.9);
            this.vfx.spawnSparks(kingPos.clone().setY(0.35), royalHex, 14, 2.6);
            this.vfx.addShake(0.28);
          }
        },
        true
      );
    } finally {
      this.audio.endCombatDuck();
    }
  }
}
