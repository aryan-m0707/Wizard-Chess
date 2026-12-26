import { Fragments } from './fragments.ts';
import { CommandSession, hints, positionKey, type Position } from './session.ts';
import type { Candidate } from './interpret.ts';
import { normalize } from './lexicon.ts';
import { browserSpeech, type Capture, type SpeechOutcome, type SpeechProvider } from './speech.ts';

interface GameInput {
  settings(): { voiceConfirm: boolean; voiceWake: boolean };
  performanceTier?(): 'low' | 'medium' | 'high';
  position(): Position;
  silence(active: boolean): void;
  onReleaseInput?(): void;
  play(move: Candidate): boolean | void;
}

const errors: Record<string, string> = {
  'not-allowed': 'Allow microphone access in site settings, then try again.',
  'service-not-allowed': 'Speech service unavailable. Check browser permissions or the local language pack.',
  'audio-capture': 'No microphone available. Check the input device.',
  'language-not-supported': 'Language unavailable. Try another English setting or install the browser language pack.',
  'phrases-not-supported': 'Speech hints unavailable. Retry without hints.',
  network: 'Browser speech unavailable. Choose offline voice to play here.',
  decoder: 'Offline recognition interrupted. Try again.',
  'no-speech': 'No speech detected. Try again.',
  multiple: 'Say one move at a time.',
};

function element<T extends HTMLElement = HTMLButtonElement>(name: string) {
  return document.getElementById('voice-' + name) as T;
}

export class VoicePanel {
  private panel = element<HTMLElement>('panel');
  private trigger = document.getElementById('btn-voice')!;
  private talk = element('talk');
  private hands = element('auto');
  private lang = element<HTMLSelectElement>('lang');
  private local = element<HTMLInputElement>('local');
  private install = element('install');
  private status = element<HTMLElement>('status');
  private actions = element<HTMLElement>('actions');
  private game: GameInput;
  private provider: SpeechProvider;
  private native: SpeechProvider;
  private offline?: SpeechProvider;
  private engine = element('engine');
  private loading = false;
  private modelLoad?: AbortController;
  private browser = element('browser');
  private progress = element<HTMLProgressElement>('progress');
  private useNative = false;
  private spaceDown = false;
  private cached = false;
  private readonly cacheKey = 'voice.india04.ready';
  private readonly capable = isSecureContext && !!navigator.mediaDevices?.getUserMedia &&
    !!window.AudioWorkletNode && !!window.WebAssembly;
  private readonly talkLabel = matchMedia('(pointer: coarse)').matches ? 'Hold to talk' : 'Hold Space';
  private unload = 0;
  private session = new CommandSession();
  private capture?: Capture;
  private released = false;
  private packNotice = '';
  private diagnostic?: HTMLElement;
  private fragments = new Fragments();
  private lastFinal?: { key: string; text: string; time: number };
  private hintKey = '';
  private phrases: string[] = [];
  private generation = 0;

  private trace(stage: string, data: unknown) {
    if (!import.meta.env.DEV || !location.search.includes('voiceDebug')) return;
    if (!this.diagnostic) {
      const box = document.createElement('pre');
      box.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:9999;background:#12131bf5;color:#ffe7b5;padding:10px;max-width:min(410px,90vw);max-height:32vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 monospace';
      this.diagnostic = document.body.appendChild(box);
    }
    const lines = this.diagnostic.textContent?.split('\n').slice(0, 7) ?? [];
    this.diagnostic.textContent = [stage + ' ' + JSON.stringify(data), ...lines].join('\n');
  }

  private execute(move: Candidate) {
    const start = performance.now();
    try {
      const ok = this.game.play(move);
      if (ok === false) throw Error('rejected');
      this.trace('Executed', { san: move.san, dispatchMs: performance.now() - start });
    } catch {
      this.trace('Execution failed', move.san);
      this.fail('Move could not be played. Check the position.');
    }
  }
  private sequence = 0;
  private automatic = false;
  private transientRetries = 0;
  private readonly maxTransientRetries = 3;
  private readonly transientBackoffMs = [350, 900, 1800];
  private capturedPointer: number | null = null;
  private retry = 0;
  private watchdog = 0;
  private expiry = 0;
  private pending?: { key: string; deadline: number; move?: Candidate };

  constructor(game: GameInput, provider = browserSpeech()) {
    this.game = game;
    this.native = this.provider = provider;
    try { this.cached = localStorage.getItem(this.cacheKey) === 'yes'; } catch { /* private storage */ }
    this.engine.onclick = () => void this.switchEngine(false);
    this.browser.onclick = () => void this.switchEngine(true);
    element('options').hidden = !provider.supported;
    element('local-label').hidden = !provider.local;
    element('close').onclick = () => this.close();
    element('size').onclick = () => this.compact(!this.panel.hasAttribute('data-compact'));
    this.lang.onchange = this.local.onchange = () => { this.reset(); void this.checkPack(); };
    this.install.onclick = async () => {
      if (!this.local.checked || !this.provider.install || this.install.hidden) return;
      const lang = this.lang.value;
      this.install.hidden = true;
      this.packNotice = 'Downloading the browser language pack…';
      this.render();
      let installed = false;
      try { installed = await this.provider.install(lang); } catch { /* cancelled or blocked */ }
      if (this.panel.hidden || !this.local.checked || lang !== this.lang.value) return;
      if (installed) return this.checkPack();
      this.packNotice = 'Download cancelled or unavailable. Retry or turn off Device only.';
      this.install.hidden = false;
      this.render();
    };
    this.hands.onclick = () => {
      if (this.automatic) { this.reset(); this.render(); return; }
      this.automatic = true;
      this.listen();
    };
    this.talk.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      try {
        this.talk.setPointerCapture(e.pointerId);
        this.capturedPointer = e.pointerId;
      } catch { /* ignore unsupported capture */ }
      this.listen();
    };
    this.talk.onpointerup = e => {
      if (!e.isPrimary) return;
      this.releaseTalkCapture();
      this.release();
    };
    this.talk.onpointercancel = () => {
      this.releaseTalkCapture();
      this.reset();
      this.render('Listening cancelled.');
    };
    this.talk.oncontextmenu = e => e.preventDefault();
    this.talk.onkeydown = e => {
      if (e.code !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) this.listen();
    };
    this.talk.onkeyup = e => {
      if (e.code === 'Enter') this.release();
    };
    window.addEventListener('keyup', e => {
      if (e.code !== 'Space' || !this.spaceDown) return;
      e.preventDefault();
      this.spaceDown = false;
      this.release();
    });
    window.addEventListener('blur', () => this.close());
    window.addEventListener('pagehide', () => this.close());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.close(); });
  }

  holdSpace() {
    if (this.panel.hidden) this.toggle();
    if (this.loading || this.talk.disabled || this.capture || this.automatic) return;
    this.spaceDown = true;
    this.listen();
  }

  private async switchEngine(native: boolean) {
    if (this.loading) return;
    this.reset();
    this.packNotice = '';
    this.install.hidden = true;
    this.useNative = native;
    if (native) {
      this.provider = this.native;
    } else {
      this.loading = true;
      this.modelLoad = new AbortController();
      this.progress.removeAttribute('value');
      this.render();
      try {
        this.offline ??= await (await import('./vosk')).loadVosk(percent => {
          this.progress.value = percent;
          this.status.textContent = percent === 100 ? 'Preparing voice recognition…' : 'Downloading Indian English · ' + percent + '%';
        }, this.modelLoad.signal);
        this.cached = true;
        try { localStorage.setItem(this.cacheKey, 'yes'); } catch { /* Model cache uses IndexedDB. */ }
        this.provider = this.offline;
        this.local.checked = false;
        this.panel.removeAttribute('data-recovery');
      } catch {
        this.cached = false;
        try { localStorage.removeItem(this.cacheKey); } catch { /* private storage */ }
        this.loading = false;
        this.render('Offline voice could not load. Check your connection and storage, then retry.');
        return;
      }
      this.loading = false;
    }
    if (this.panel.hidden || this.provider === this.native) this.releaseLater();
    this.render();
  }

  releaseForXR() {
    this.close();
    clearTimeout(this.unload);
    this.modelLoad?.abort();
    this.offline?.dispose?.();
    this.offline = undefined;
    this.provider = this.native;
  }

  private releaseLater() {
    clearTimeout(this.unload);
    if (!this.offline) return;
    this.unload = window.setTimeout(() => {
      if (!this.panel.hidden && this.provider === this.offline) return;
      this.offline?.dispose?.();
      this.offline = undefined;
      this.provider = this.native;
      this.render();
    }, 60000);
  }

  toggle() {
    if (!this.panel.hidden) return this.close();
    this.compact(matchMedia('(max-width: 1100px), (max-height: 560px)').matches);
    this.panel.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    if (!this.useNative && this.capable && this.cached && !this.offline) void this.switchEngine(false);
    else void this.checkPack();
    this.panel.tabIndex = -1;
    this.panel.focus({ preventScroll: true });
  }

  private async checkPack() {
    const lang = this.lang.value;
    this.install.hidden = true;
    this.packNotice = '';
    if (this.local.checked && this.provider.localStatus) {
      this.packNotice = 'Checking the installed language pack…';
      this.render();
      let state: string;
      try { state = await this.provider.localStatus(lang); }
      catch { state = 'unavailable'; }
      if (lang !== this.lang.value || !this.local.checked || this.panel.hidden) return;
      this.install.hidden = state !== 'downloadable' || !this.provider.install;
      this.packNotice = !this.install.hidden ? 'Download the selected English pack for device-only speech.'
        : state === 'available' ? '' : state === 'downloadable' || state === 'downloading'
        ? 'Install the language pack in your browser or turn off Device only.'
        : 'Device-only speech unavailable. Try Chrome with run-voice.bat or turn off Device only.';
    }
    this.render();
  }

  private compact(active: boolean) {
    this.panel.toggleAttribute('data-compact', active);
    element('size').setAttribute('aria-expanded', String(!active));
    this.render();
  }

  close() {
    if (this.panel.hidden) return;
    const returnFocus = this.panel.contains(document.activeElement);
    this.reset();
    this.diagnostic?.remove();
    this.diagnostic = undefined;
    this.lastFinal = undefined;
    this.panel.hidden = true;
    this.releaseLater();
    this.trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) this.trigger.focus({ preventScroll: true });
  }

  // Called synchronously before any board mutation, including AI replies.
  moving() {
    if (this.panel.hidden) return;
    this.reset(this.automatic);
    this.render('Waiting for the next turn…');
    this.talk.disabled = true;
    this.hands.disabled = !this.automatic;
  }

  resume() {
    if (this.panel.hidden || this.capture) return;
    this.render();
    this.schedule();
  }

  private render(message?: string) {
    const offline = this.provider === this.offline;
    const ready = offline || this.useNative;
    const available = ready && this.game.position().canMove && !this.packNotice && !this.loading;
    this.progress.hidden = !this.loading;
    this.browser.hidden = this.loading || this.useNative || !this.native.supported;
    this.browser.disabled = !!this.capture || this.automatic;
    this.engine.hidden = !this.capable || offline || this.loading;
    this.engine.disabled = !!this.capture || this.automatic;
    this.engine.textContent = this.cached ? 'Use offline voice' : 'Enable offline voice · up to 44 MB';
    element('options').hidden = !ready || this.loading;
    if (!this.capture) this.talk.textContent = this.talkLabel;
    this.lang.parentElement!.hidden = offline;
    if (!this.provider.supported || this.packNotice) this.panel.setAttribute('data-recovery', '');
    this.talk.disabled = !available || this.automatic;
    this.hands.disabled = !this.automatic && (!available || !!this.capture);
    this.lang.disabled = this.local.disabled = this.loading || this.automatic || !!this.capture;
    this.hands.setAttribute('aria-pressed', String(this.automatic));
    this.hands.textContent = this.automatic ? 'Stop listening' : 'Hands-free';
    this.status.textContent = this.loading ? 'Loading Indian English…' : !ready
      ? message ?? (this.capable ? 'Indian English · Download once to recognize speech on this device.' : 'Offline voice unavailable. Use HTTPS or play by touch or mouse.')
      : this.packNotice || (message ?? (this.pending ? this.prompt() : this.capture ? 'Listening…' :
        available ? 'Ready for a move' : 'Waiting for your turn…'));
    const { voiceWake, voiceConfirm } = this.game.settings();
    element('hint').textContent = this.pending && !this.pending.move
      ? 'Say the square, move, or choice number. Say “cancel” to stop.'
      : (this.automatic
      ? (voiceWake ? 'Start each phrase with “Wizard”. ' : 'Say a move directly. Avoid background speech. ')
      : 'Hold Space, say “Knight to F three”, then release. ') +
      (voiceConfirm ? 'Confirm or cancel the preview.' : 'Smart Auto-Move plays clear moves.');
    const notice = offline ? 'Indian English · Audio stays on this device.' : this.local.checked ? 'On-device recognition only.' : 'Browser may process audio remotely.';
    element('privacy').textContent = this.panel.hasAttribute('data-compact')
      ? notice : notice + ' Game audio mutes while listening.';
  }

  private releaseTalkCapture() {
    if (this.capturedPointer === null) return;
    try {
      if (this.talk.hasPointerCapture?.(this.capturedPointer)) {
        this.talk.releasePointerCapture(this.capturedPointer);
      }
    } catch { /* already released */ }
    this.capturedPointer = null;
  }

  private reset(keepHandsFree = false) {
    this.releaseTalkCapture();
    this.lastFinal = undefined;
    this.spaceDown = false;
    this.generation++;
    clearTimeout(this.retry);
    clearTimeout(this.watchdog);
    clearTimeout(this.expiry);
    this.pending = undefined;
    this.fragments = new Fragments();
    this.session = new CommandSession();
    this.actions.replaceChildren();
    this.automatic = keepHandsFree;
    if (!keepHandsFree) this.transientRetries = 0;
    if (keepHandsFree && this.capture?.pause) this.capture.pause();
    else this.capture?.abort();
    if (!keepHandsFree) {
      this.offline?.releaseInput?.();
      this.game.onReleaseInput?.();
    }
    this.disconnected(false);
  }

  private disconnected(restarting: boolean) {
    clearTimeout(this.watchdog);
    this.capture = undefined;
    this.talk.textContent = this.talkLabel;
    this.panel.removeAttribute('data-listening');
    this.trigger.removeAttribute('data-listening');
    // Avoid bursts of music between successive hands-free utterances.
    if (!restarting) this.game.silence(false);
  }

  private schedule(delay = this.useNative ? 300 : 0) {
    clearTimeout(this.retry);
    if (!this.capture && (this.automatic || (this.pending && !this.pending.move)) && this.game.position().canMove) {
      this.retry = window.setTimeout(() => this.listen(), delay);
    }
  }

  private release() {
    if (!this.capture || this.automatic || this.released) return;
    this.released = true;
    this.talk.textContent = 'Processing…';
    this.status.textContent = 'Processing…';
    this.capture.stop();
    clearTimeout(this.watchdog);
    this.watchdog = window.setTimeout(() => this.fail('Speech timed out. Please retry.'), 4000);
  }

  private fail(message: string) {
    this.reset();
    this.render(message);
  }

  private listen() {
    const current = this.game.position();
    if (this.capture || this.panel.hidden || this.packNotice || this.loading || (!this.useNative && !this.offline) || !current.canMove) return;
    const key = positionKey(current);
    const id = ++this.generation;
    this.released = false;
    if (!this.automatic) this.talk.textContent = this.pending && !this.pending.move ? 'Listening…' : 'Release to finish';
    const started = performance.now();
    this.game.silence(true);
    try {
      if (this.hintKey !== key) {
        this.phrases = hints(current.chess);
        this.hintKey = key;
      }
      const continuous = this.automatic && this.provider === this.offline;
      const tier = this.game.performanceTier?.() ?? 'medium';
      const chunkSamples = tier === 'high' ? 1024 : 2048;
      this.capture = this.provider.listen({ lang: this.lang.value, local: this.local.checked,
        handsFree: this.automatic, hints: this.phrases, chunkSamples,
        processing: () => { if (id === this.generation) this.status.textContent = 'Processing…'; },
        clarifying: () => !!this.pending }, () => {
        if (id !== this.generation) return;
        this.transientRetries = 0;
        this.trace('Listening', { startupMs: performance.now() - started, phrases: this.phrases.length });
        if (continuous) clearTimeout(this.watchdog);
        this.panel.setAttribute('data-listening', '');
        this.trigger.setAttribute('data-listening', '');
        this.render(this.pending ? this.prompt() + ' · Listening' : this.automatic && this.game.settings().voiceWake ? 'Listening · Say “Wizard, e four”' : 'Listening…');
      }, result => {
        if (id !== this.generation) return;
        // Offline endpoints share the live stream until reset invalidates this
        // generation. Each endpoint must still match the original position.
        if ('final' in result && result.ongoing) return this.handle(key, result);
        this.generation++;
        this.disconnected(this.automatic);
        if (performance.now() - started > 15000) return this.fail('Speech expired. Try again.');
        this.handle(key, result);
      });
      this.render(this.pending ? this.prompt() : 'Starting microphone…');
      this.watchdog = window.setTimeout(() => {
        if (this.automatic && this.useNative && this.panel.hasAttribute('data-listening')) {
          this.generation++;
          this.capture?.abort();
          this.disconnected(true);
          this.render('Restarting browser speech…');
          return this.schedule();
        }
        this.fail('Microphone timed out. Try again.');
      }, 15000);
    } catch {
      this.fail('Could not start the microphone. Check access and retry.');
    }
  }

  private prompt() {
    const move = this.pending?.move;
    return move ? move.san + ' · ' + move.from + ' → ' + move.to + (this.automatic && this.game.settings().voiceWake ? ' · “Wizard confirm”' : '') : 'Say a choice or tap it';
  }

  private valid(key: string) {
    const current = this.game.position();
    return current.canMove && positionKey(current) === key &&
      (!this.pending || (this.pending.key === key && performance.now() < this.pending.deadline));
  }

  private handle(key: string, result: SpeechOutcome) {
    if (!this.valid(key)) return this.fail('Position changed or move expired.');
    this.trace('error' in result ? 'Recognition failed' : 'Recognition', result);
    if ('error' in result) {
      if (result.error === 'network' || result.error === 'service-not-allowed') this.panel.setAttribute('data-recovery', '');
      if (result.error === 'phrases-not-supported' && this.automatic) {
        this.render('Restarting without browser speech hints…');
        return this.schedule();
      }
      if ((result.error === 'no-speech' || result.error === 'multiple' || result.error === 'aborted') &&
          (this.automatic || (this.pending && !this.pending.move))) {
        this.fragments = new Fragments();
        this.render(result.error === 'multiple' ? errors.multiple : 'Listening again…');
        return this.schedule(450);
      }
      if ((result.error === 'audio-capture' || result.error === 'decoder') &&
          this.automatic && this.transientRetries < this.maxTransientRetries) {
        const delay = this.transientBackoffMs[this.transientRetries++] ?? 1800;
        this.offline?.releaseInput?.();
        this.render('Reconnecting microphone…');
        return this.schedule(delay);
      }
      return this.fail(errors[result.error] ?? 'Listening interrupted. Please retry.');
    }
    if (this.useNative && this.automatic && !this.pending && result.final.length === 1) {
      const raw = normalize(result.final[0]);
      const phrase = this.fragments.read(raw.toLowerCase(), !!result.uncertain, performance.now());
      if (!phrase) {
        this.render('Listening for the rest…');
        return this.schedule(160);
      }
      if (phrase.text !== raw.toLowerCase()) result.final[0] = phrase.text;
      result.uncertain = phrase.uncertain;
    } else this.fragments = new Fragments();
    const phrases = result.final.map(t => normalize(t).toLowerCase());
    const wake = /^wizard[,\s]+/i;
    const requireWake = this.automatic && this.game.settings().voiceWake;
    if (requireWake && !wake.test(phrases[0])) {
      this.render('Say “Wizard” before each command.');
      return this.schedule();
    }
    // Keep original case for SAN. Require an independent affirmative final
    // with no competing reading before a preview can become a real move.
    const commands = result.final.map(t => normalize(t).replace(wake, ''));
    const lower = commands.map(t => t.toLowerCase());
    if (lower.includes('cancel')) {
      this.reset(this.automatic);
      this.render('Move cancelled.');
    } else if (this.pending?.move) {
      if (!result.uncertain && lower.every(t => t === 'confirm') && (!requireWake || phrases.every(t => wake.test(t)))) {
        return this.confirm(this.pending);
      }
      this.render(this.prompt());
    } else {
      const time = performance.now();
      if (this.automatic && this.lastFinal?.key === key && this.lastFinal.text === lower[0] && time - this.lastFinal.time < 900) {
        this.trace('Rejected', 'duplicate final');
        return this.schedule();
      }
      this.lastFinal = { key, text: lower[0], time };
      this.render('Processing…');
      const answer = this.session.receiveSpeech(this.game.position(), {
        position: key, sequence: ++this.sequence, text: commands[0], alternatives: commands.slice(1),
        uncertain: result.uncertain, fileConfidence: result.fileConfidence,
        rankConfidence: result.rankConfidence, squareMs: result.squareMs,
      });
      this.trace('Parser', { ms: performance.now() - time, answer });
      if ('move' in answer) {
        this.preview(key, answer.move);
        if (!this.pending) return;
      }
      else if (answer.kind === 'ambiguous') {
        this.preview(key, undefined, answer.candidates);
        this.render(answer.ask === 'source' ? 'Say the starting square or choice number.' :
          answer.ask === 'promotion' ? 'Promote to which piece?' :
          answer.candidates.every(c => c.from === answer.candidates[0].from)
            ? 'Say the destination or choice number.' : 'Which move?');
      } else if (answer.kind === 'cancelled') {
        this.reset(this.automatic);
        this.render('Move cancelled.');
      } else if (answer.kind === 'uncertain') this.render(this.pending ? 'Please repeat your choice.' : 'Unclear audio. Please repeat the move.');
      else if (answer.kind === 'invalid' && !this.pending) this.render('That move is illegal in this position. Try again.');
      else if (this.pending) this.render(this.prompt());
      else {
        const heard = commands[0].slice(0, 60);
        const retry = answer.kind === 'insufficient'
          ? 'Say the full move, e.g. “Knight to F three” or “D takes E”.'
          : /\b(takes?|captures?)\b/i.test(heard) ? 'Try “D takes E” or “takes on” before the square.' : 'No match. Try again.';
        this.render(heard ? 'Heard “' + heard + '” · ' + retry : 'No matching move. Please try again.');
      }
    }
    this.schedule();
  }

  private preview(key: string, move?: Candidate, choices: Candidate[] = []) {
    if (move && !this.game.settings().voiceConfirm) {
      if (!this.valid(key)) return this.fail('Position changed or move expired.');
      this.reset(this.automatic);
      this.execute(move);
      return;
    }
    const deadline = this.pending?.deadline ?? performance.now() + 15000;
    const pending = { key, move, deadline };
    this.pending = pending;
    clearTimeout(this.expiry);
    this.expiry = window.setTimeout(() => {
      this.reset(this.automatic);
      this.render('Move expired. Try again.');
      this.schedule();
    }, deadline - performance.now());
    this.actions.replaceChildren();
    const add = (label: string, action: () => void) => {
      const button = document.createElement('button');
      button.textContent = label;
      button.onclick = () => {
        if (this.pending !== pending || !this.valid(key)) return this.fail('Move expired.');
        action();
      };
      this.actions.append(button);
      return button;
    };
    for (const [index, choice] of choices.entries()) {
      add((index + 1) + '. ' + choice.san + ' · ' + choice.from, () => {
        this.reset(this.automatic);
        this.preview(key, choice);
        if (this.pending) this.schedule();
      });
    }
    if (move) add('Confirm', () => this.confirm(pending)).id = 'voice-confirm';
    add('Cancel', () => { this.reset(this.automatic); this.render('Move cancelled.'); this.schedule(); });
    this.render(this.prompt());
  }

  private confirm(pending: NonNullable<VoicePanel['pending']>) {
    if (!pending.move || this.pending !== pending || !this.valid(pending.key)) return this.fail('Move expired.');
    this.reset(this.automatic);
    this.execute(pending.move);
  }
}
