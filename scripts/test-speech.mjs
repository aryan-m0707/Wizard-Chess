import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserSpeech } from '../src/voice/speech.ts';

function fixture() {
  const created = [], outcomes = [];
  let ready = 0;
  class Speech {
    constructor() { created.push(this); }
    get processLocally() { return this.local; }
    set processLocally(value) { this.local = value; }
    phrases = [];
    start() { this.onstart(); }
    abort() { this.aborted = true; }
    stop() { this.stopped = true; }
    emit(isFinal, ...alternatives) {
      const results = alternatives.map(transcript => ({ transcript }));
      results.isFinal = isFinal;
      this.onresult({ results: [results] });
    }
  }
  const host = {
    isSecureContext: true,
    webkitSpeechRecognition: Speech,
    SpeechRecognitionPhrase: class { constructor(text) { this.text = text; } },
  };
  const provider = browserSpeech(host);
  const start = (local = false) => provider.listen({ local, lang: 'en-IN' }, () => ready++, r => outcomes.push(r));
  return { provider, host, start, created, outcomes, ready: () => ready };
}

test('capability detection needs a secure origin and does not open the microphone', () => {
  const { host, created, provider } = fixture();
  assert.ok(provider.supported && provider.local);
  assert.equal(browserSpeech({ isSecureContext: true }).supported, false);
  assert.equal(browserSpeech({ ...host, isSecureContext: false }).supported, false);
  assert.equal(created.length, 0);
});

test('one final only, even with duplicated events, and no concurrent recognizers', () => {
  const { start, created, outcomes, ready } = fixture();
  const capture = start(true);
  const [mic] = created;
  assert.equal(ready(), 1);
  assert.equal(mic.lang, 'en-IN');
  assert.equal(mic.processLocally, true);
  assert.ok(mic.phrases.some(p => p.text === 'knight'));
  assert.throws(() => start());
  mic.emit(false, 'e4');
  capture.stop();
  assert.ok(mic.stopped);
  mic.emit(true, 'Nf3', 'night f three');
  mic.emit(true, 'Nf3', 'night f three');
  assert.deepEqual(outcomes, []);
  mic.onend();
  mic.onend();
  mic.emit(true, 'd4');
  assert.deepEqual(outcomes, [{ final: ['Nf3', 'night f three'] }]);
});

test('interrupted recognition cannot leak results or silently switch to remote processing', () => {
  const { start, created, outcomes, host } = fixture();
  const capture = start(true);
  capture.abort();
  assert.throws(() => start());
  created[0].emit(true, 'e4');
  created[0].onend();
  assert.deepEqual(outcomes, []);
  start(true);
  created[1].onerror({ error: 'language-not-supported' });
  created[1].onend();
  assert.deepEqual(outcomes, [{ error: 'language-not-supported' }]);
  assert.ok(created.every(m => m.local));
  delete host.webkitSpeechRecognition.prototype.processLocally;
  assert.throws(() => browserSpeech(host).listen({ lang: 'en-IN', local: true }, assert.fail, assert.fail));
});

test('competing finals, denials and missing results fail closed, phrase hints recover on retry', () => {
  const { start, created, outcomes } = fixture();
  start();
  created[0].emit(true, 'e4');
  created[0].emit(true, 'a4');
  created[0].onend();
  for (const error of ['not-allowed', 'phrases-not-supported']) {
    start();
    created.at(-1).onerror({ error });
    created.at(-1).onend();
  }
  start();
  assert.deepEqual(created.at(-1).phrases, []);
  created.at(-1).onend();
  assert.deepEqual(outcomes.map(r => r.error), ['multiple','not-allowed','phrases-not-supported','no-speech']);
});
