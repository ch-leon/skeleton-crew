import { defineConfig } from 'vite';

// Keep opt-in studies out of the voyage and the public Pages artifact.
export default defineConfig(({ mode }) => mode === 'ink' ? {
  base: './',
  build: {
    outDir: 'work/ink-preview',
    rollupOptions: { input: { views: 'views.html', shot: 'shot.html' } },
  },
} : { base: '/skeleton-crew/' });
