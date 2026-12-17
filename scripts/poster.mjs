#!/usr/bin/env node
// The posters of a story (NexPatch plan 043, D295): what <nexpatch-floor> shows at once, and
// for good on devices that keep it. One per theme, the story at a moment (default 60 %), with
// everyone at their desk, in the installation's brand: pass the brand kit (a directory with
// tokens.css, fonts.css, icon.svg, logo.svg, logo-dark.svg) and, if it has one, its brand.json
// for the hero. Without them NexPatch's fallback look is used.
//
//   node scripts/poster.mjs --story stories/showroom.json --out posters/ \
//     [--kit path/to/_brand] [--brand path/to/brand.json] [--at 0.6] [--size 1280x720]
//
// Writes <out>/<story>-light.webp and <story>-dark.webp (transparent, under 80 KB, D297).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './chrome.mjs';
import { serve } from './hero-serve.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) args[a.slice(2)] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : 'true';
}
if (!args.story || !args.out) {
  console.error('usage: poster.mjs --story <file.json> --out <dir> [--kit <dir>] [--brand <brand.json>] [--at 0.6] [--size 1280x720]');
  process.exit(2);
}
const storyFile = resolve(args.story);
const name = JSON.parse(readFileSync(storyFile, 'utf8')).name || basename(storyFile, '.json');
const [w, h] = (args.size || '1280x720').split('x').map(Number);
const at = Math.min(1, Math.max(0, Number(args.at ?? 0.6)));
mkdirSync(resolve(args.out), { recursive: true });

const mounts = { '/_floor/': join(root, 'dist-hero'), [`/_floor/stories/${name}.json`]: storyFile };
if (args.kit) mounts['/_brand/'] = resolve(args.kit);
if (args.brand) mounts['/_floor/brand.json'] = resolve(args.brand);
const server = await serve(mounts);
const browser = await launch();
try {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.goto(`${server.url}/_floor/?story=${encodeURIComponent(name)}&theme=${theme}`);
    await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 180000, polling: 250 });
    const data = await page.evaluate((f) => window.__hero.poster(f), at);
    const file = join(resolve(args.out), `${name}-${theme}.webp`);
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    writeFileSync(file, bytes);
    console.log(`${file}: ${(bytes.length / 1024).toFixed(0)} KB`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
