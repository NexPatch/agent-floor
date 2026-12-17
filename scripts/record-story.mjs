#!/usr/bin/env node
// Records a story for the hero (NexPatch plan 043, D294) from a floor's replay world.
//
// A replay world (`<organization>-replay`, infra stacks/floor replay.py) plays a finished
// team run again and again, starting each loop with a reset. This listens to the world's
// stream, waits for a reset, and writes every event until the next one (or --max seconds)
// as a story: times relative to the start, quiet stretches shortened to --max-gap, pictures
// left out (a story never has a floor's server). Never point it at a live world: a story is
// published, and a person reads it before that (D294).
//
//   node scripts/record-story.mjs --url http://127.0.0.1:4317 --world showroom-replay \
//     --name showroom --title "An inquiry becomes an offer" --lang de > showroom.json
//
// In NexPatch's floor stack it runs inside the floor container (infra stacks/floor README).
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  args[a.slice(2)] = next && !next.startsWith('--') ? (i++, next) : 'true';
}
const url = (args.url || 'http://127.0.0.1:4317').replace(/\/$/, '');
const world = args.world;
if (!world || !/^[a-z0-9-]{1,40}$/.test(world) || !world.endsWith('-replay')) {
  console.error('--world must name a replay world (<organization>-replay): stories are never recorded from a live world');
  process.exit(2);
}
const maxMs = (Number(args.max) || 30 * 60) * 1000;
const maxGap = Number(args['max-gap'] || 4000);
const log = (m) => process.stderr.write(`${m}\n`);

const res = await fetch(`${url}/stream?world=${encodeURIComponent(world)}`, { headers: { accept: 'text/event-stream' } });
if (!res.ok || !res.body) {
  console.error(`${url}/stream: HTTP ${res.status}`);
  process.exit(1);
}

const events = [];
let started = null; // wall clock of the reset that starts the story
let last = 0; // story time of the last event
let lastWall = 0;
let worldName = '';
let done = false;

function onEvent(ev) {
  if (ev.type === 'reset') {
    if (started === null) {
      started = Date.now();
      lastWall = started;
      log(`recording ${world} from its next loop…`);
      return;
    }
    done = true;
    return;
  }
  if (started === null) return;
  const now = Date.now();
  // Quiet stretches are shortened: the hero is a minute or two, not the run's real pace.
  last += Math.min(maxGap, now - lastWall);
  lastWall = now;
  if (ev.worldName) worldName = ev.worldName;
  const { ts, avatar, world: _w, worldName: _n, ...rest } = ev;
  events.push({ t: last, event: rest });
  if (now - started > maxMs) done = true;
}

const decoder = new TextDecoder();
let buf = '';
const reader = res.body.getReader();
while (!done) {
  const { value, done: end } = await reader.read();
  if (end) break;
  buf += decoder.decode(value, { stream: true });
  let i;
  while ((i = buf.indexOf('\n\n')) >= 0) {
    const frame = buf.slice(0, i);
    buf = buf.slice(i + 2);
    const name = /^event: (.+)$/m.exec(frame)?.[1];
    const data = /^data: (.+)$/m.exec(frame)?.[1];
    if (name === 'event' && data) onEvent(JSON.parse(data).event);
    if (done) break;
  }
}
await reader.cancel().catch(() => {});

if (!events.length) {
  console.error('no events recorded');
  process.exit(1);
}
const story = {
  version: 1,
  name: args.name || world.replace(/-replay$/, ''),
  title: args.title || '',
  lang: args.lang || '',
  world: { id: world.replace(/-replay$/, ''), name: worldName.replace(/ \(replay\)$/i, '') },
  duration: last + 4000,
  events,
};
process.stdout.write(JSON.stringify(story, null, 1) + '\n');
log(`${events.length} events, ${(story.duration / 1000).toFixed(0)} s: read it before it is published (D294)`);
