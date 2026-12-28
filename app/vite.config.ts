import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/** Puts the tables for the Cross page on the website. The desktop app has them next to the program instead. */
const tables = (): Plugin => ({
  name: 'tables',
  apply: () => !process.env.TAURI_ENV_PLATFORM,
  generateBundle() {
    for (const name of ['cross', 'xcross']) this.emitFile({ type: 'asset', fileName: `tables/${name}.tbl`, source: readFileSync(`tables/${name}.tbl`) });
  },
  configureServer(server) {
    server.middlewares.use('/tables', (request, reply, next) => {
      if (/^\/x?cross\.tbl$/.test(request.url ?? '')) reply.end(readFileSync(`tables${request.url}`));
      else next();
    });
  },
});

/** Only for the website: nothing from other websites can be loaded or reached, and a phone shows the whole page instead of a corner. */
const website = (): Plugin => ({
  name: 'website',
  apply: (_, { command }) => command === 'build' && !process.env.TAURI_ENV_PLATFORM,
  transformIndexHtml: () => [
    { tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'" } },
    { tag: 'noscript', injectTo: 'body', children: 'CubeForge needs JavaScript.' },
  ],
});

export default defineConfig({
  plugins: [react(), tables(), website()],
  // Relative paths, so the same build works in the app and in a GitHub Pages subfolder.
  base: './',
  // From package.json, the only place it's written.
  define: { __VERSION__: JSON.stringify(version) },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: 'es2022' },
});
