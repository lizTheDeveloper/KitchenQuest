import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { kqAssets } from './build/assets-plugin';
import { KQ_BASE } from './build/base';
import { kqContent } from './build/content-plugin';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  // Unit tests may import the real compiled content through `virtual:kq-content`.
  plugins: [kqContent({ repoRoot }), kqAssets({ repoRoot })],
  // The same base as the build, so `import.meta.env.BASE_URL` is '/kitchen-quest/' in unit tests too.
  test: { include: ['src/**/*.test.ts', 'build/**/*.test.ts'], env: { BASE_URL: KQ_BASE } },
});
