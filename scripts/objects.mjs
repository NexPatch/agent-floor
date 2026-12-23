#!/usr/bin/env node
// Pictures of the objects (packages/agent-objects): the overview for the sign-off, and each
// object by itself as a PNG that is transparent around it.
//
//   npm run objects -- --sheet objects.png [--theme light|dark] [--out <dir>] [--only desk,laptop]
//     [--size 1024] [--accent '#ff571a'] [--language de|en] [--font <Inter.woff2>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { launch } from './chrome.mjs';

const { values: args } = parseArgs({
  options: {
    sheet: { type: 'string' },
    theme: { type: 'string', default: 'light' },
    out: { type: 'string' },
    only: { type: 'string' },
    size: { type: 'string', default: '1024' },
    accent: { type: 'string', default: '#ff571a' },
    language: { type: 'string', default: 'de' },
    font: { type: 'string' },
  },
});
const size = Number(args.size);
if (!(args.out || args.sheet) || !['light', 'dark'].includes(args.theme) || !['de', 'en'].includes(args.language) || !(size >= 64 && size <= 2048)) {
  console.error('usage: objects.mjs --sheet <file.png> [--theme light|dark] [--out <dir>] [--only name,name] [--size 64..2048] [--accent #rrggbb] [--language de|en] [--font <file.woff2>]');
  process.exit(2);
}

const save = (file, data) => {
  const bytes = Buffer.from(data.split(',')[1], 'base64');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  console.log(`${file}: ${(bytes.length / 1024).toFixed(0)} KB`);
};

// The page lives outside the build, so nothing of it ships. It imports the figure package next door.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages');
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const browser = await launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.error(m.text()));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/agent-objects/sheet/index.html`);
  await page.waitForFunction(() => window.__objects, null, { timeout: 60000 });
  const opts = { accent: args.accent, language: args.language };
  if (args.font) {
    await page.evaluate((url) => window.__objects.font(url), `data:font/woff2;base64,${readFileSync(resolve(args.font)).toString('base64')}`);
    opts.font = 'ObjectFont';
  }
  const all = await page.evaluate(() => window.__objects.names);
  const names = args.only?.split(',') ?? all;
  const wrong = names.filter((n) => !all.includes(n));
  if (wrong.length) throw new Error(`unknown object: ${wrong.join(', ')} (known: ${all.join(', ')})`);
  if (args.out) {
    for (const name of names) save(join(resolve(args.out), `${name}.png`), await page.evaluate(([n, o, s]) => window.__objects.single(n, o, s), [name, opts, size]));
  }
  if (args.sheet) save(resolve(args.sheet), await page.evaluate(([o, t]) => window.__objects.sheet(o, t), [opts, args.theme]));
} finally {
  await browser.close();
  await server.close();
}
