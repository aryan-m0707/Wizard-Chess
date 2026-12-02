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
  constructor(
    private readonly vfx: WizardVFX,
    private readonly audio: WizardAudio
  ) {}

  private async runTimed(duration: number, onUpdate: (t: number, dt: number) => void): Promise<void> {
    let elapsed = 0;
    let last = performance.now();
    while (elapsed < duration) {
      const now = await sleepFrame();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      onUpdate(Math.min(1, elapsed / duration), dt);
    }
    onUpdate(1, 0);
  }

  public async rotateTowards(rig: PieceRig, targetYaw: number, duration = 0.2): Promise<void> {
    const startYaw = rig.root.rotation.y;
    await this.runTimed(duration, (t) => {
      rig.root.rotation.y = lerpAngle(startYaw, targetYaw, easeInOutQuad(t));
    });
  }

  public async walkTo(rig: PieceRig, startPos: THREE.Vector3, endPos: THREE.Vector3): Promise<void> {
    const dist = startPos.distanceTo(endPos);
    if (dist < 0.01) return;

    rig.animState = 'moving';
    const targetYaw = Math.atan2(endPos.x - startPos.x, endPos.z - startPos.z);
    await this.rotateTowards(rig, targetYaw, 0.16);

    if (rig.type === 'n') {
      await this.gallopLeap(rig, startPos, endPos, 0.7);
      rig.animState = 'idle';
      return;
    }

    const heavy = rig.type === 'r' || rig.type === 'k';
    const speed = heavy ? 2.55 : 3.25;
    const duration = Math.max(0.38, Math.min(1.15, dist / speed));
    const stepFreq = heavy ? 8.5 : 12.0;
    let nextStepPhase = Math.PI * 0.5;

    await this.runTimed(duration, (t) => {
      const e = easeInOutQuad(t);
      rig.root.position.lerpVectors(startPos, endPos, e);

      const phase = t * duration * stepFreq;
      const swing = Math.sin(phase);
      const bob = Math.abs(Math.sin(phase)) * (heavy ? 0.06 : 0.085);
      rig.body.position.y = bob;
      rig.body.rotation.z = Math.cos(phase) * 0.035;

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

    resetRestPoses(rig);
    rig.animState = 'idle';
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

    await this.rotateTowards(attacker, attackYaw, 0.16);

    if (attacker.type === 'n') {
      await this.knightCaptureFinisher(attacker, victim, startPos, targetPos, accentHex, onShatterVictim);
    } else {
      // Bishop & Queen attack directly from their current square before advancing;
      // melee pieces (Pawn, Rook, King) march to close combat range first.
      if (!isCaster) {
        const standoffDist = Math.min(dist * 0.45, 0.98);
        const combatPos = targetPos.clone().addScaledVector(dirNorm, -standoffDist);
        if (combatPos.distanceTo(startPos) > 0.22) {
          await this.walkTo(attacker, startPos, combatPos);
          attacker.animState = 'attacking';
          await this.rotateTowards(attacker, attackYaw, 0.08);
        }
      }

      switch (attacker.type) {
        case 'p':
          await this.pawnFinisher(attacker, victim, targetPos, onShatterVictim);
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

      // Advance smoothly onto the destroyed enemy's square
      await this.walkTo(attacker, attacker.root.position.clone(), targetPos);

      // Dual-wielding Pawn cleanly sheathes both blades back into crossed scabbards after combat
      if (attacker.type === 'p') {
        await this.sheathePawnSwords(attacker);
      }
    }

    victim.animState = 'defeat';
    const homeYaw = attacker.color === 'w' ? Math.PI : 0;
    await this.rotateTowards(attacker, homeYaw, 0.22);
    resetRestPoses(attacker);
    attacker.animState = 'idle';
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

    this.audio.playSwordDraw();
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
    this.audio.playSwordDraw();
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
    this.audio.playDualSlash();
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
        const hitCenter = targetPos.clone().setY(0.68);
        this.vfx.spawnSwordTrail(hitCenter, attacker.root.rotation.y, 0.55, fireHex, 0.28);
        this.vfx.spawnSwordTrail(hitCenter, attacker.root.rotation.y, -0.55, fireHex, 0.28);
        this.vfx.spawnSparks(hitCenter, 0xffe49e, 14, 4.2);
      }
    });

    // 4. Synchronized impact & enemy stone shatter
    this.audio.playAttackImpact('p');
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

      if (t >= 0.74 && !shattered) {
        shattered = true;
        this.audio.playAttackImpact('n');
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
    this.audio.playAttackWindup('r');
    const earthHex = attacker.color === 'w' ? 0xffbb44 : 0xff3b1f;

    // 1. Tower lifts slightly, turret knight raises greatsword + shield skyward
    await this.runTimed(0.38, (t) => {
      const e = easeOutBack(t);
      attacker.body.position.y = 0.24 * e;
      if (attacker.rightArm) attacker.rightArm.rotation.x = -2.35 * e;
      if (attacker.leftArm) attacker.leftArm.rotation.x = -0.9 * e;
    });

    // 2. Seismic fortress slam
    await this.runTimed(0.14, (t) => {
      attacker.body.position.y = THREE.MathUtils.lerp(0.24, -0.04, t);
      if (attacker.rightArm) attacker.rightArm.rotation.x = THREE.MathUtils.lerp(-2.35, 0.7, t);
      if (attacker.leftArm) attacker.leftArm.rotation.x = THREE.MathUtils.lerp(-0.9, 0.3, t);
    });

    this.audio.playAttackImpact('r');
    this.vfx.spawnImpactFlash(targetPos.clone().setY(0.8), earthHex, 15, 0.4);
    this.vfx.spawnMagicCircle(targetPos, earthHex, 0.85, 0.65);
    this.vfx.spawnShockwave(targetPos, earthHex, 3.5, 0.64);
    this.vfx.spawnShockwave(targetPos, accentHex, 2.4, 0.48);
    this.vfx.spawnDebrisExplosion(targetPos, victim.color, 40, 1.38);
    this.vfx.addShake(0.38);
    onShatter();
    await this.runTimed(0.28, () => {});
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
    this.audio.playAttackWindup('b');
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
    this.audio.playAttackImpact('b');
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
    this.audio.playCelestialCast();
    const celestialHex = 0x2cb8ff;
    const celestialBright = 0x7ae2ff;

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
    this.vfx.spawnCelestialVortex(targetPos, celestialHex, 1.45, 1.28);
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
    this.audio.playCelestialBeam();
    this.vfx.spawnCelestialColumn(targetPos, celestialHex, 4.5, 0.58, 0.74);
    this.vfx.spawnImpactFlash(targetPos.clone().setY(1.2), celestialBright, 13, 0.52);
    this.vfx.addShake(0.18);

    // Surround enemy with glowing blue arcane cracks before disintegration
    const victimMats: THREE.MeshStandardMaterial[] = [];
    const victimSavedEmissive: Array<{ col: number; intensity: number }> = [];
    victim.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m.userData.isHitbox) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && mat.isMeshStandardMaterial && !victimMats.includes(mat)) {
        victimMats.push(mat);
        victimSavedEmissive.push({ col: mat.emissive.getHex(), intensity: mat.emissiveIntensity });
      }
    });

    this.vfx.spawnGlowingCracks(targetPos, celestialBright, 12);

    await this.runTimed(0.36, (t, dt) => {
      if (attacker.staffRingA) attacker.staffRingA.rotation.y += dt * 8.0;
      if (attacker.staffRingB) attacker.staffRingB.rotation.x -= dt * 9.5;
      victim.body.position.x = (Math.random() - 0.5) * 0.14;
      victim.body.position.z = (Math.random() - 0.5) * 0.14;
      victim.body.position.y = 0.16 + Math.sin(t * Math.PI * 6) * 0.04;
      victimMats.forEach((mat) => {
        mat.emissive.setHex(celestialHex);
        mat.emissiveIntensity = 1.6 * t;
      });
    });

    // Restore victim's shared material emissives immediately before shatter
    victimMats.forEach((mat, i) => {
      mat.emissive.setHex(victimSavedEmissive[i].col);
      mat.emissiveIntensity = victimSavedEmissive[i].intensity;
    });

    // 4. Celestial disintegration into stone fragments & lingering blue magical dust
    this.audio.playAttackImpact('q');
    this.vfx.spawnImpactFlash(targetPos.clone().setY(0.95), celestialBright, 15, 0.48);
    this.vfx.spawnShockwave(targetPos, celestialHex, 3.4, 0.65);
    this.vfx.spawnShockwave(targetPos, celestialBright, 2.3, 0.48);
    this.vfx.spawnDebrisExplosion(targetPos.clone().setY(0.65), victim.color, 40, 1.32);
    this.vfx.spawnCelestialMotes(targetPos, celestialBright, 24, 1.1, false);
    this.vfx.addShake(0.28);
    onShatter();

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
    const royalHex = attacker.color === 'w' ? 0xffd269 : 0xff3e29;

    this.vfx.spawnMagicCircle(targetPos, royalHex, 0.92, 0.9);

    // 1. Draw colossal greatsword skyward with sparks
    await this.runTimed(0.42, (t) => {
      const e = easeOutBack(t);
      if (attacker.rightArm) attacker.rightArm.rotation.x = -2.45 * e;
      if (attacker.leftArm) attacker.leftArm.rotation.x = -0.65 * e;
      attacker.body.rotation.x = -0.15 * e;
      if (Math.random() < 0.45 && attacker.effectOrigin) {
        const p = new THREE.Vector3();
        attacker.effectOrigin.getWorldPosition(p);
        this.vfx.spawnSparks(p, royalHex, 3, 1.8);
      }
    });

    // 2. Monarch's judgment greatsword execution
    await this.runTimed(0.15, (t) => {
      if (attacker.rightArm) {
        attacker.rightArm.rotation.x = THREE.MathUtils.lerp(-2.45, 0.9, t);
      }
      attacker.body.rotation.x = THREE.MathUtils.lerp(-0.15, 0.34, t);
    });

    this.audio.playAttackImpact('k');
    this.vfx.spawnImpactFlash(targetPos.clone().setY(1.0), royalHex, 16, 0.45);
    this.vfx.spawnLightPillar(targetPos, royalHex, 5.0, 0.65, 0.55);
    this.vfx.spawnSlashArc(targetPos, yaw, royalHex, 0.55);
    this.vfx.spawnShockwave(targetPos, royalHex, 3.5, 0.65);
    this.vfx.spawnDebrisExplosion(targetPos, victim.color, 42, 1.4);
    this.vfx.addShake(0.38);
    onShatter();
    await this.runTimed(0.3, () => {});
  }
}
