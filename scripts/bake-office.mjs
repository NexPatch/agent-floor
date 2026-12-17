#!/usr/bin/env node
// Builds the hero's offices ahead of time (NexPatch plan 043, D298): for each office in
// OFFICES (src/hero/roster.ts) the app's own code lays it out and builds it in a headless
// browser (hero/bake.html → src/hero/bake.ts), and this writes
//   hero/public/office/<name>.glb, <name>-shadow.webp, <name>.json
// Run it when the world's code changes what the office looks like, and commit the files.
//
//   node scripts/bake-office.mjs [name ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, quantize, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { createServer } from 'vite';
import { launch } from './chrome.mjs';

// Smaller files for the page (D297): shared vertices, quantised attributes, meshopt
// compression (EXT_meshopt_compression; three's own decoder reads it, no new dependency).
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
async function compress(glb) {
  const doc = await io.readBinary(new Uint8Array(glb));
  await doc.transform(weld(), quantize({ quantizeNormal: 8, quantizeColor: 8, quantizePosition: 14 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  return Buffer.from(await io.writeBinary(doc));
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OFFICES = ['4', '8', '4-4', '8-4', '8-8', '4-4-4', '8-4-4'];
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : OFFICES;
const out = join(root, 'hero/public/office');
mkdirSync(out, { recursive: true });

const server = await createServer({ configFile: join(root, 'vite.hero.config.ts'), server: { port: 0, host: '127.0.0.1' }, logLevel: 'warn' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await launch();
let failed = 0;
try {
  for (const name of wanted) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await page.goto(`${url}bake.html`);
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 120000 });
    try {
      const r = await page.evaluate((n) => window.__bake(n), name);
      const glb = await compress(Buffer.from(r.glb, 'base64'));
      writeFileSync(join(out, `${name}.glb`), glb);
      r.meta.raw = r.meta.bytes;
      r.meta.bytes = glb.length;
      if (r.shadow) writeFileSync(join(out, `${name}-shadow.webp`), Buffer.from(r.shadow, 'base64'));
      writeFileSync(join(out, `${name}.json`), JSON.stringify(r.meta, null, 2) + '\n');
      const m = r.meta;
      console.log(`${name}: ${(m.bytes / 1024).toFixed(0)} KB, ${m.draws} meshes, ${m.triangles} triangles, ${m.instances} instances of ${m.pieces} pieces`);
    } catch (e) {
      failed++;
      console.error(`${name}: ${e.message}${problems.length ? `\n  ${problems.join('\n  ')}` : ''}`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
