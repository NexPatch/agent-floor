#!/usr/bin/env node
// The agents' faces from their figures (NexPatch infra plan 050, D359): one picture per agent
// of a manifest (agent-manifest/1: site-nexpatch site/agents/agents.json, showcases
// agents.json), so face, floor and video show one character.
//
//   npm run portraits -- --manifest ../site-nexpatch/site/agents/agents.json \
//     --out ../site-nexpatch/site/agenticos [--only otto,iris] [--accent '#ff571a'] [--sheet faces.png]
//
// Writes <out>/avatar-<slug>.png (512x512, a pastel disc, transparent outside, under 300 KB)
// and, with --sheet, one picture of all faces with their names, for the sign-off (D360).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { launch } from './chrome.mjs';

const MAX_BYTES = 300 * 1024;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'agent-figure');
const { values: args } = parseArgs({
  options: {
    manifest: { type: 'string' },
    out: { type: 'string' },
    only: { type: 'string' },
    accent: { type: 'string', default: '#ff571a' },
    sheet: { type: 'string' },
  },
});
if (!args.manifest || !(args.out || args.sheet)) {
  console.error('usage: portraits.mjs --manifest <agents.json> [--out <dir>] [--only slug,slug] [--accent #rrggbb] [--sheet <file.png>]');
  process.exit(2);
}

const only = args.only?.split(',');
const agents = JSON.parse(readFileSync(resolve(args.manifest), 'utf8')).agents.filter((a) => !only || only.includes(a.slug));
const wrong = [
  ...agents.filter((a) => !a.look).map((a) => `${a.slug}: no look in the manifest`),
  ...agents.filter((a) => !/^[a-z0-9-]{1,64}$/.test(a.slug)).map((a) => `${a.slug}: not a slug`),
  ...(only ?? []).filter((s) => !agents.some((a) => a.slug === s)).map((s) => `${s}: not in the manifest`),
];
if (!agents.length) wrong.push('no agents to draw');
if (wrong.length) {
  console.error(wrong.join('\n'));
  process.exit(1);
}

const save = (file, data) => {
  const bytes = Buffer.from(data.split(',')[1], 'base64');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  console.log(`${file}: ${(bytes.length / 1024).toFixed(0)} KB`);
  return bytes.length;
};

// Port 0: any free one. The page lives outside the build, so nothing of it ships.
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const browser = await launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/portrait/index.html`);
  await page.waitForFunction(() => window.__portraits, null, { timeout: 60000 });
  if (args.out) {
    for (const agent of agents) {
      const data = await page.evaluate(([a, accent]) => window.__portraits.face(a, accent), [agent, args.accent]);
      const size = save(join(resolve(args.out), `avatar-${agent.slug}.png`), data);
      if (size >= MAX_BYTES) throw new Error(`${agent.slug}: ${size} bytes, the limit is ${MAX_BYTES}`);
    }
  }
  if (args.sheet) {
    save(resolve(args.sheet), await page.evaluate(([a, accent]) => window.__portraits.sheet(a, accent), [agents, args.accent]));
  }
} finally {
  await browser.close();
  await server.close();
}
