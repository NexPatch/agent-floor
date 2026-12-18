// The figure package as one ES module for pinning (NexPatch/studio-templates): three stays external.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    target: 'es2022',
    lib: { entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)), formats: ['es'], fileName: () => 'agent-figure.js' },
    rollupOptions: { external: (id) => id === 'three' || id.startsWith('three/') },
  },
});
