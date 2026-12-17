#!/usr/bin/env node
// The hero's sample story (NexPatch plan 043, D294): the fork's synthetic demo, made-up
// agents, written as a story so the hero, its posters and the budget check have one that
// needs no review. Deterministic (fixed seed).
//
//   node scripts/demo-story.mjs [seconds]     writes hero/public/stories/demo.json
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createScript } from '../shared/demo-script.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seconds = Number(process.argv[2]) || 75;
const script = createScript(43);
const events = [];
let t = 0;
while (t < seconds * 1000) {
  const { wait, events: evs } = script.next();
  for (const ev of evs) events.push({ t, event: { ...ev, world: 'demo' } });
  t += wait;
}
const story = {
  version: 1,
  name: 'demo',
  title: 'A demo floor with made-up agents',
  lang: 'en',
  world: { id: 'demo', name: '' },
  duration: t + 3000,
  events,
};
const out = join(root, 'hero/public/stories/demo.json');
writeFileSync(out, JSON.stringify(story) + '\n');
console.log(`demo story: ${events.length} events, ${(story.duration / 1000).toFixed(0)} s → ${out}`);
