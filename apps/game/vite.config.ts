import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { kqAssets } from './build/assets-plugin';
import { KQ_BASE } from './build/base';
import { kqFirstPaintBudget } from './build/budget-plugin';
import { kqContent } from './build/content-plugin';
import { kqSecurityHeaders } from './build/headers-plugin';
import { kqServiceWorker } from './build/sw-plugin';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// The API, reached same-origin under /kitchen-quest/api. The proxy strips that prefix, as the game's nginx does in
// production (apps/game/deploy/nginx.conf): the API's routes are at its root (/me, /auth/verify). `ws` carries the voice socket.
const API_PREFIX = `${KQ_BASE}api`;
const api = {
  [API_PREFIX]: {
    target: process.env.KQ_API_ORIGIN ?? 'http://localhost:3000',
    ws: true,
    rewrite: (p: string) => p.slice(API_PREFIX.length) || '/',
  },
};

export default defineConfig({
  // Served under a path on a shared host (build/base.ts): every URL the build writes starts with it.
  base: KQ_BASE,
  plugins: [kqContent({ repoRoot }), kqAssets({ repoRoot }), kqServiceWorker(), kqSecurityHeaders(), kqFirstPaintBudget('index')],
  server: { port: 5173, fs: { allow: [repoRoot] }, proxy: api },
  preview: { proxy: api },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1600, // Phaser alone is ~1.2 MB minified
    rollupOptions: {
      // The service worker is its own entry, served at /kitchen-quest/sw.js: its scope is /kitchen-quest/, never the host.
      input: { index: here('index.html'), verify: here('auth/verify/index.html'), sw: here('src/pwa/sw.ts') },
      output: {
        entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
        // Keep Phaser in its own chunk so game-code changes don't bust its cache.
        manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
      },
    },
  },
});
