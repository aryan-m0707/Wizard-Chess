import { Model, type KaldiRecognizer } from 'vosk-browser';
import { Fragments } from './fragments.ts';
import type { SpeechProvider, SpeechOutcome } from './speech.ts';

// Keep names, NATO files and general command words available in every position.
// Unknown speech must remain rejectable, including during confirmation.
const files = 'a b c d e f g h alpha bravo charlie delta echo foxtrot golf hotel'.split(' ');
const ranks = 'one two three four five six seven eight'.split(' ');
const pieces = 'pawn knight horse bishop rook queen king n r k'.split(' ');
// Bias "take" after a source file. Giving it equal weight before every
// file encourages the decoder to split "takes E" into "take C".
const captures = ['takes', 'captures', 'capture', 'x', 'into'];
const vocabulary = [
  '[unk]', 'wizard confirm', 'wizard cancel', 'first one', 'second one', 'third one', 'fourth one',
  'short castle', 'long castle', 'castle king side', 'castle queen side', 'check', 'checkmate',
  'castle kings side', 'kings side castle', 'castle queens side', 'queens side castle',
  'q takes', 'q to',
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

  return {
    supported: true, local: false,
    dispose: () => model.terminate(),
    listen({ handsFree, clarifying, hints = [] }, ready, finish) {
      // Feed the model at its training rate across 44.1 and 48 kHz devices.
      let context: AudioContext;
      try { context = new AudioContext({ sampleRate: 16000 }); }
      catch { context = new AudioContext(); }
      let stream: MediaStream | undefined;
      let node: AudioWorkletNode | undefined;
      let recognizer: KaldiRecognizer | undefined;
      let done = false;
      let stopping = false;
      let timer = 0;
      let flushTimer = 0;
      function end(outcome?: SpeechOutcome) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(flushTimer);
        stream?.getTracks().forEach(track => track.stop());
        node?.port.close();
        node?.disconnect();
        recognizer?.remove();
        void context.close();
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
      const input = navigator.mediaDevices.getUserMedia({
        // The game mutes its output during capture. Speech enhancement can
        // suppress consonants in short file names and isolated rank numbers.
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      }).then(audio => {
        if (done) audio.getTracks().forEach(track => track.stop());
        else stream = audio;
      });
      Promise.all([input, context.resume(), context.audioWorklet.addModule('/voice/input.js')]).then(() => {
        if (done || !stream) return;
        stream.getAudioTracks()[0].onended = () => end({ error: 'audio-capture' });
        const decoder = recognizer = new model.KaldiRecognizer(context.sampleRate, JSON.stringify([...restricted, ...hints]));
        decoder.setWords(true);
        const fragments = new Fragments();
        const hold = !handsFree && !clarifying();
        let held: SpeechOutcome | undefined;
        decoder.on('error', () => end({ error: 'decoder' }));
        // Age the spoken phrase, not the silence before it. Partials never play.
        let began: number | undefined;
        decoder.on('partialresult', msg => {
          if (msg.event === 'partialresult' && msg.result.partial) began ??= performance.now();
        });
        decoder.on('result', msg => {
          if (done || msg.event !== 'result') return;
          const raw = msg.result.text.trim();
          const scores = msg.result.result?.map(w => w.conf) ?? [];
          const confidence = scores.length ? [Math.min(...scores)] : [];
          const weak = confidence[0] < 0.78;
          const words = msg.result.result;
          const fileWords = words?.filter(w => files.includes(w.word)) ?? [];
          const fileConfidence = fileWords.length ? Math.min(...fileWords.map(w => w.conf)) : undefined;
          const lastWord = words?.at(-1);
          const coordinates = {
            squareMs: words && words.length === 2 && ranks.includes(lastWord?.word ?? '')
              ? Math.round((words[1].end - words[0].start) * 1000) : undefined,
            rankConfidence: ranks.includes(lastWord?.word ?? '') ? lastWord?.conf : undefined,
            fileConfidence,
          };
          const now = performance.now();
          const recognitionMs = began === undefined ? undefined : now - began;
          const fresh = began === undefined || now - began < 15000;
          began = undefined;
          if (!fresh) { if (stopping) end({ error: 'no-speech' }); return; }
          const phrase = raw && !clarifying() ? fragments.read(raw, weak, now) : { text: raw, uncertain: weak };
          if (!phrase && !stopping) return;
          const text = phrase?.text;
          const outcome = text ? { final: [text], confidence, ...coordinates, recognitionMs, uncertain: phrase?.uncertain } : undefined;
          if (handsFree && !stopping) {
            if (outcome) finish({ ...outcome, ongoing: true });
            return;
          }
          // Space defines the utterance boundary. Do not play the first half
          // of a correction just because Vosk detected a pause.
          if (hold && outcome) {
            if (!held) held = outcome;
            else if ('final' in held && held.final[0] !== text) held = { error: 'multiple' };
            if (!stopping) return;
          }
          if (outcome || stopping) end(held ?? outcome ?? { error: 'no-speech' });
        });
        node = new AudioWorkletNode(context, 'voice-input');
        let streaming = false;
        node.port.onmessage = e => {
          if (done) return;
          if (e.data === 'flushed') decoder.retrieveFinalResult();
          else {
            decoder.acceptWaveformFloat(e.data, context.sampleRate);
            // The audio graph can be connected before it delivers any frames.
            if (!streaming && !stopping) {
              streaming = true;
              ready();
            }
          }
        };
        context.createMediaStreamSource(stream).connect(node).connect(context.destination);
        if (!handsFree) timer = window.setTimeout(stop, 10000);
      }).catch(error => end({ error: error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' }));
      return { stop, abort: () => end() };
    },
  };
}
