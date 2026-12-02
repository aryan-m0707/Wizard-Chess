import { PieceType } from './types';

export class WizardAudio {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public playSwordDraw(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Dual-blade metallic unsheathe shimmer
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 4.0;
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(4200, now + 0.18);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);

    [1180, 1460].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.03);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.2);
      g.gain.setValueAtTime(0.045, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + idx * 0.03);
      osc.stop(now + 0.26);
    });
  }

  public playDualSlash(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    [0, 0.075].forEach((delay, idx) => {
      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 0.16);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(idx === 0 ? 520 : 680, now + delay);
      filter.frequency.exponentialRampToValueAtTime(2600, now + delay + 0.12);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.13, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.16);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now + delay);

      const clang = ctx.createOscillator();
      const cg = ctx.createGain();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(idx === 0 ? 960 : 1240, now + delay + 0.04);
      clang.frequency.exponentialRampToValueAtTime(480, now + delay + 0.18);
      cg.gain.setValueAtTime(0.11, now + delay + 0.04);
      cg.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.2);
      clang.connect(cg).connect(ctx.destination);
      clang.start(now + delay + 0.04);
      clang.stop(now + delay + 0.21);
    });
  }

  public playCelestialCast(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [261.6, 392.0, 523.25, 783.99];
    chord.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.06, now + 0.65);
      g.gain.setValueAtTime(0.005, now);
      g.gain.linearRampToValueAtTime(0.055 / (idx + 1), now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.8);
    });
  }

  public playCelestialBeam(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(190, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.52);
    sg.gain.setValueAtTime(0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    sub.connect(sg).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.56);

    const shimmer = ctx.createOscillator();
    const shg = ctx.createGain();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(1046.5, now);
    shimmer.frequency.exponentialRampToValueAtTime(523.25, now + 0.42);
    shg.gain.setValueAtTime(0.14, now);
    shg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    shimmer.connect(shg).connect(ctx.destination);
    shimmer.start(now);
    shimmer.stop(now + 0.46);
  }

  public playSelect(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playStep(heavy = false): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Stone thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 95 : 130, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + (heavy ? 0.13 : 0.08));
    gain.gain.setValueAtTime(heavy ? 0.18 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.15 : 0.09));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    // Subtle stone scrape
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.07);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = heavy ? 420 : 650;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.04, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
  }

  public playAttackWindup(type: PieceType): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'b' || type === 'q') {
      // Arcane rising hum
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.35);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.42);
    } else {
      // Weapon / body whoosh
      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 0.25);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(300, now);
      filter.frequency.exponentialRampToValueAtTime(1100, now + 0.2);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now);
    }
  }

  public playAttackImpact(type: PieceType): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Base heavy slam
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    const startFreq = type === 'r' || type === 'k' ? 110 : 150;
    sub.frequency.setValueAtTime(startFreq, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.35);
    subGain.gain.setValueAtTime(0.35, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.4);

    if (type === 'b' || type === 'q') {
      // Arcane lightning zap
      const zap = ctx.createOscillator();
      const zapGain = ctx.createGain();
      zap.type = 'sawtooth';
      zap.frequency.setValueAtTime(980, now);
      zap.frequency.exponentialRampToValueAtTime(140, now + 0.24);
      zapGain.gain.setValueAtTime(0.16, now);
      zapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      zap.connect(zapGain).connect(ctx.destination);
      zap.start(now);
      zap.stop(now + 0.28);
    } else if (type === 'p' || type === 'k') {
      // Metallic blade ring
      const clang = ctx.createOscillator();
      const clangGain = ctx.createGain();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(type === 'k' ? 620 : 880, now);
      clang.frequency.exponentialRampToValueAtTime(340, now + 0.22);
      clangGain.gain.setValueAtTime(0.14, now);
      clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      clang.connect(clangGain).connect(ctx.destination);
      clang.start(now);
      clang.stop(now + 0.25);
    }

    this.playShatter();
  }

  public playShatter(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Main stone crack burst
    const burst = ctx.createBufferSource();
    burst.buffer = this.createNoiseBuffer(ctx, 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.42);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    burst.connect(filter).connect(gain).connect(ctx.destination);
    burst.start(now);

    // Secondary tumbling pebble clicks
    for (let i = 0; i < 6; i++) {
      const delay = 0.08 + i * 0.065 + Math.random() * 0.04;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320 + Math.random() * 480, now + delay);
      osc.frequency.exponentialRampToValueAtTime(110, now + delay + 0.05);
      g.gain.setValueAtTime(0.07 * (1 - i * 0.12), now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.06);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 0.07);
    }
  }

  public playCheck(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [220, 330, 440];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      g.gain.setValueAtTime(0.06 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(filter).connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.56);
    });
  }

  public playGameOver(victory: boolean): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = victory ? [261.6, 329.6, 392.0, 523.25] : [261.6, 233.1, 196.0, 155.6];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.14);
      g.gain.setValueAtTime(0.11, now + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.6);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.62);
    });
  }
}
