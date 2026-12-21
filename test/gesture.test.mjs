// Hand-overs (src/world/gesture.ts): a throw with a wind-up, a release and a follow-through; a
// catch that reaches before the plane arrives and pulls it in; a nod.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

const G = await loadTs('src/world/gesture.ts');
const DT = 1 / 60;
const frames = (from, to) => Array.from({ length: Math.round((to - from) / DT) + 1 }, (_, i) => from + i * DT);

test('a throw winds up, whips forward through the release, follows through and ends', () => {
  assert.equal(G.throwPose(-0.01), null);
  assert.equal(G.throwPose(G.THROW_END + 0.01), null);
  const poses = frames(0, G.THROW_END).map((t) => [t, G.throwPose(t)]);
  const before = poses.filter(([t]) => t < G.RELEASE - 0.12);
  const back = Math.min(...before.map(([, p]) => p.rx));
  assert.ok(back < -0.4, `the arm goes back first (${back.toFixed(2)})`);
  assert.ok(Math.max(...before.map(([, p]) => p.twist)) > 0.15, 'the shoulders turn with the wind-up');
  // At the release the arm is in its fast forward swing, past its lowest point and rising.
  const r0 = G.throwPose(G.RELEASE - DT), r1 = G.throwPose(G.RELEASE);
  assert.ok(r1.snap && r1.rx > r0.rx && (r1.rx - r0.rx) / DT > 5, `fast at the release: ${((r1.rx - r0.rx) / DT).toFixed(1)} rad/s`);
  const top = Math.max(...poses.map(([, p]) => p.rx));
  assert.ok(top > 1.8, 'the arm ends high in front');
  assert.ok(Math.max(...poses.map(([, p]) => p.lean)) > 0.1, 'the body leans into the throw');
  const end = G.throwPose(G.THROW_END);
  assert.ok(Math.abs(end.lean) < 1e-9 && Math.abs(end.twist) < 1e-9, 'the body is back upright');
});

test('the throw has no jumps, only the whip is fast', () => {
  let prev = G.throwPose(0);
  for (const t of frames(DT, G.THROW_END)) {
    const p = G.throwPose(t);
    const step = Math.abs(p.rx - prev.rx);
    assert.ok(step < (p.snap || prev.snap ? 0.35 : 0.12), `the arm jumps ${step.toFixed(3)} at ${t.toFixed(2)} s`);
    assert.ok(Math.abs(p.twist - prev.twist) < 0.05 && Math.abs(p.lean - prev.lean) < 0.03);
    prev = p;
  }
});

test('a catch reaches before the plane arrives and pulls it in after', () => {
  assert.equal(G.catchPose(G.REACH_BEFORE + 0.01), null);
  assert.equal(G.catchPose(-G.CATCH_END - 0.01), null);
  const atLanding = G.catchPose(0);
  assert.ok(atLanding.rx > 2, 'the hand is up when the plane arrives');
  assert.ok(G.catchPose(G.REACH_BEFORE * 0.5).rx > 1.2, 'and on its way up before');
  const after = G.catchPose(-G.CATCH_END);
  assert.ok(after.rx < atLanding.rx - 0.7 && after.rz > 0, 'then it comes down to the chest');
  let prev = G.catchPose(G.REACH_BEFORE);
  for (const t of frames(-G.CATCH_END, G.REACH_BEFORE).reverse().slice(1)) {
    const p = G.catchPose(t);
    assert.ok(Math.abs(p.rx - prev.rx) < 0.12, `the hand jumps at ${t.toFixed(2)} s before landing`);
    prev = p;
  }
});

test('a nod dips the head and comes back', () => {
  assert.equal(G.nod(-0.01), 0);
  assert.equal(G.nod(0.6), 0);
  assert.equal(G.nod(Infinity), 0);
  const peak = Math.max(...frames(0, 0.55).map(G.nod));
  assert.ok(peak > 0.18 && peak <= 0.22 + 1e-9);
  assert.ok(G.nod(0) < 1e-9 && G.nod(0.55) < 1e-9);
});
