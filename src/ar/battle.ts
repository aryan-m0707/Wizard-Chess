import * as T from 'three';
import type { Move } from 'chess.js';
import { TableQuality, type Preset } from './quality';
import { PieceAnimator } from '../game/animations';
import type { WizardAudio } from '../game/audio';
import type { WizardVFX } from '../game/vfx';
import { squareToWorld, type PieceRig } from '../game/types';

export interface Effects {
  audio: WizardAudio;
  vfx: WizardVFX;
  tier: string;
  preset?: Preset;
  manhwa?: boolean;
}

// Borrow the pooled effects while the arena loop is paused. Both the rigs
// and the choreography use board units. Only their visible output is scaled.
export class Battle {
  readonly audio: WizardAudio;
  private readonly animator: PieceAnimator;
  private readonly vfx: WizardVFX;
  private readonly parent: T.Object3D | null;
  private readonly previous: [string, number, boolean];
  private readonly lights: {light: T.PointLight; distance: number}[] = [];
  private waiting?: { tick: (time: number) => void; abort: () => void };
  private closed = false;
  private last = 0;
  private tail = 0;
  get active() { return this.tail > 0 || !!this.waiting; }
  private readonly manhwa: boolean;
  readonly quality: TableQuality;
  private readonly source = new T.Vector3();
  private readonly point = new T.Vector3();
  private readonly inverse = new T.Matrix4();

  constructor(private readonly root: T.Group, effects: Effects, readonly reduced: boolean) {
    this.manhwa = !!effects.manhwa;
    this.vfx = effects.vfx;
    this.audio = effects.audio;
    this.parent = this.vfx.group.parent;
    this.previous = [['low','medium','high'][this.vfx.combat.detail], this.vfx.particleScale, this.vfx.combat.reduced];
    this.vfx.clearCombat();
    this.quality = new TableQuality(effects.preset ?? 'auto', effects.tier);
    this.vfx.configureCombat(this.quality.tier, .85, reduced);
    this.vfx.group.traverse(o => {
      if (o instanceof T.PointLight) this.lights.push({light:o,distance:o.distance});
    });
    // The debris buckets and spark mesh still enter Three's render list
    // with count=0. Park the pool between attacks, retaining the flash
    // light in the same coordinate space so shader variants stay stable.
    this.vfx.group.removeFromParent();
    for (const {light} of this.lights) root.add(light);
    // Window RAF may stop in immersive mode. Resolve each animator step
    // from a tracked XR frame, including when a phone resumes after a pause.
    this.animator = new PieceAnimator(this.vfx, this.audio, () => new Promise((tick, reject) => {
      if (this.closed) return reject(Error('Session ended'));
      this.waiting = {tick, abort: () => reject(Error('Session ended'))};
    }));
    this.animator.speedMultiplier = reduced || this.manhwa ? 2.5 : 1.2;
    this.animator.attackEvents.subscribe(event => {
      if (event.phase === 'release') this.source.copy(squareToWorld(event.victim)).setY(.6);
    });
  }

  // These buckets are detached until the first move. Queue their shader
  // variants with the board without traversing the entire effect pool.
  prepareBatches(renderer: T.WebGLRenderer, camera: T.Camera, scene: T.Scene) {
    for (const mesh of this.vfx.group.children) {
      if (mesh instanceof T.InstancedMesh) renderer.compile(mesh, camera, scene);
    }
  }

  frame(time: number, viewer: Float32Array, busy: boolean) {
    if (this.last && this.quality.sample(time-this.last,busy)) {
      this.vfx.configureCombat(this.quality.tier,.85,this.reduced);
    }
    const dt = T.MathUtils.clamp((time-this.last)/1000, 0, .06);
    this.last = time;
    // Drain lingering particles before parking the effect pool. Idle frames
    // need neither the viewer inverse nor spatial audio parameter writes.
    if (busy || this.waiting) {
      if (!this.vfx.group.parent) this.root.add(this.vfx.group);
      this.tail = 1;
    } else if (this.tail <= 0) return;
    else this.tail = Math.max(0, this.tail-dt);
    this.root.updateWorldMatrix(true,false);
    this.inverse.fromArray(viewer);
    this.vfx.combat.eye.setFromMatrixPosition(this.inverse);
    this.root.worldToLocal(this.vfx.combat.eye);
    this.point.copy(this.source).applyMatrix4(this.root.matrixWorld).applyMatrix4(this.inverse.invert());
    this.audio.positionTabletop(this.point.x, this.point.y, this.point.z);
    this.vfx.update(dt);
    if (!this.tail && this.vfx.hasLiveEffects()) this.tail = .2;
    if (!this.tail) this.vfx.group.removeFromParent();
    for (const {light,distance} of this.lights) {
      light.distance = distance*this.root.scale.x;
      light.intensity *= this.root.scale.x ** light.decay;
    }
    const wait = this.waiting;
    this.waiting = undefined;
    wait?.tick(time);
  }

  async play(move: Move, attacker: PieceRig, victim: PieceRig | undefined, remove: () => void) {
    const start = squareToWorld(move.from), end = squareToWorld(move.to);
    this.source.copy(start).setY(.6);
    if (victim && this.manhwa) {
      if (!this.reduced) await this.animator.walkTo(attacker,start,end);
      remove();
      this.audio.playUiConfirm();
    } else if (victim) {
      await this.animator.executeCapture(attacker, victim, move.from, move.to, remove, () => {}, 4.2);
    } else if (!this.reduced) {
      await this.animator.walkTo(attacker, start, end);
    } else this.audio.playStep();
  }

  async defeat(king: PieceRig) {
    this.source.copy(king.root.position);
    await this.animator.kingCheckmateDefeat(king, this.reduced ? .4 : .85);
    if (!this.closed) this.audio.playGameOver(king.color === 'b');
  }

  reset() {
    this.tail = 0;
    this.vfx.group.removeFromParent();
    this.vfx.clearCombat();
    this.audio.stopCombatCues();
  }

  suspend() {
    this.last = 0;
    this.audio.stopCombatCues();
  }

  dispose() {
    this.closed = true;
    this.animator.skipCapture();
    this.animator.abortCinematic();
    this.waiting?.abort();
    this.audio.stopCombatCues();
    this.audio.positionTabletop();
    this.vfx.clearCombat();
    this.vfx.configureCombat(...this.previous);
    for (const {light,distance} of this.lights) {
      light.distance = distance;
      this.vfx.group.add(light);
    }
    this.vfx.group.removeFromParent();
    this.parent?.add(this.vfx.group);
  }
}
