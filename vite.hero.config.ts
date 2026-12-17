import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The hero (NexPatch plan 043): a static build for /_floor/ on every host (D296), relative
// URLs so it works under any path. hero/public/ holds the offices built ahead of time
// (office/), the sample story (stories/demo.json) and its posters. The loader tag is its own
// file with a fixed name, loader.js, because pages link it by that name (D295).
// HERO_BAKE=1 adds hero/bake.html (scripts/bake-office.mjs); it is never shipped.
export default defineConfig({
  root: resolve(import.meta.dirname, 'hero'),
  base: './',
  publicDir: resolve(import.meta.dirname, 'hero/public'),
  server: { fs: { allow: [resolve(import.meta.dirname)] } },
  // The pages in hero/ load the fork's sources as /@floor/… (outside this root). Not /src/:
  // in the image build the repository itself is at /src.
  resolve: { alias: [{ find: /^\/@floor\//, replacement: `${resolve(import.meta.dirname, 'src')}/` }] },
  build: {
    outDir: resolve(import.meta.dirname, 'dist-hero'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'hero/index.html'),
        loader: resolve(import.meta.dirname, 'src/embed/loader.ts'),
        ...(process.env.HERO_BAKE ? { bake: resolve(import.meta.dirname, 'hero/bake.html') } : {}),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'loader' ? 'loader.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
});
