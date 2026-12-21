// The seated movements (src/world/fidget.ts): typing in bursts with uneven taps, glances that
// jump and hold, things done now and then. Never a metronome, and the same for the same agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

const F = await loadTs('src/world/fidget.ts');
const DT = 1 / 60;

test('random numbers are the same for the same agent and differ between agents', () => {
  const a = F.random(F.seedOf('leon')), b = F.random(F.seedOf('leon')), c = F.random(F.seedOf('rita'));
  const xs = Array.from({ length: 1000 }, () => a());
  assert.deepEqual(xs.slice(0, 5), Array.from({ length: 5 }, () => b()));
  assert.notDeepEqual(xs.slice(0, 5), Array.from({ length: 5 }, () => c()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(Math.abs(mean - 0.5) < 0.05, `mean ${mean}`);
});

test('typing comes in bursts with pauses, at uneven intervals, with both hands', () => {
  const t = new F.Typist(F.random(F.seedOf('arne')));
  const bursts = [], pauses = [], gaps = [];
  let run = 0, was = t.typing, lastTap = null, prevL = 0, prevR = 0, taps = { l: 0, r: 0 }, mouse = 0;
  for (let i = 0; i < 120 * 60; i++) {
    t.update(DT);
    const time = i * DT;
    run += DT;
    if (t.typing !== was) {
      (was ? bursts : pauses).push(run);
      run = 0;
      was = t.typing;
    }
    if (t.mouse) mouse++;
    assert.ok(t.l >= 0 && t.l <= 1 && t.r >= 0 && t.r <= 1);
    // A tap starts when a hand rises from rest.
    for (const [h, v, p] of [['l', t.l, prevL], ['r', t.r, prevR]]) {
      if (v > 0 && p === 0) {
        taps[h]++;
        if (lastTap !== null) gaps.push(time - lastTap);
        lastTap = time;
      }
    }
    prevL = t.l;
    prevR = t.r;
  }
  assert.ok(bursts.length >= 15 && pauses.length >= 15, `${bursts.length} bursts, ${pauses.length} pauses in two minutes`);
  for (const b of bursts) assert.ok(b >= 1.2 - DT && b <= 4 + 2 * DT, `burst ${b}`);
  for (const p of pauses) assert.ok(p >= 0.4 - DT && p <= 2 + 2 * DT, `pause ${p}`);
  assert.ok(taps.l > 100 && taps.r > 100, `taps ${JSON.stringify(taps)}`);
  assert.ok(mouse > 0, 'the hand goes to the mouse in some pauses');
  // Uneven: the gaps inside bursts spread, unlike a sine wave's.
  const inBurst = gaps.filter((g) => g < 0.25);
  const mean = inBurst.reduce((s, g) => s + g, 0) / inBurst.length;
  const sd = Math.sqrt(inBurst.reduce((s, g) => s + (g - mean) ** 2, 0) / inBurst.length);
  assert.ok(mean > 0.06 && mean < 0.18, `mean gap ${mean.toFixed(3)} s`);
  assert.ok(sd > 0.02, `gaps vary by ${sd.toFixed(3)} s`);
});

test('the hands rest in a pause, once the last tap has ended', () => {
  const t = new F.Typist(F.random(7));
  let paused = 0, checked = 0;
  for (let i = 0; i < 120 * 60; i++) {
    t.update(DT);
    paused = t.typing ? 0 : paused + DT;
    // A tap lasts at most 0.14 s.
    if (paused > 0.15) {
      assert.equal(t.l + t.r, 0);
      checked++;
    }
  }
  assert.ok(checked > 600, 'pauses were seen');
});

test('a glance holds, then jumps to somewhere clearly else, inside its range', () => {
  const g = new F.Glance(F.random(3), -0.5, 0.5, [1.5, 4], 0.25);
  const holds = [];
  let held = 0, v = g.value;
  for (let i = 0; i < 300 * 60; i++) {
    const n = g.update(DT);
    held += DT;
    assert.ok(n >= -0.5 && n <= 0.5);
    if (n !== v) {
      holds.push(held);
      held = 0;
      assert.ok(Math.abs(n - v) >= 0.25 - 1e-9, `a jump of ${Math.abs(n - v).toFixed(3)}`);
      v = n;
    }
  }
  assert.ok(holds.length > 50);
  for (const h of holds.slice(1)) assert.ok(h >= 1.5 - DT && h <= 4 + 2 * DT, `held ${h}`);
});

test('bouts take turns, each a little different', () => {
  const b = new F.Bouts(F.random(11), [1, 1.6], [1, 2.2]);
  const on = [], off = [];
  let run = 0, was = b.on;
  for (let i = 0; i < 120 * 60; i++) {
    b.update(DT);
    run += DT;
    if (b.on !== was) {
      (was ? on : off).push(run);
      run = 0;
      was = b.on;
      assert.ok(b.t < DT + 1e-9, 'a bout starts at 0');
    }
  }
  for (const x of on) assert.ok(x >= 1 - DT && x <= 1.6 + 2 * DT);
  for (const x of off) assert.ok(x >= 1 - DT && x <= 2.2 + 2 * DT);
  assert.ok(new Set(on.map((x) => x.toFixed(2))).size > on.length / 2, 'not all the same length');
});
