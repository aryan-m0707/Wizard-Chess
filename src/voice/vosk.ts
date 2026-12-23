import { Model, type KaldiRecognizer } from 'vosk-browser';
import type { SpeechProvider, SpeechOutcome } from './speech.ts';

// Restrict the acoustic decoder to commands, never to the current legal moves.
// Unknown speech must remain rejectable, including during confirmation.
const files = 'a b c d e f g h alpha bravo charlie delta echo foxtrot golf hotel'.split(' ');
const ranks = 'one two three four five six seven eight'.split(' ');
const pieces = 'pawn knight horse bishop rook queen king n r q k'.split(' ');
const vocabulary = JSON.stringify([
  '[unk]', 'wizard confirm', 'wizard cancel', 'first one', 'second one', 'third one', 'fourth one',
  'short castle', 'long castle', 'castle king side', 'castle queen side', 'check', 'checkmate',
  'castle short', 'castle long', 'king side castle', 'queen side castle', 'promotes to', 'equals',
  'on', 'at', 'the', 'take', 'capture', 'onto', 'file', 'never mind', 'x', 'option', 'number', 'choice',
  'do not', 'no', 'stop', 'what if', 'i will see you at', 'please play', 'move from',
  ...pieces.flatMap(p => ['wizard ' + p, 'move ' + p, 'my ' + p, 'promote to ' + p,
    ...['to', 'from', 'takes', 'captures', 'moves to', 'goes to'].map(j => p + ' ' + j)]),
  ...files.flatMap(f => [...ranks.map(r => f + ' ' + r), 'to ' + f, 'from ' + f,
    'takes ' + f, 'captures ' + f, ...pieces.map(p => p + ' ' + f)]),
]);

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
    listen(_options, ready, finish) {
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
      function end(outcome?: SpeechOutcome) {
        if (done) return;
        done = true;
        clearTimeout(timer);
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
        recognizer.retrieveFinalResult();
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
        const decoder = recognizer = new model.KaldiRecognizer(context.sampleRate, vocabulary);
        decoder.on('error', () => end({ error: 'decoder' }));
        decoder.on('result', msg => {
          if (msg.event !== 'result') return;
          const text = msg.result.text.trim();
          if (text || stopping) end(text ? { final: [text] } : { error: 'no-speech' });
        });
        node = new AudioWorkletNode(context, 'voice-input');
        node.port.onmessage = e => {
          if (!done && !stopping) decoder.acceptWaveformFloat(e.data, context.sampleRate);
        };
        context.createMediaStreamSource(stream).connect(node).connect(context.destination);
        timer = window.setTimeout(stop, 10000);
        ready();
      }).catch(error => end({ error: error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' }));
      return { stop, abort: () => end() };
    },
  };
}
