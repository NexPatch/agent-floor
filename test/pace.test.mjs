// The website's story pace (src/hero/pace.ts): one hand-over at a time, nothing lost or reordered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

const P = await loadTs('src/hero/pace.ts');
const msg = (t, text) => ({ t, event: { type: 'message', text } });
const status = (t, id) => ({ t, event: { type: 'status', id } });
const long = 'x'.repeat(80);
const STORY = [status(1, 'join'), msg(1515, long), msg(1519, long), status(1545, 'starts'), status(3465, 'done'), msg(3517, 'Ergebnis'), msg(3525, 'Ergebnis'), status(3886, 'reads')];

test('hand-overs follow one another, each with time to read', () => {
  const { events, duration } = P.paced(STORY, 5000);
  const m = events.filter((e) => e.event.type === 'message');
  for (let i = 1; i < m.length; i++) assert.ok(m[i].t - m[i - 1].t >= P.dwell(m[i - 1].event.text) - 1e-6);
  assert.ok(P.dwell(long) > P.dwell('Ergebnis') && P.dwell('') >= 3000);
  assert.ok(duration >= m.at(-1).t + P.dwell('Ergebnis') + 2500);
});

test('events keep their order and their place between hand-overs', () => {
  const { events } = P.paced(STORY, 5000);
  assert.deepEqual(events.map((e) => e.event), STORY.map((e) => e.event));
  for (let i = 1; i < events.length; i++) assert.ok(events[i].t >= events[i - 1].t, `event ${i} goes back in time`);
  assert.equal(events[0].t, 1);
  // "done" was just before the result, and still is.
  assert.ok(events[5].t - events[4].t < 0.05 * (events[5].t - events[2].t));
});

test('a calm story keeps its own times', () => {
  const calm = [msg(1000, 'a'), status(5000, 's'), msg(9000, 'b')];
  assert.deepEqual(P.paced(calm, 20000), { events: calm, duration: 20000 });
  assert.deepEqual(P.paced([status(1, 'join')], 4000).events, [status(1, 'join')]);
});
