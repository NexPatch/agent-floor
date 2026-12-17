#!/usr/bin/env node
// The hero's budget (NexPatch plan 043, D297), checked on every change.
//
// Sizes from the built files (dist-hero/), counts from the hero itself playing the sample
// story in a headless browser: draw calls, triangles, textures and shader programs come out
// the same on any machine, so this holds in CI without a GPU. Frame times are not checked
// here; they are measured by hand on a laptop and a phone before a hero release.
//
//   npm run build:hero && node scripts/check-budget.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { launch } from './chrome.mjs';
import { serve } from './hero-serve.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist-hero');
const KB = 1024;
export const BUDGET = {
  loaderKB: 15,
  posterKB: 80,
  scriptGzKB: 250,
  officeGzKB: 400,
  draws: 120,
  triangles: 150_000,
  textures: 8,
  programs: 10,
};

const rows = [];
const check = (what, value, limit, unit = '') => rows.push({ what, value, limit, unit, ok: value <= limit });

check('loader.js', +(statSync(join(dist, 'loader.js')).size / KB).toFixed(1), BUDGET.loaderKB, 'KB');
const assets = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js'));
const scriptGz = assets.reduce((n, f) => n + gzipSync(readFileSync(join(dist, 'assets', f))).length, 0);
check('hero script (gzip)', +(scriptGz / KB).toFixed(1), BUDGET.scriptGzKB, 'KB');
for (const f of readdirSync(join(dist, 'office')).filter((f) => f.endsWith('.glb')))
  check(`office ${f} (gzip)`, +(gzipSync(readFileSync(join(dist, 'office', f))).length / KB).toFixed(1), BUDGET.officeGzKB, 'KB');
for (const f of readdirSync(join(dist, 'posters')).filter((f) => f.endsWith('.webp')))
  check(`poster ${f}`, +(statSync(join(dist, 'posters', f)).size / KB).toFixed(1), BUDGET.posterKB, 'KB');

// The scene: the sample story, sampled while it plays; the worst moment counts.
const server = await serve({ '/_floor/': dist });
const browser = await launch();
try {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${server.url}/_floor/?story=demo&theme=${theme}&speed=4`);
    await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 180000, polling: 250 });
    const worst = { draws: 0, triangles: 0, textures: 0, uploaded: 0, programs: 0 };
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(2500);
      const s = await page.evaluate(() => {
        const w = window.__hero.world;
        const i = w.renderer.info;
        // Image textures the scene draws with. The people's batch keeps its matrices in small
        // data textures (three.js BatchedMesh): part of instancing, not pictures; not counted.
        const images = new Set();
        w.scene.traverse((o) => {
          for (const m of [].concat(o.material || [])) for (const k of ['map', 'alphaMap', 'emissiveMap']) if (m[k] && !m[k].isDataTexture) images.add(m[k].uuid);
        });
        return { draws: w.perf.calls, triangles: w.perf.triangles, textures: images.size, uploaded: i.memory.textures, programs: i.programs?.length ?? 0, office: window.__hero.office };
      });
      if (!s.office) errors.push('no office built ahead of time was used');
      for (const k of Object.keys(worst)) worst[k] = Math.max(worst[k], s[k]);
    }
    check(`${theme}: draw calls`, worst.draws, BUDGET.draws);
    check(`${theme}: triangles`, worst.triangles, BUDGET.triangles);
    check(`${theme}: textures`, worst.textures, BUDGET.textures);
    rows.push({ what: `${theme}: (uploaded, with data)`, value: worst.uploaded, limit: '', unit: '', ok: true });
    check(`${theme}: shader programs`, worst.programs, BUDGET.programs);
    for (const e of new Set(errors)) rows.push({ what: `${theme}: error`, value: e, limit: '', unit: '', ok: false });
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

let failed = 0;
for (const r of rows) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'ok  ' : 'OVER'} ${r.what.padEnd(28)} ${String(r.value).padStart(9)}${r.unit} ${r.limit !== '' ? `(at most ${r.limit}${r.unit})` : ''}`);
}
process.exit(failed ? 1 : 0);
