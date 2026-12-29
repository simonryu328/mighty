/// <reference types="vitest" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  base: './',
  // Pre-bundle every Preact entry together so hooks and signals share one Preact instance.
  optimizeDeps: {
    include: ['preact', 'preact/hooks', 'preact/jsx-runtime', 'preact/jsx-dev-runtime', '@preact/signals'],
  },
  resolve: { dedupe: ['preact'] },
  test: { include: ['test/**/*.test.ts'] },
});
