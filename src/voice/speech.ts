export type SpeechOutcome = {
  final: string[];
  ongoing?: boolean;
  uncertain?: boolean;
  confidence?: number[];
  fileConfidence?: number;
  rankConfidence?: number;
  squareMs?: number;
  recognitionMs?: number;
  endpointMs?: number;
  decodeMs?: number;
} | { error: string };
export interface VoiceStats {
  chunks: number;
  samplesMs: number;
  workerMs: number;
  pending: number;
  lagMs: number;
}
export interface Capture {
  stats?: VoiceStats;
  stop(): void;
  abort(): void;
  pause?(): void;
}
export interface SpeechProvider {
  dispose?(): void;
  releaseInput?(): void;
  supported: boolean;
  local: boolean;
  localStatus?(lang: string): Promise<string>;
  install?(lang: string): Promise<boolean>;
  listen(options: { lang: string; local: boolean; hints?: string[]; handsFree: boolean; chunkSamples?: number; processing?: () => void; waiting?: () => void; clarifying: () => boolean }, ready: () => void,
         finish: (result: SpeechOutcome) => void): Capture;
}

// Only the browser adapter depends on the partially implemented Web Speech API.
interface Recognition {
  lang: string;
  processLocally?: boolean;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  phrases?: unknown[];
  onstart: () => void;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
  pause?(): void;
}

interface RecognizerType {
  install?(options: { langs: string[]; processLocally: boolean }): Promise<boolean>;
  new (): Recognition;
  available?(options: { langs: string[]; processLocally: boolean }): Promise<string>;
}

interface SpeechHost {
  isSecureContext: boolean;
  SpeechRecognition?: RecognizerType;
  webkitSpeechRecognition?: RecognizerType;
  SpeechRecognitionPhrase?: new (text: string, boost: number) => unknown;
}

export function browserSpeech(host: SpeechHost = window): SpeechProvider {
  const Recognizer = host.SpeechRecognition ?? host.webkitSpeechRecognition;
  let busy = false;
  let bias = true;
  return {
    supported: host.isSecureContext && !!Recognizer,
    local: !!Recognizer && 'processLocally' in Recognizer.prototype,
    install: Recognizer?.install
      ? lang => Recognizer.install!({ langs: [lang], processLocally: true }) : undefined,
    localStatus: Recognizer?.available
      ? lang => Recognizer.available!({ langs: [lang], processLocally: true }) : undefined,
    listen({ lang, local, hints = [] }, ready, finish) {
      if (!Recognizer || !this.supported || busy) throw Error('unavailable');
      const mic = new Recognizer();
      mic.lang = lang;
      if (local) {
        if (!this.local) throw Error('local');
        mic.processLocally = true;
        if (!mic.processLocally) throw Error('local');
      }
      mic.continuous = false;
      mic.interimResults = false;
      mic.maxAlternatives = 3;
      const Phrase = host.SpeechRecognitionPhrase;
      if (bias && Phrase && 'phrases' in mic) {
        try {
          mic.phrases = ['wizard', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king',
            'castle', 'kingside', 'queenside', 'takes', 'take', 'captures', 'promote', ...hints].map(word => new Phrase(word, 2));
        } catch { bias = false; }
      }

      let outcome: SpeechOutcome | undefined;
      let ended = false;
      let aborted = false;
      mic.onstart = () => { if (!ended && !aborted) ready(); };
      mic.onresult = ({ results }) => {
        if (ended || aborted) return;
        // Never concatenate separate utterances or consume partial results.
        if (results.length !== 1) { outcome = { error: 'multiple' }; return; }
        if (!results[0].isFinal) return;
        const final = Array.from(results[0], alt => alt.transcript.trim()).slice(0, 3);
        if (outcome) {
          if ('final' in outcome && outcome.final.join('\n') !== final.join('\n')) outcome = { error: 'multiple' };
          return;
        }
        const confidence = Array.from(results[0], alt => alt.confidence).slice(0, 3);
        outcome = !final[0] ? { error: 'no-speech' } : Number.isFinite(confidence[0])
          ? { final, confidence, uncertain: confidence[0] > 0 && confidence[0] < 0.78 } : { final };
      };
      mic.onerror = ({ error }) => {
        if (error === 'phrases-not-supported') bias = false;
        outcome = { error };
      };
      // Keep ownership until the browser disconnects, even after abort().
      mic.onend = () => {
        if (ended) return;
        ended = true;
        busy = false;
        if (!aborted) finish(outcome ?? { error: 'no-speech' });
      };
      busy = true;
      try { mic.start(); } catch (error) { busy = false; throw error; }
      return {
        stop() { if (!ended && !aborted) mic.stop(); },
        abort() {
          if (ended || aborted) return;
          aborted = true;
          mic.abort();
        },
      };
    },
  };
}
