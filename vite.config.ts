import { defineConfig } from 'vite';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { ViteDevServer, PreviewServer } from 'vite';

function voiceStream(server: ViteDevServer | PreviewServer) {
  const root = 'moduleGraph' in server ? 'public' : 'dist';
  server.middlewares.use('/voice/india04.tar.gz', (_req, res) => {
    res.setHeader('Content-Type', 'application/octet-stream');
    Readable.from((async function* () {
      for (const i of [0, 1]) yield* createReadStream(root + '/voice/india04-' + i + '.bin');
    })()).on('error', () => res.destroy()).pipe(res);
  });
}

// vosk-browser 0.0.8 embeds its worker as base64. Forward the worker's byte
// counter through its EventTarget instead of fetching a second copy for progress.
function voskWithProgress() {
  const source = readFileSync(createRequire(import.meta.url).resolve('vosk-browser'), 'utf8');
  const worker = /createBase64WorkerFactory\('([^']+)'/.exec(source)?.[1];
  if (!worker) throw Error('Check Vosk worker packaging after dependency update');
  const code = Buffer.from(worker, 'base64').toString();
  const counter = 'bytesWritten=bytesWritten+value.length;';
  if (!code.includes(counter)) throw Error('Check Vosk download progress hook');
  // This pinned wrapper normally calls PartialResult and sends a JSON
  // message for every block. No UI consumes partial text. Retain internal
  // Kaldi segments until the worklet's explicit end-of-utterance request.
  // Each recognizer owns its own buffer, disposed on abort/position change.
  const partial = /let json;\s*if \(recognizer\.recognizer\.AcceptWaveform[\s\S]*?json = recognizer\.recognizer\.PartialResult\(\);[\s\S]*?\};\s*\}/;
  const dispatch = /this\.processAudioChunk\(message\)\s*\.then\(\(result\) => \{\s*ctx\.postMessage\(result\);\s*\}\)/;
  const final = 'const finalResult = recognizer.recognizer.FinalResult();';
  const capacity = 'recognizer.buffSize === size';
  if (!partial.test(code) || !dispatch.test(code) || !code.includes(final) || !code.includes(capacity)) {
    throw Error('Check Vosk endpoint hooks after dependency update');
  }
  const patched = code.replace(counter, counter +
    'self.postMessage({event:"download",bytes:bytesWritten});')
    // Reuse the largest input allocation for pre-roll, blocks and tails.
    // HEAPF32.set copies the incoming view and AcceptWaveform uses its length.
    .replace(capacity, 'recognizer.buffSize >= size')
    .replace(dispatch, 'this.processAudioChunk(message)')
    .replace(partial, `
      const start = performance.now();
      if (recognizer.recognizer.AcceptWaveform(recognizer.buffAddr, data.length)) {
        const part = JSON.parse(recognizer.recognizer.Result());
        if (part.text) (recognizer.segments ||= []).push(part);
      }
      recognizer.decodeMs = (recognizer.decodeMs || 0) + performance.now() - start;
    `)
    .replace(final, `
      const start = performance.now();
      const tail = JSON.parse(recognizer.recognizer.FinalResult());
      const parts = recognizer.segments || [];
      if (tail.text) parts.push(tail);
      const finalResult = JSON.stringify({
        text: parts.map(p => p.text).join(' '),
        result: parts.flatMap(p => p.result || []),
        workerMs: (recognizer.decodeMs || 0) + performance.now() - start
      });
      recognizer.segments = undefined;
      recognizer.decodeMs = 0;
    `);
  return 'const exports = {}, module = {exports};\n' +
    source.replace(worker, Buffer.from(patched).toString('base64')) + '\nexport const Model = exports.Model;';
}

export default defineConfig({
  optimizeDeps: { exclude: ['vosk-browser'] },
  plugins: [{ name: 'voice-stream', enforce: 'pre', configureServer: voiceStream, configurePreviewServer: voiceStream,
    resolveId(id) { if (id === 'vosk-browser') return '\0vosk-progress.js'; },
    load(id) { if (id === '\0vosk-progress.js') return voskWithProgress(); },
  }],
  server: {
    port: 5173,
    strictPort: false,
  },
});
