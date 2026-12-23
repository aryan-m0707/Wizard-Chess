import { Model, type KaldiRecognizer } from 'vosk-browser';
import { Fragments } from './fragments.ts';
import type { SpeechProvider, SpeechOutcome } from './speech.ts';

// Keep the full command vocabulary alongside position hints.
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

export async function loadVosk(progress: (percent: number) => void): Promise<SpeechProvider> {
  const model = new Model('/voice/india04.tar.gz', -1);
  let previous = -1;
  model.addEventListener('download', event => {
    const bytes = (event as CustomEvent<{bytes: number}>).detail.bytes;
    const percent = Math.min(100, Math.floor(bytes * 100 / 37561705));
    if (percent !== previous) progress(previous = percent);
  });
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(reject, 120000);
    model.on('load', msg => {
      clearTimeout(timer);
      if (msg.event === 'load' && msg.result) resolve();
      else reject();
    });
    model.on('error', () => { clearTimeout(timer); reject(); });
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
        const decoder = recognizer = new model.KaldiRecognizer(context.sampleRate, JSON.stringify([...vocabulary, ...hints]));
        decoder.setWords(true);
        const fragments = new Fragments();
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
          const now = performance.now();
          const recognitionMs = began === undefined ? undefined : now - began;
          const fresh = began === undefined || now - began < 15000;
          began = undefined;
          if (!fresh) { if (stopping) end({ error: 'no-speech' }); return; }
          const phrase = raw && !clarifying() ? fragments.read(raw, weak, now) : { text: raw, uncertain: weak };
          if (!phrase && !stopping) return;
          const text = phrase?.text;
          if (handsFree && !stopping) {
            if (text) finish({ final: [text], ongoing: true, confidence, recognitionMs, uncertain: phrase?.uncertain });
            return;
          }
          if (text || stopping) end(text ? { final: [text], confidence, recognitionMs, uncertain: phrase?.uncertain } : { error: 'no-speech' });
        });
        node = new AudioWorkletNode(context, 'voice-input');
        node.port.onmessage = e => {
          if (done) return;
          if (e.data === 'flushed') decoder.retrieveFinalResult();
          else decoder.acceptWaveformFloat(e.data, context.sampleRate);
        };
        context.createMediaStreamSource(stream).connect(node).connect(context.destination);
        if (!handsFree) timer = window.setTimeout(stop, 10000);
        ready();
      }).catch(error => end({ error: error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' }));
      return { stop, abort: () => end() };
    },
  };
}
