import { PieceType } from './types';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  ambientVolume: number;
}

export type CombatCueKey =
  | 'pawn_draw'
  | 'pawn_slash'
  | 'knight_leap'
  | 'rook_slam'
  | 'bishop_charge'
  | 'bishop_strike'
  | 'queen_cast'
  | 'queen_beam'
  | 'queen_full'
  | 'king_cleave'
  | 'match_victory'
  | 'match_defeat'
  | 'match_draw'
  | 'manhwa_panel_cutin'
  | 'manhwa_hitstop_flash'
  | 'manhwa_check_banner'
  | 'manhwa_king_windup'
  | 'manhwa_king_clash'
  | 'manhwa_queen_sweep'
  | 'manhwa_bishop_charge'
  | 'manhwa_knight_krak'
  | 'manhwa_rook_rush'
  | 'manhwa_queen_invoke';

const COMBAT_CUE_BASES: Record<CombatCueKey, string> = {
  pawn_draw: '/assets/audio/pawn_draw',
  pawn_slash: '/assets/audio/pawn_slash',
  knight_leap: '/assets/audio/knight_leap',
  rook_slam: '/assets/audio/rook_slam',
  bishop_charge: '/assets/audio/queen_cast',
  bishop_strike: '/assets/audio/queen_beam',
  queen_cast: '/assets/audio/bishop_charge',
  queen_beam: '/assets/audio/bishop_strike',
  queen_full: '/assets/audio/queen_full',
  king_cleave: '/assets/audio/king_cleave',
  match_victory: '/assets/audio/match_victory',
  match_defeat: '/assets/audio/match_defeat',
  match_draw: '/assets/audio/match_draw',
  manhwa_panel_cutin: '/assets/audio/manhwa_panel_cutin',
  manhwa_hitstop_flash: '/assets/audio/manhwa_hitstop_flash',
  manhwa_check_banner: '/assets/audio/manhwa_check_banner',
  manhwa_king_windup: '/assets/audio/manhwa_king_windup',
  manhwa_king_clash: '/assets/audio/manhwa_king_clash',
  manhwa_queen_sweep: '/assets/audio/manhwa_queen_sweep',
  manhwa_bishop_charge: '/assets/audio/manhwa_bishop_charge',
  manhwa_knight_krak: '/assets/audio/manhwa_knight_krak',
  manhwa_rook_rush: '/assets/audio/manhwa_rook_rush',
  manhwa_queen_invoke: '/assets/audio/manhwa_queen_invoke',
};

type AudioExt = '.ogg' | '.m4a';

export class WizardAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private loopsStarted = false;
  private combatBuffers = new Map<CombatCueKey, AudioBuffer>();
  private combatBuffersLoading = false;
  private activeCombatCues = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; startedAt: number }>();
  private combatDuckDepth = 0;
  private preferredExtPromise: Promise<AudioExt> | null = null;
  private probedPawnDrawBuffer: AudioBuffer | null = null;

  public enabled = true;
  public masterVolume = 0.85;
  public musicVolume = 0.4;
  public sfxVolume = 0.9;
  public ambientVolume = 0.45;

  public applySettings(settings: Partial<AudioSettings>): void {
    if (typeof settings.muted === 'boolean') this.enabled = !settings.muted;
    if (typeof settings.masterVolume === 'number') this.masterVolume = Math.max(0, Math.min(1, settings.masterVolume));
    if (typeof settings.musicVolume === 'number') this.musicVolume = Math.max(0, Math.min(1, settings.musicVolume));
    if (typeof settings.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(1, settings.sfxVolume));
    if (typeof settings.ambientVolume === 'number') this.ambientVolume = Math.max(0, Math.min(1, settings.ambientVolume));
    this.syncGains();
  }

  public getSettings(): AudioSettings {
    return {
      muted: !this.enabled,
      masterVolume: this.masterVolume,
      musicVolume: this.musicVolume,
      sfxVolume: this.sfxVolume,
      ambientVolume: this.ambientVolume,
    };
  }

  public unlock(): void {
    const ctx = this.ensureCtx(true);
    if (!ctx) return;
    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      void ctx.resume().catch(() => {});
      // Trigger a 1-sample silent buffer inside the user gesture for iOS Safari WebKit.
      try {
        const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore if destination is not yet ready
      }
    }
  }

  public resumeIfNeeded(): void {
    if (!this.ctx) return;
    const state = this.ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private async tryDecodeUrl(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      return await ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  /**
   * Detect actual Web Audio decodeAudioData() support rather than HTMLAudioElement.canPlayType().
   * Per WebKit documentation, canPlayType() queries the media element parser and can disagree
   * with decodeAudioData(), especially on iOS/macOS Safari for Ogg Vorbis / Opus.
   * Probes the smallest existing clip (pawn_draw.ogg, 12.6 KB) and caches it if decoded so
   * supported browsers incur zero duplicate downloads and Safari fetches only .m4a (AAC).
   */
  private detectPreferredExt(ctx: AudioContext): Promise<AudioExt> {
    if (this.preferredExtPromise) return this.preferredExtPromise;
    this.preferredExtPromise = (async () => {
      const oggBuf = await this.tryDecodeUrl(ctx, `${COMBAT_CUE_BASES.pawn_draw}.ogg`);
      if (oggBuf) {
        this.probedPawnDrawBuffer = oggBuf;
        return '.ogg';
      }
      return '.m4a';
    })();
    return this.preferredExtPromise;
  }

  private async loadAudioBuffer(ctx: AudioContext, baseUrl: string): Promise<AudioBuffer | null> {
    const primaryExt = await this.detectPreferredExt(ctx);
    const primary = await this.tryDecodeUrl(ctx, `${baseUrl}${primaryExt}`);
    if (primary) return primary;
    const fallbackExt: AudioExt = primaryExt === '.ogg' ? '.m4a' : '.ogg';
    return await this.tryDecodeUrl(ctx, `${baseUrl}${fallbackExt}`);
  }

  private microphoneActive = false;

  public setMicrophoneActive(active: boolean): void {
    if (this.microphoneActive === active) return;
    this.microphoneActive = active;
    this.syncGains();
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const master = this.enabled ? this.masterVolume : 0;
    if (this.microphoneActive) this.masterGain.gain.setValueAtTime(0, now);
    else this.masterGain.gain.setTargetAtTime(master, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.22, now, 0.08);
    this.ambientGain.gain.setTargetAtTime(this.ambientVolume * 0.18, now, 0.08);
  }

  private ensureCtx(allowWhenMuted = false): AudioContext | null {
    if (!this.enabled && !allowWhenMuted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.musicDuckGain = this.ctx.createGain();
        this.musicDuckGain.gain.value = 1.0;
        this.ambientGain = this.ctx.createGain();

        this.sfxGain.connect(this.masterGain);
        this.musicGain.connect(this.musicDuckGain);
        this.musicDuckGain.connect(this.masterGain);
        this.ambientGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.syncGains();
      }
    }
    if (this.ctx && ((this.ctx.state as string) === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      void this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.loopsStarted) {
      this.startAtmosphericLoops(this.ctx);
    }
    if (this.ctx && !this.combatBuffersLoading) {
      void this.preloadCombatBuffers(this.ctx);
    }
    return this.ctx;
  }

  private startAtmosphericLoops(ctx: AudioContext): void {
    if (!this.musicGain || !this.ambientGain) return;
    this.loopsStarted = true;

    // Restrained dark-fantasy gothic harmonic pad (D minor 9th drone)
    const freqs = [73.42, 110.0, 146.83, 174.61];
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 340;
    padFilter.connect(this.musicGain);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      g.gain.value = 0.22 / (idx + 1);
      osc.connect(g).connect(padFilter);
      osc.start();
    });

    // Subtle cathedral chamber air / hearth rumble loop
    const noiseLen = Math.floor(ctx.sampleRate * 2.5);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      ch[i] = last * 1.8;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const ambFilter = ctx.createBiquadFilter();
    ambFilter.type = 'bandpass';
    ambFilter.frequency.value = 180;
    ambFilter.Q.value = 0.7;

    noiseSrc.connect(ambFilter).connect(this.ambientGain);
    noiseSrc.start();

    // Load & mix verified CC0 environmental cathedral audio loops asynchronously
    void this.startEnvironmentalBuffers(ctx);
  }

  private async startEnvironmentalBuffers(ctx: AudioContext): Promise<void> {
    if (!this.ambientGain || !this.musicGain) return;
    const tracks: Array<{ base: string; bus: 'ambient' | 'music'; gain: number }> = [
      { base: '/assets/audio/cathedral_ambience', bus: 'ambient', gain: 0.44 },
      { base: '/assets/audio/cathedral_wind', bus: 'ambient', gain: 0.28 },
      { base: '/assets/audio/hearth_crackle', bus: 'ambient', gain: 0.22 },
      { base: '/assets/audio/arcane_hum', bus: 'music', gain: 0.26 },
      { base: '/assets/audio/main_theme', bus: 'music', gain: 0.85 },
    ];

    // Resolve codec capability once before downloading the larger music/ambience loops.
    await this.detectPreferredExt(ctx);

    await Promise.all(
      tracks.map(async ({ base, bus, gain }) => {
        try {
          const buf = await this.loadAudioBuffer(ctx, base);
          if (!buf) return;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          const subGain = ctx.createGain();
          subGain.gain.value = gain;
          const targetBus = bus === 'music' ? this.musicGain! : this.ambientGain!;
          src.connect(subGain).connect(targetBus);
          src.start();
        } catch {
          // Procedural fallback bed remains active if decode fails
        }
      })
    );
  }

  private async preloadCombatBuffers(ctx: AudioContext): Promise<void> {
    this.combatBuffersLoading = true;
    await this.detectPreferredExt(ctx);
    const entries = Object.entries(COMBAT_CUE_BASES) as Array<[CombatCueKey, string]>;
    await Promise.all(
      entries.map(async ([key, base]) => {
        try {
          if (key === 'pawn_draw' && this.probedPawnDrawBuffer) {
            this.combatBuffers.set(key, this.probedPawnDrawBuffer);
            this.probedPawnDrawBuffer = null;
            return;
          }
          const buf = await this.loadAudioBuffer(ctx, base);
          if (buf) this.combatBuffers.set(key, buf);
        } catch {
          // Procedural fallback remains available
        }
      })
    );
  }

  public beginCombatDuck(): void {
    const ctx = this.ensureCtx(true);
    this.combatDuckDepth++;
    if (!ctx || !this.musicDuckGain) return;
    const now = ctx.currentTime;
    this.musicDuckGain.gain.cancelScheduledValues(now);
    this.musicDuckGain.gain.setTargetAtTime(0.28, now, 0.14);
  }

  public endCombatDuck(): void {
    this.combatDuckDepth = Math.max(0, this.combatDuckDepth - 1);
    if (this.combatDuckDepth > 0 || !this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    this.musicDuckGain.gain.cancelScheduledValues(now);
    this.musicDuckGain.gain.setTargetAtTime(1.0, now, 0.36);
  }

  public stopCombatCues(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const { gain, src } of this.activeCombatCues.values()) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, 0.015);
      src.stop(now + 0.045);
    }
    this.activeCombatCues.clear();
  }

  public playCombatCue(
    key: CombatCueKey,
    opts?: { gain?: number; rate?: number; channel?: string; cooldownMs?: number }
  ): boolean {
    const ctx = this.ensureCtx();
    if (!ctx) return false;
    const buf = this.combatBuffers.get(key);
    if (!buf) return false;

    const channel = opts?.channel ?? key;
    const nowMs = performance.now();
    const cooldown = opts?.cooldownMs ?? 60;
    const existing = this.activeCombatCues.get(channel);
    if (existing) {
      if (nowMs - existing.startedAt < cooldown) {
        return true; // Prevent duplicate trigger in the same animation frame/window
      }
      const now = ctx.currentTime;
      try {
        existing.gain.gain.cancelScheduledValues(now);
        existing.gain.gain.setTargetAtTime(0.0001, now, 0.015);
        existing.src.stop(now + 0.045);
      } catch {
        // Ignore already-stopped source
      }
      this.activeCombatCues.delete(channel);
    }

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = opts?.rate ?? 1.0;
    src.playbackRate.value = Math.max(0.75, Math.min(1.6, rate));

    const g = ctx.createGain();
    g.gain.setValueAtTime(opts?.gain ?? 0.85, now);

    src.connect(g).connect(this.sfxTarget);
    this.activeCombatCues.set(channel, { src, gain: g, startedAt: nowMs });
    src.onended = () => {
      const cur = this.activeCombatCues.get(channel);
      if (cur && cur.src === src) {
        this.activeCombatCues.delete(channel);
      }
    };
    src.start(now);
    return true;
  }

  private tabletopPan?: PannerNode;

  // XR supplies a source relative to the viewer, in metres. Keep the shared
  // listener at its neutral orientation so menu and music buses are untouched.
  positionTabletop(x?: number, y = 0, z = 0) {
    if (x === undefined) {
      this.tabletopPan?.disconnect();
      this.tabletopPan = undefined;
      return;
    }
    const ctx = this.ctx;
    if (!ctx?.createPanner || !this.enabled) return;
    if (!this.tabletopPan) {
      const node = ctx.createPanner();
      if (!node.positionX) return;
      node.panningModel = 'equalpower';
      node.refDistance = .75;
      node.rolloffFactor = .45;
      node.connect(this.sfxGain ?? ctx.destination);
      this.tabletopPan = node;
    }
    const pan = this.tabletopPan;
    pan.positionX.value = x;
    pan.positionY.value = y;
    pan.positionZ.value = z;
  }

  private get sfxTarget(): AudioNode {
    if (this.tabletopPan) return this.tabletopPan;
    return this.sfxGain ?? this.ctx!.destination;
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
    noise.connect(filter).connect(gain).connect(this.sfxTarget);
    noise.start(now);

    [1180, 1460].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.03);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.2);
      g.gain.setValueAtTime(0.045, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g).connect(this.sfxTarget);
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
      noise.connect(filter).connect(gain).connect(this.sfxTarget);
      noise.start(now + delay);

      const clang = ctx.createOscillator();
      const cg = ctx.createGain();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(idx === 0 ? 960 : 1240, now + delay + 0.04);
      clang.frequency.exponentialRampToValueAtTime(480, now + delay + 0.18);
      cg.gain.setValueAtTime(0.11, now + delay + 0.04);
      cg.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.2);
      clang.connect(cg).connect(this.sfxTarget);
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
      osc.connect(g).connect(this.sfxTarget);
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
    sub.connect(sg).connect(this.sfxTarget);
    sub.start(now);
    sub.stop(now + 0.56);

    const shimmer = ctx.createOscillator();
    const shg = ctx.createGain();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(1046.5, now);
    shimmer.frequency.exponentialRampToValueAtTime(523.25, now + 0.42);
    shg.gain.setValueAtTime(0.14, now);
    shg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    shimmer.connect(shg).connect(this.sfxTarget);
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
    osc.connect(gain).connect(this.sfxTarget);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playStep(heavy = false): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 95 : 130, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + (heavy ? 0.13 : 0.08));
    gain.gain.setValueAtTime(heavy ? 0.18 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.15 : 0.09));
    osc.connect(gain).connect(this.sfxTarget);
    osc.start(now);
    osc.stop(now + 0.16);

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.07);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = heavy ? 420 : 650;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.04, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    noise.connect(filter).connect(nGain).connect(this.sfxTarget);
    noise.start(now);
  }

  public playAttackWindup(type: PieceType): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'b' || type === 'q') {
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
      osc.connect(filter).connect(gain).connect(this.sfxTarget);
      osc.start(now);
      osc.stop(now + 0.42);
    } else {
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
      noise.connect(filter).connect(gain).connect(this.sfxTarget);
      noise.start(now);
    }
  }

  public playAttackImpact(type: PieceType): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    const startFreq = type === 'r' || type === 'k' ? 110 : 150;
    sub.frequency.setValueAtTime(startFreq, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.35);
    subGain.gain.setValueAtTime(0.35, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(subGain).connect(this.sfxTarget);
    sub.start(now);
    sub.stop(now + 0.4);

    if (type === 'b' || type === 'q') {
      const zap = ctx.createOscillator();
      const zapGain = ctx.createGain();
      zap.type = 'sawtooth';
      zap.frequency.setValueAtTime(980, now);
      zap.frequency.exponentialRampToValueAtTime(140, now + 0.24);
      zapGain.gain.setValueAtTime(0.16, now);
      zapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      zap.connect(zapGain).connect(this.sfxTarget);
      zap.start(now);
      zap.stop(now + 0.28);
    } else if (type === 'p' || type === 'k') {
      const clang = ctx.createOscillator();
      const clangGain = ctx.createGain();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(type === 'k' ? 620 : 880, now);
      clang.frequency.exponentialRampToValueAtTime(340, now + 0.22);
      clangGain.gain.setValueAtTime(0.14, now);
      clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      clang.connect(clangGain).connect(this.sfxTarget);
      clang.start(now);
      clang.stop(now + 0.25);
    }

    this.playShatter();
  }

  public playShatter(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const burst = ctx.createBufferSource();
    burst.buffer = this.createNoiseBuffer(ctx, 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.42);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    burst.connect(filter).connect(gain).connect(this.sfxTarget);
    burst.start(now);

    for (let i = 0; i < 6; i++) {
      const delay = 0.08 + i * 0.065 + Math.random() * 0.04;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320 + Math.random() * 480, now + delay);
      osc.frequency.exponentialRampToValueAtTime(110, now + delay + 0.05);
      g.gain.setValueAtTime(0.07 * (1 - i * 0.12), now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.06);
      osc.connect(g).connect(this.sfxTarget);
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
      osc.connect(filter).connect(g).connect(this.sfxTarget);
      osc.start(now);
      osc.stop(now + 0.56);
    });
  }

  public playSwordDrop(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    [0, 0.11, 0.19].forEach((delay, idx) => {
      const freq = [580, 740, 920][idx];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.42, now + delay + 0.22);
      g.gain.setValueAtTime(0.16 * Math.pow(0.55, idx), now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.24);
      osc.connect(g).connect(this.sfxTarget);
      osc.start(now + delay);
      osc.stop(now + delay + 0.25);

      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 0.12);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800 + idx * 450;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.09 * Math.pow(0.6, idx), now + delay);
      ng.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);
      noise.connect(filter).connect(ng).connect(this.sfxTarget);
      noise.start(now + delay);
    });
  }

  public playKingCollapse(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.48);
    sg.gain.setValueAtTime(0.36, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    sub.connect(sg).connect(this.sfxTarget);
    sub.start(now);
    sub.stop(now + 0.54);

    const rumble = ctx.createBufferSource();
    rumble.buffer = this.createNoiseBuffer(ctx, 0.38);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.36);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.24, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    rumble.connect(filter).connect(rg).connect(this.sfxTarget);
    rumble.start(now);
  }

  public playGameOver(victory: boolean): void {
    const key = victory ? 'match_victory' : 'match_defeat';
    if (this.playCombatCue(key, { gain: 0.9, channel: 'match_end', cooldownMs: 500 })) return;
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
      osc.connect(g).connect(this.sfxTarget);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.62);
    });
  }

  public playDrawChime(): void {
    if (this.playCombatCue('match_draw', { gain: 0.9, channel: 'match_end', cooldownMs: 500 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [220.0, 329.63, 440.0].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.11);
      g.gain.setValueAtTime(0.08, now + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.11 + 0.85);
      osc.connect(g).connect(this.sfxTarget);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.88);
    });
  }

  private lastUiHoverMs = 0;

  public playUiHover(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastUiHoverMs < 95) return;
    this.lastUiHoverMs = nowMs;
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.035);
    g.gain.setValueAtTime(0.018, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.045);
    osc.connect(g).connect(this.sfxTarget);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playUiSelect(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(590, now + 0.055);
    g.gain.setValueAtTime(0.042, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
    osc.connect(g).connect(this.sfxTarget);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playUiConfirm(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392.0, 523.25].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.05);
      g.gain.setValueAtTime(0.055, now + idx * 0.05);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.05 + 0.16);
      osc.connect(g).connect(this.sfxTarget);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.18);
    });
  }

  public playMenuOpen(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.12);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
    osc.connect(g).connect(this.sfxTarget);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playMenuClose(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(200, now + 0.1);
    g.gain.setValueAtTime(0.036, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
    osc.connect(g).connect(this.sfxTarget);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playMatchStart(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [146.83, 220.0, 293.66, 440.0].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      g.gain.setValueAtTime(0.065 / (idx * 0.35 + 1), now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.06 + 0.55);
      osc.connect(g).connect(this.sfxTarget);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.58);
    });
  }

  /** Lightweight procedural Manhwa movement swish/knock scaled to piece weight. */
  public playManhwaMove(type: PieceType): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const heavy = type === 'r' || type === 'k';
    const dur = heavy ? 0.16 : 0.11;
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, dur);
    const filter = ctx.createBiquadFilter();
    filter.type = heavy ? 'lowpass' : 'bandpass';
    filter.Q.value = heavy ? 1.2 : 2.8;
    filter.frequency.setValueAtTime(heavy ? 480 : 1200, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 140 : 2800, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.14 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter).connect(g).connect(this.sfxTarget);
    noise.start(now);
  }

  /** Lightweight procedural Manhwa promotion awakening chord. */
  public playManhwaPromotion(piece: 'q' | 'r' | 'b' | 'n'): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chords: Record<'q' | 'r' | 'b' | 'n', number[]> = {
      q: [293.66, 440, 587.33, 880],
      r: [146.83, 220, 293.66, 440],
      b: [329.63, 493.88, 659.25, 987.77],
      n: [220, 329.63, 440, 659.25],
    };
    chords[piece].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.96, now + idx * 0.06);
      osc.frequency.exponentialRampToValueAtTime(f, now + idx * 0.06 + 0.35);
      g.gain.setValueAtTime(0.065 / (idx * 0.3 + 1), now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(g).connect(this.sfxTarget);
      osc.start(now + idx * 0.06);
      osc.stop(now + 0.88);
    });
  }

  /** Heavy sub-bass & comic-panel slam for Manhwa checkmate reveal. */
  public playManhwaCheckmate(): void {
    if (this.playCombatCue('manhwa_check_banner', { gain: 0.96, rate: 0.86, channel: 'manhwa_checkmate', cooldownMs: 400 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.6);
    sg.gain.setValueAtTime(0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    sub.connect(sg).connect(this.sfxTarget);
    sub.start(now);
    sub.stop(now + 0.68);
  }
}
