import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the build works under any GitHub Pages project path.
  base: './',
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
});
