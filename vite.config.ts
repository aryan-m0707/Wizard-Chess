import { defineConfig } from 'vite';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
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

export default defineConfig({
  plugins: [{ name: 'voice-stream', configureServer: voiceStream, configurePreviewServer: voiceStream }],
  server: {
    port: 5173,
    strictPort: false,
  },
});
