import { Fragments } from '../voice/fragments';
import { choicePrompt, CommandSession, hints, positionKey } from '../voice/session';
import { browserSpeech, type VoiceStats, type Capture, type SpeechProvider } from '../voice/speech';
import type { TableScene } from './scene';
import { navigationCommand, type PuzzleCommand } from './puzzleCommands';

export function voiceControl(table: TableScene, hud: HTMLElement, allowed: () => boolean,
  refresh: () => void, signal: AbortSignal, mode: 'offline' | 'browser' = 'offline',
  load = async (progress: (percent: number) => void, abort: AbortSignal) =>
    (await import('../voice/vosk')).loadVosk(progress, abort),
  navigation?:{phrases:readonly string[];canMove:()=>boolean;command:(command:PuzzleCommand)=>void}) {
  const button = hud.querySelector<HTMLButtonElement>('[data-action=mic]')!;
  const feedback = hud.querySelector<HTMLElement>('.ar-speech')!;
  let provider: SpeechProvider | undefined = mode === 'browser' ? browserSpeech() : undefined;
  const supported = mode === 'browser' ? !!provider?.supported :
    !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined';
  let commands = new CommandSession();
  let enabled = false, sequence = 0, clarifying = false;
  let mic: Capture | undefined, retryAt = 0, generation = 0, loading = false;
  let listeningPosition = '';
  let startingUntil = 0, processingUntil = 0;
  let latencyMs: number | undefined;
  let lastStats: VoiceStats | undefined;
  let fragments = new Fragments(true);
  let lastFinal = '', lastAt = 0;
  let transientRetries = 0;
  let cachedHintFen = "";
  let cachedHints: string[] = [];
  let cachedPosKey = '';
  let cachedPosRev = -1;
  const maxTransientRetries = 3;
  const transientBackoffMs = [350, 900, 1800];
  const position = () => ({chess: table.match.chess, matchId: 'table', revision: table.match.revision,
    canMove: enabled && allowed() && (navigation?.canMove() ?? true)});
  function currentHints() {
    const fen = table.match.chess.fen();
    if (fen !== cachedHintFen) {
      cachedHintFen = fen;
      cachedHints = hints(table.match.chess);
      if (navigation) cachedHints.push(...navigation.phrases);
    }
    return cachedHints;
  }
  function currentPosKey() {
    const rev = table.match.revision;
    if (rev !== cachedPosRev) {
      cachedPosRev = rev;
      cachedPosKey = positionKey(position());
    }
    return cachedPosKey;
  }
  function label(text: string) {
    button.textContent = text;
    button.setAttribute('aria-pressed', String(enabled));
  }
  function pause(retain = false, clearRetries = false) {
    generation++;
    retryAt = startingUntil = processingUntil = 0;
    if (clearRetries) transientRetries = 0;
    if (mic?.stats) lastStats = mic.stats;
    fragments = new Fragments(true);
    if (retain && mic?.pause) mic.pause();
    else mic?.abort();
    if (!retain) provider?.releaseInput?.();
    mic = undefined;
    table.battle.audio.setMicrophoneActive(false);
    commands = new CommandSession();
    clarifying = false;
    label(!supported ? 'No mic' : enabled ? 'Mic paused' : 'Mic off');
    feedback.textContent = '';
  }
  function scheduleRetry(delay: number, notice?: string) {
    if (!enabled || !allowed() || signal.aborted || mic || retryAt) return;
    retryAt = performance.now() + delay;
    if (notice) feedback.textContent = notice;
  }
  function listen() {
    retryAt = 0;
    if (!enabled || !allowed() || signal.aborted || !provider || mic) return;
    const key = listeningPosition = currentPosKey();
    const token = ++generation;
    label('Initializing…');
    table.battle.audio.setMicrophoneActive(true);
    startingUntil = performance.now() + 18000;
    try {
      mic = provider.listen({lang:'en-IN', local:false, handsFree:true, hints:currentHints(),
        chunkSamples: 2048,
        processing: () => {
          if (token !== generation) return;
          processingUntil = performance.now()+1800;
          label('Processing…');
        },
        waiting: () => {
          if (token !== generation) return;
          processingUntil = 0;
          label('Listening · Stop');
          feedback.textContent = 'Listening for the rest…';
        }, clarifying: () => clarifying}, () => {
        if (token !== generation) return;
        startingUntil = 0;
        transientRetries = 0;
        label('Listening · Stop');
        if (!clarifying) feedback.textContent = '';
        table.battle.audio.setMicrophoneActive(true);
      }, outcome => {
        if (token !== generation || signal.aborted) return;
        const continuous = 'final' in outcome && outcome.ongoing;
        startingUntil = processingUntil = 0;
        if (continuous) {
          transientRetries = 0;
          label('Listening · Stop');
        }
        if (!continuous) {
          if (mic?.stats) lastStats = mic.stats;
          mic = undefined;
          table.battle.audio.setMicrophoneActive(false);
          label('Mic on');
        }
        if ('error' in outcome) {
          const err = outcome.error;
          if (['no-speech','phrases-not-supported','multiple'].includes(err)) {
            sync();
            return;
          }
          const permissionFatal = err === 'not-allowed' || err === 'service-not-allowed' || err === 'language-not-supported';
          if (!permissionFatal && enabled && ['aborted', 'audio-capture', 'decoder', 'network'].includes(err) &&
              transientRetries < maxTransientRetries) {
            const delay = transientBackoffMs[transientRetries++] ?? 1800;
            provider?.releaseInput?.();
            label('Reconnecting mic…');
            scheduleRetry(delay, 'Reconnecting microphone…');
            return;
          }
          enabled = false;
          pause(false, true);
          feedback.textContent = permissionFatal
            ? 'Mic permission denied · tap to move'
            : 'Mic unavailable · tap to move';
          return;
        } else {
          const now = performance.now();
          if (mode === 'browser' && !clarifying) {
            const phrase = fragments.finals(outcome.final,!!outcome.uncertain,now);
            if (!phrase) {
              feedback.textContent = 'Listening for the rest…';
              sync();
              return;
            }
            outcome.final = phrase.final;
            outcome.uncertain = phrase.uncertain;
          } else fragments = new Fragments(true);
          const final = key + outcome.final[0].trim().toLowerCase();
          if (lastFinal === final && now-lastAt < 900) { sync(); return; }
          lastFinal = final;
          lastAt = now;
          if(navigation && allowed() && key===currentPosKey()) {
            const weak=!!outcome.uncertain || [...(outcome.confidence??[]),
              outcome.fileConfidence,outcome.rankConfidence].some(v=>v!==undefined&&(!Number.isFinite(v)||v<.78));
            const action=navigationCommand(outcome.final[0],outcome.final.slice(1),weak);
            if(action) {
              pause(true,true);
              navigation.command(action);
              refresh();sync();return;
            }
          }
          const result = commands.receiveSpeech(position(), {sequence: ++sequence, position:key,
            text:outcome.final[0], alternatives:outcome.final.slice(1), uncertain:outcome.uncertain,
            fileConfidence:outcome.fileConfidence, rankConfidence:outcome.rankConfidence, squareMs:outcome.squareMs});
          feedback.textContent = 'Heard: ' + outcome.final[0];
          if ('move' in result) {
            // Close the capture before starting the next turn or attack audio.
            pause(true, true);
            const move = table.match.submit(result.move);
            if (outcome.decodeMs !== undefined) latencyMs = (outcome.endpointMs ?? 0) + outcome.decodeMs + performance.now()-now;
            feedback.textContent = 'Recognized · ' + result.move.san;
            table.changed(move);
            refresh();
          } else if (result.kind === 'ambiguous') {
            clarifying = true;
            feedback.textContent = choicePrompt(result);
          } else if (['cancelled','expired'].includes(result.kind)) {
            clarifying = false;
            feedback.textContent = 'Say a new move';
          } else if (result.kind === 'uncertain') {
            feedback.textContent = clarifying ? 'Please repeat your choice' : 'Unclear audio · repeat the move';
          } else if (result.kind === 'insufficient') feedback.textContent = 'Please say the full move';
          else if (result.kind === 'invalid') feedback.textContent += clarifying ? ' · repeat your choice' : ' · illegal move';
          else feedback.textContent += ' · try again';
        }
        sync();
      });
    } catch {
      // Browser abort() can return before the previous recognizer's
      // disconnect event. Keep the same bounded retry policy on resume.
      if (enabled && allowed() && mode === 'browser' && transientRetries < maxTransientRetries) {
        pause();
        scheduleRetry(transientBackoffMs[transientRetries++], 'Reconnecting microphone…');
        return;
      }
      enabled = false;
      pause(false, true);
      feedback.textContent = 'Mic unavailable · tap to move';
    }
  }
  function sync() {
    if (!enabled) return;
    if (!allowed() || (mic && listeningPosition !== currentPosKey())) {
      if (mic || retryAt) pause(table.busy || !!navigation);
    }
    if (allowed() && !mic && !retryAt) {
      scheduleRetry(mode === 'offline' ? 60 : 450);
    }
  }
  async function prepare() {
    if (loading) return;
    loading = button.disabled = true;
    label('Loading voice…');
    feedback.textContent = 'Preparing on-device speech model (36 MB)';
    try {
      const local = await load(percent => {
        if (!signal.aborted) feedback.textContent = 'Loading voice · '+percent+'%';
      }, signal);
      if (signal.aborted) return local.dispose?.();
      provider = local;
      label('Tap to speak');
      feedback.textContent = 'Voice ready · tap mic to enable';
    } catch {
      if (signal.aborted) return;
      label('Retry mic');
      feedback.textContent = 'Voice model unavailable · retry or use touch';
    } finally {
      if (!signal.aborted) loading = button.disabled = false;
    }
  }
  button.disabled = !supported;
  pause();
  button.addEventListener('click', () => {
    if (!provider) { void prepare(); return; }
    enabled = !enabled;
    // Blur button so mobile WebXR/touch never holds stale focus after toggling mic.
    button.blur?.();
    if (!enabled || !allowed()) pause(false, true);
    else {
      transientRetries = 0;
      listen();
    }
  }, {signal});
  signal.addEventListener('abort', () => { enabled = false; pause(false, true); provider?.dispose?.(); }, {once:true});
  return {
    sync,
    get stats() { return mic?.stats ?? lastStats; },
    get state() {
      if (loading) return 'loading';
      if (!enabled) return 'off';
      if (!mic) return 'paused';
      return processingUntil ? 'decoding' : startingUntil ? 'starting' : 'listening';
    },
    get latencyMs() { return latencyMs; },
    interrupt() { if (enabled) pause(); },
    frame() {
      if (!enabled) return;
      const now = performance.now();
      if (processingUntil && now >= processingUntil) {
        processingUntil = 0;
        label('Listening · Stop');
        feedback.textContent = 'No clear command · try again';
      }
      // Recover automatically if a paused turn becomes playable without a manual refresh.
      const playable = allowed();
      if (!playable && mic) {
        pause(table.busy || !!navigation);
      } else if (playable && !mic && !retryAt) {
        scheduleRetry(mode === 'offline' ? 60 : 450);
      }
      // Avoid window timers in immersive XR. Restart only at a fresh legal turn.
      if (startingUntil && now >= startingUntil) {
        if (enabled && allowed() && transientRetries < maxTransientRetries) {
          const delay = transientBackoffMs[transientRetries++] ?? 1800;
          pause(false);
          label('Reconnecting mic…');
          scheduleRetry(delay, 'Reconnecting microphone…');
        } else {
          enabled = false;
          pause(false, true);
          feedback.textContent = 'Microphone did not start · check permission and retry';
        }
      }
      if (retryAt && now >= retryAt) listen();
    }
  };
}
