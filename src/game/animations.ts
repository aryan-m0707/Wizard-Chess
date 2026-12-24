import { Capture } from './combat';
import { AttackEvents } from './attackTiming';
import * as THREE from 'three';
import { WizardAudio } from './audio';
import { resetRestPoses } from './pieces';
import { PieceRig } from './types';
import { WizardVFX } from './vfx';
import type { InkMotion } from './inkMotion';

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

export class PieceAnimator {
  readonly attackEvents = new AttackEvents();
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
    private readonly audio: WizardAudio,
    private readonly nextFrame: () => Promise<number> = sleepFrame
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
      const now = await this.nextFrame();
      if (cancellable && this.cinematicAborted) break;
      if (this.capturing && this.captureSkipped) break;
      const dt = Math.max(0, Math.min(this.capturing ? 0.075 : 0.05, (now - last) / 1000));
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

  public async dash(rig: PieceRig, end: THREE.Vector3, marks: InkMotion, reduced: boolean) {
    const start = rig.root.position.clone();
    const duration = reduced ? .18 : .29 + Math.min(.17,start.distanceTo(end)*.023);
    const home = rig.root.rotation.y;
    const yaw = Math.atan2(end.x-start.x,end.z-start.z);
    const forward = rig.type === 'n' ? yaw : lerpAngle(home,yaw,.38);
    rig.animState = 'moving';
    let landed = false;
    try {
      await this.runTimed(duration,t => {
        const f = THREE.MathUtils.smoothstep(t,0,.84);
        const lift = reduced ? 0 : 4*f*(1-f);
        marks.progress = f;
        rig.root.position.lerpVectors(start,end,f);
        rig.root.position.y += lift*(rig.type === 'n' ? .92 : .085);
        rig.root.rotation.y = lerpAngle(home,forward,lift);
        const chest = rig.torso ?? rig.body;
        chest.rotation.x = (rig.restPoses.get(chest)?.rot.x ?? 0)+.17*lift;
        if (rig.frontLeftLeg) rig.frontLeftLeg.rotation.x = (rig.restPoses.get(rig.frontLeftLeg)?.rot.x ?? 0)-.75*lift;
        if (rig.frontRightLeg) rig.frontRightLeg.rotation.x = (rig.restPoses.get(rig.frontRightLeg)?.rot.x ?? 0)-.49*lift;
        if (f === 1 && !landed) {
          landed = true;
          marks.land();
          this.audio.playStep(rig.type === 'k' || rig.type === 'r');
        }
      });
    } finally {
      resetRestPoses(rig);
      rig.root.rotation.y = home;
      rig.root.position.copy(end);
    }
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

  private captureSkipped = false;
  public capturing = false;

  public skipCapture(): void {
    if (this.capturing) this.captureSkipped = true;
  }

  public async executeCapture(
    attacker: PieceRig, victim: PieceRig, fromSq: string, toSq: string,
    remove: () => void, camera: (weight: number, seconds: number) => void, height: number,
    intro?: { readonly introducing: boolean; readonly reduced: boolean }
  ): Promise<void> {
    const capture = new Capture(attacker, victim, fromSq, toSq, this.vfx, this.audio, this.cueRate(),
      this.speedMultiplier, remove, this.attackEvents, height, intro);
    this.capturing = true;
    this.captureSkipped = false;
    this.audio.beginCombatDuck();
    let complete = false;
    try {
      while (intro?.introducing && !this.captureSkipped) await this.nextFrame();
      if (this.captureSkipped) return;
      await this.runTimed(capture.duration, (fraction, dt) => {
        if (this.captureSkipped || !dt) return;
        const t = fraction*capture.duration;
        const weight = THREE.MathUtils.smoothstep(t, 0, 0.44)
          * THREE.MathUtils.smoothstep(capture.duration-t, 0, 0.46);
        camera(weight,t);
        capture.frame(t);
      });
      complete = !this.captureSkipped;
    } finally {
      this.capturing = false;
      this.audio.endCombatDuck();
      capture.finish(!complete);
    }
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

      // Overlay the crown without touching the shared GLB materials.
      const crown = new THREE.Vector3();
      const light = new THREE.Color(royalHex);
      const strokes = this.vfx.combat;
      if (!this.cinematicAborted) this.audio.playAttackWindup('k');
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
          if (king.crownOrb && !this.cinematicAborted) {
            king.crownOrb.getWorldPosition(crown);
            const pulse = Math.sin(t*Math.PI) * (1-t*0.65);
            strokes.begin();
            strokes.seal(crown, 0.21 + 0.23*e, e*1.4, 8, light, pulse);
            strokes.flare(crown, 0.29*pulse, light, pulse*1.55);
            strokes.flush();
          }
        },
        true
      );

      strokes.reset();

      // 2. Greatsword slips free from King's hand and clatters onto the stone tile
      const sword = king.kingSword;
      if (sword) {
        king.root.attach(sword);
        const swStartPos = sword.position.clone();
        const swStartRot = sword.rotation.clone();
        // Keep the hilt on the near edge of the base and fall across the tile.
        const swEndPos = new THREE.Vector3(0.39, 0.085, 0.45);
        const swEndRotX = -Math.PI * 0.5;
        const swEndRotY = 0;
        const swEndRotZ = -Math.PI * 0.5;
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

            sword.rotation.x = THREE.MathUtils.lerp(swStartRot.x, swEndRotX, dropT);
            sword.rotation.y = THREE.MathUtils.lerp(swStartRot.y, swEndRotY, dropT);
            sword.rotation.z = THREE.MathUtils.lerp(swStartRot.z, swEndRotZ, dropT - bounce*0.8);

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
      const endTiltX = tBase.rot.x - 1.48;
      const endTiltZ = tBase.rot.z - 0.12;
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

          if (!collapsedImpact && t >= 0.78 && !this.cinematicAborted) {
            collapsedImpact = true;
            this.audio.playKingCollapse();
            this.vfx.spawnShockwave(kingPos, royalHex, 2.6, 0.58);
            const landing = king.root.localToWorld(new THREE.Vector3(0, 0.07, -0.58));
            this.vfx.spawnDustPuff(landing, 7, 1.25);
            this.vfx.spawnSparks(kingPos.clone().setY(0.35), royalHex, 14, 2.6);
            this.vfx.addShake(0.12);
          }
        },
        true
      );
    } finally {
      this.vfx.combat.reset();
      this.audio.endCombatDuck();
    }
  }
}
