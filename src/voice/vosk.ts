import { Model, type KaldiRecognizer } from 'vosk-browser';
import { Fragments } from './fragments.ts';
import type { SpeechProvider, SpeechOutcome } from './speech.ts';

// Keep names, NATO files and general command words available in every position.
// Unknown speech must remain rejectable, including during confirmation.
const files = 'a b c d e f g h alpha bravo charlie delta echo foxtrot golf hotel'.split(' ');
const ranks = 'one two three four five six seven eight'.split(' ');
const filesSet = new Set(files);
const ranksSet = new Set(ranks);
const pieces = 'pawn knight horse bishop rook queen king n r k'.split(' ');
// Bias "take" after a source file. Giving it equal weight before every
// file encourages the decoder to split "takes E" into "take C".
const captures = ['takes', 'captures', 'capture', 'x', 'into'];
const vocabulary = [
  '[unk]', 'wizard confirm', 'wizard cancel', 'first one', 'second one', 'third one', 'fourth one',
  'short castle', 'long castle', 'castle king side', 'castle queen side', 'check', 'checkmate',
  'castle kings side', 'kings side castle', 'castle queens side', 'queens side castle',
  'q takes', 'q to', 'oh oh', 'en passant', 'promote',
  ...files.slice(0, 8).flatMap(f => [f + ' take', f + ' takes']),
  'castle short', 'castle long', 'king side castle', 'queen side castle', 'promotes to', 'equals',
  'on', 'at', 'the', 'onto', 'file', 'never mind', 'option', 'number', 'choice',
  'knight to', 'knight takes', 'knight captures', 'knight from', 'to take', 'to capture',
  ...captures.flatMap(c => ['on', 'the', 'at', ...pieces.slice(0, 6)].map(w => c + ' ' + w)),
  ...pieces.slice(0, 6).flatMap(p => ['the ' + p, p + ' on']),
  'do not', 'no', 'stop', 'what if', 'i will see you at', 'please play', 'move from',
  ...pieces.flatMap(p => ['wizard ' + p, 'move ' + p, 'my ' + p, 'promote to ' + p,
    ...['to', 'from', ...captures, 'moves to', 'goes to'].map(j => p + ' ' + j)]),
  ...files.flatMap(f => [...ranks.map(r => f + ' ' + r), 'to ' + f, 'from ' + f,
    'on ' + f, ...[...captures, ...pieces].map(p => p + ' ' + f)]),
  ...ranks.flatMap(r => [r + ' captures', r + ' to']),
];
// Let the current legal routes supply phrases beginning with a short file
// or piece name. Otherwise hundreds of unrelated pairs dilute the hints.
const restricted = vocabulary.filter(p => !/^([a-h]|knight|rook|queen|king|pawn|bishop) /.test(p));
const restrictedJsonPrefix = JSON.stringify(restricted).slice(0, -1);

interface DirectVoskModel {
  postMessage?: (message: unknown, options?: StructuredSerializeOptions) => void;
}
type IdentifiableRecognizer = KaldiRecognizer & { id?: string };

export async function loadVosk(progress: (percent: number) => void, signal?: AbortSignal): Promise<SpeechProvider> {
  signal?.throwIfAborted();
  const model = new Model('/voice/india04.tar.gz', -1);
  let previous = -1;
  model.addEventListener('download', event => {
    const bytes = (event as CustomEvent<{bytes: number}>).detail.bytes;
    const percent = Math.min(100, Math.floor(bytes * 100 / 37561705));
    if (percent !== previous) progress(previous = percent);
  });
  await new Promise<void>((resolve, reject) => {
    const abort = () => finish(false);
    const timer = window.setTimeout(() => finish(false), 120000);
    function finish(ok: boolean) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (ok) resolve();
      else reject(Error('Voice model unavailable'));
    }
    signal?.addEventListener('abort', abort, {once:true});
    model.on('load', msg => finish(msg.event === 'load' && msg.result));
    model.on('error', () => finish(false));
  }).catch(error => { model.terminate(); throw error; });

  // Reuse the device and worklet module only inside an opted-in hands-free
  // session. Give each position a new decoder and port to fence queued audio.
  // Expire idle warm handles after 2 minutes to prevent stale OS audio routes.
  let warm: {context: AudioContext; stream: MediaStream; createdAt: number} | undefined;
  let active: (() => void) | undefined;
  let lastHintsRef: readonly string[] | undefined;
  let lastGrammarJson = '';
  const directModel = model as unknown as DirectVoskModel;
  const hasDirectPost = typeof directModel.postMessage === 'function';
  function getGrammarJson(positionHints: readonly string[]) {
    if (positionHints === lastHintsRef && lastGrammarJson) return lastGrammarJson;
    lastHintsRef = positionHints;
    if (!positionHints.length) {
      lastGrammarJson = restrictedJsonPrefix + ']';
    } else {
      const tail = JSON.stringify(positionHints);
      lastGrammarJson = restrictedJsonPrefix + (tail.length > 2 ? ',' + tail.slice(1) : ']');
    }
    return lastGrammarJson;
  }
  function releaseInput() {
    active?.();
    if (!warm) return;
    warm.stream.getTracks().forEach(track => {
      track.onended = track.onmute = track.onunmute = null;
      track.stop();
    });
    warm.context.onstatechange = null;
    void warm.context.close();
    warm = undefined;
  }
  return {
    supported: true, local: true, releaseInput,
    dispose: () => {
      releaseInput();
      lastHintsRef = undefined;
      lastGrammarJson = '';
      model.terminate();
    },
    listen({ handsFree, clarifying, hints = [], chunkSamples = 2048, processing, waiting }, ready, finish) {
      if (active) throw Error('Voice capture already active');
      const warmExpired = warm && performance.now() - warm.createdAt > 120000;
      const warmTrack = warm?.stream.getAudioTracks()[0];
      const warmDead = !warm?.stream.active || !warmTrack || warmTrack.readyState !== 'live' ||
        warm.context.state === 'closed' || (warm.context.state as string) === 'interrupted';
      if (warm && (!handsFree || warmExpired || warmDead)) releaseInput();
      const reuse = warm;
      warm = undefined;
      let context: AudioContext;
      if (reuse) context = reuse.context;
      else {
        try { context = new AudioContext({ sampleRate: 16000 }); }
        catch { context = new AudioContext(); }
      }
      let stream = reuse?.stream;
      let source: MediaStreamAudioSourceNode | undefined;
      let node: AudioWorkletNode | undefined;
      let recognizer: KaldiRecognizer | undefined;
      const stats = {chunks:0, samplesMs:0, workerMs:0, pending:0, lagMs:0};
      let done = false;
      let stopping = false;
      let timer = 0;
      let flushTimer = 0;
      let muteTimer = 0;
      function end(outcome?: SpeechOutcome, retain = false) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(flushTimer);
        clearTimeout(muteTimer);
        active = undefined;
        source?.disconnect();
        node?.port.postMessage('stop');
        context.onstatechange = null;
        if (stream) {
          for (const track of stream.getTracks()) track.onended = track.onmute = track.onunmute = null;
        }
        const liveTrack = stream?.getAudioTracks()[0];
        if (retain && handsFree && stream?.active && liveTrack?.readyState === 'live' && context.state === 'running') {
          stream.getTracks().forEach(track => track.enabled = false);
          warm = {context, stream, createdAt: reuse?.createdAt ?? performance.now()};
        } else {
          stream?.getTracks().forEach(track => track.stop());
          void context.close();
        }
        node?.port.close();
        node?.disconnect();
        recognizer?.remove();
        if (outcome) finish(outcome);
      }
      function stop() {
        if (done || stopping) return;
        stopping = true;
        if (!recognizer) return queueMicrotask(() => end({ error: 'no-speech' }));
        // Drain the last partial worklet block before finalizing a short rank.
        // Allow the input pipeline to deliver the last consonant on keyup.
        flushTimer = window.setTimeout(() => node?.port.postMessage('flush'), 120);
      }
      active = () => end();
      const input = reuse ? Promise.resolve() : navigator.mediaDevices.getUserMedia({
        // The game mutes its output during capture. Speech enhancement can
        // suppress consonants in short file names and isolated rank numbers.
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      }).then(audio => {
        if (done) audio.getTracks().forEach(track => track.stop());
        else stream = audio;
      });
      Promise.all([input, context.resume(), reuse ? undefined : context.audioWorklet.addModule('/voice/input.js')]).then(() => {
        if (done || !stream) return;
        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState === 'ended') return end({error:'audio-capture'});
        track.enabled = true;
        track.onended = () => end({ error: 'audio-capture' });
        // Ignore transient OS/route mute blips (common on Android); only fail
        // if the track remains muted continuously beyond 1.5 seconds.
        track.onmute = () => {
          clearTimeout(muteTimer);
          muteTimer = window.setTimeout(() => {
            if (!done && track.muted) end({ error: 'audio-capture' });
          }, 1500);
        };
        track.onunmute = () => clearTimeout(muteTimer);
        context.onstatechange = () => {
          if (done) return;
          const st = context.state as string;
          if (st === 'suspended' || st === 'interrupted') {
            void context.resume().catch(() => {
              if (!done && context.state !== 'running') end({ error: 'audio-capture' });
            });
          } else if (st === 'closed') {
            end({ error: 'audio-capture' });
          }
        };
        const downsample = Math.max(1, Math.floor(context.sampleRate / 16000));
        let workletRate = Math.round(context.sampleRate / downsample);
        const decoder = recognizer = new model.KaldiRecognizer(workletRate, getGrammarJson(hints));
        const recognizerId = (decoder as IdentifiableRecognizer).id;
        const canTransferDirect = hasDirectPost && typeof recognizerId === 'string';
        decoder.setWords(true);
        const fragments = new Fragments(true);
        decoder.on('error', () => end({ error: 'decoder' }));
        let began: number | undefined;
        const endpoints: {start:number; sent:number; wait:number; discard:boolean; span:number}[] = [];
        function finalize(wait = 0, discard = false, span = 0) {
          const sent = performance.now();
          endpoints.push({start: began ?? sent, sent, wait, discard, span});
          began = undefined;
          stats.pending = endpoints.length;
          decoder.retrieveFinalResult();
        }
        decoder.on('result', msg => {
          if (done || msg.event !== 'result') return;
          const endpoint = endpoints.shift();
          stats.pending = endpoints.length;
          if (!endpoint) return;
          const now = performance.now();
          stats.workerMs += (msg.result as {workerMs?:number}).workerMs ?? 0;
          const decodeMs = stats.lagMs = now - endpoint.sent;
          const recognitionMs = now - endpoint.start;
          const endpointMs = endpoint.wait;
          if (endpoint.discard || recognitionMs > 15000 || decodeMs > 3500) {
            if (stopping) end({error:'no-speech'});
            return;
          }
          const raw = msg.result.text.trim();
          const words = msg.result.result;
          let minConf: number | undefined;
          let fileConfidence: number | undefined;
          if (words?.length) {
            for (let i = 0; i < words.length; i++) {
              const w = words[i];
              const c = w.conf;
              if (minConf === undefined || c < minConf) minConf = c;
              if (filesSet.has(w.word) && (fileConfidence === undefined || c < fileConfidence)) {
                fileConfidence = c;
              }
            }
          }
          const confidence = minConf === undefined ? [] : [minConf];
          // Kaldi can report confidence 1 for a surviving suffix such as
          // "foxtrot three" after dropping an entire audible source square.
          const covered = words?.length ? 1000*(words[words.length-1].end - words[0].start) : 0;
          const weak = minConf === undefined || minConf < .78 || endpoint.span - covered > 360;
          const lastWord = words?.length ? words[words.length - 1] : undefined;
          const lastIsRank = lastWord !== undefined && ranksSet.has(lastWord.word);
          const coordinates = {
            squareMs: words && words.length === 2 && lastIsRank
              ? Math.round((words[1].end - words[0].start) * 1000) : undefined,
            rankConfidence: lastIsRank ? lastWord?.conf : undefined,
            fileConfidence,
          };
          const phrase = raw && !clarifying() ? fragments.read(raw, weak, now) : { text: raw, uncertain: weak };
          if (!phrase && !stopping) {
            waiting?.();
            return;
          }
          const text = phrase?.text;
          const outcome = text ? { final: [text], confidence, ...coordinates, recognitionMs, endpointMs, decodeMs, uncertain: phrase?.uncertain } : undefined;
          if (handsFree && !stopping) {
            if (outcome) finish({ ...outcome, ongoing: true });
            return;
          }
          if (outcome || stopping) end(outcome ?? { error: 'no-speech' });
        });
        node = new AudioWorkletNode(context, 'voice-input', {
          processorOptions: {
            handsFree,
            prescaled: canTransferDirect,
            chunkSamples,
            silenceGate: true,
            preRollMs: 384,
          },
        });
        let streaming = false;
        node.port.onmessage = e => {
          if (done) return;
          const msg = e.data;
          if (msg === 'flushed') {
            finalize();
          } else if (msg instanceof Float32Array) {
            began ??= performance.now();
            stats.chunks++;
            stats.samplesMs += msg.length * 1000 / workletRate;
            // A stalled decoder must never execute a backlog of old commands.
            if (endpoints.length >= 2 || performance.now() - began > 15000) {
              return end({error:'decoder'});
            }
            if (canTransferDirect) {
              directModel.postMessage!({
                action: 'audioChunk',
                data: msg,
                recognizerId,
                sampleRate: workletRate,
              }, { transfer: [msg.buffer] });
            } else {
              decoder.acceptWaveformFloat(msg, workletRate);
            }
            // Fallback ready() if a stream delivers samples before ready flag.
            if (!streaming && !stopping) {
              streaming = true;
              ready();
            }
          } else if (msg.ready) {
            if (msg.sampleRate) workletRate = msg.sampleRate;
            if (!streaming && !stopping) {
              streaming = true;
              ready();
            }
          } else if (msg.sampleRate) {
            workletRate = msg.sampleRate;
          } else if (msg.endpointMs) {
            if (handsFree && !stopping) {
              if (!msg.discard) processing?.();
              finalize(msg.endpointMs, !!msg.discard, msg.spanMs);
            }
          }
        };
        source = context.createMediaStreamSource(stream);
        source.connect(node).connect(context.destination);
        if (!handsFree) timer = window.setTimeout(stop, 10000);
      }).catch(error => end({ error: error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' }));
      return { stats, stop, abort: () => end(), pause: () => end(undefined, true) };
    },
  };
}
