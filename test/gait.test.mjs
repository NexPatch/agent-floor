// The walk (src/world/gait.ts): rounded corners that stay inside the route, speed that builds up
// and runs down, and feet that do not slide. The module is TypeScript without imports, so it is
// compiled here with Vite's transformer, which also runs on Node 20.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithOxc } from 'vite';

const src = await readFile(new URL('../src/world/gait.ts', import.meta.url), 'utf8');
const { code } = await transformWithOxc(src, 'gait.ts', { lang: 'ts' });
const G = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

// A walk like the floor's: along the corridor, through the office door, round the desks to a chair.
const START = { x: -6, z: 4 };
const ROUTE = [[2, 4], [2, 2.6], [0.5, 2.6], [0.5, 0.6]];

/** Shortest distance from a point to the route's straight legs. */
function offRoute(p, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p.x - (ax + t * dx), p.z - (az + t * dz)));
  }
  return best;
}

/** Walk a route the way Character.update does, at 60 frames a second. */
function walk(start, path, cruise) {
  const pos = { ...start };
  let v = 0, t = 0, maxAccel = 0, peak = 0;
  const speeds = [];
  while (path.length && t < 60) {
    const dt = 1 / 60;
    const before = v;
    v = G.nextSpeed(v, G.allowedSpeed(pos, path, cruise), dt);
    maxAccel = Math.max(maxAccel, (v - before) / dt);
    peak = Math.max(peak, v);
    let step = v * dt;
    while (step > 0 && path.length) {
      const p = path[0];
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d <= step || d < 0.005) { pos.x = p.x; pos.z = p.z; step -= d; path.shift(); }
      else { pos.x += ((p.x - pos.x) / d) * step; pos.z += ((p.z - pos.z) / d) * step; step = 0; }
    }
    speeds.push({ v, x: pos.x, z: pos.z });
    t += dt;
  }
  return { pos, t, maxAccel, peak, speeds, arrived: !path.length };
}

test('rounded corners stay close to the route, on its inner side, and end exactly at the goal', () => {
  const path = G.roundRoute(START, ROUTE);
  const last = path.at(-1);
  assert.deepEqual([last.x, last.z, last.vmax], [0.5, 0.6, 0]);
  const pts = [[START.x, START.z], ...ROUTE];
  for (const p of path) assert.ok(offRoute(p, pts) < 0.2, `(${p.x.toFixed(2)}, ${p.z.toFixed(2)}) is ${offRoute(p, pts).toFixed(3)} m off the route`);
  // No point beyond the route's box: a curve never swings outward.
  for (const p of path) assert.ok(p.x >= -6 - 1e-9 && p.x <= 2 + 1e-9 && p.z >= 0.6 - 1e-9 && p.z <= 4 + 1e-9);
});

test('every waypoint of the route is counted once, also points on top of each other', () => {
  const route = [[-6, 4], ...ROUTE, [0.5, 0.6]];
  const path = G.roundRoute(START, route);
  assert.equal(path.reduce((n, p) => n + p.passes, 0), route.length);
  assert.deepEqual(G.roundRoute(START, []), []);
  assert.equal(G.roundRoute(START, [[-6, 4]])[0].passes, 1);
});

test('the walk speeds up and slows down, slows for corners and stops at the goal', () => {
  const path = G.roundRoute(START, ROUTE);
  const r = walk(START, path, 2.2);
  assert.ok(r.arrived, 'reaches the chair');
  assert.ok(r.maxAccel <= G.ACCEL + 1e-6, `accelerates at most ${G.ACCEL} m/s², saw ${r.maxAccel}`);
  assert.ok(r.speeds[0].v < 0.1, 'starts from standing');
  assert.ok(r.peak > 2 && r.peak <= 2.2 + 1e-9, `reaches its pace on the long corridor, peak ${r.peak}`);
  // At the right-angled corner by the door it is clearly slower than its pace.
  const atDoor = r.speeds.filter((s) => Math.hypot(s.x - 2, s.z - 4) < 0.3);
  const slowest = Math.min(...atDoor.map((s) => s.v));
  assert.ok(atDoor.length && slowest < 1.7, `slows for the door: ${slowest.toFixed(2)} m/s`);
  // Arrives slowly: never faster than it can still brake to the chair (the creep at the very end).
  for (const s of r.speeds) {
    const d = Math.hypot(s.x - 0.5, s.z - 0.6);
    if (d > 0 && d < 1) assert.ok(s.v <= Math.sqrt(2 * G.DECEL * d) + 0.2, `${s.v.toFixed(2)} m/s ${d.toFixed(2)} m before the chair`);
  }
  // Braking is gentle too: the speed never falls faster than DECEL allows (+ the creep floor).
  for (let i = 1; i < r.speeds.length; i++) assert.ok(r.speeds[i - 1].v - r.speeds[i].v <= G.DECEL / 60 + 0.02, `brakes hard at ${i}`);
});

/** Where a leg puts its sole, from the hip: forward and down. */
const sole = (g) => ({ ahead: G.THIGH * Math.sin(g.thigh) + G.SHIN * Math.sin(g.thigh - g.knee), down: G.THIGH * Math.cos(g.thigh) + G.SHIN * Math.cos(g.thigh - g.knee) });

test('a foot on the floor stays where it is while the body walks over it', () => {
  for (const v of [1.3, 2.2, 4.2]) {
    const { step, duty } = G.gaitFor(v);
    let first = null;
    // Over the left foot's time on the floor the body moves 2 · duty steps (two per stride).
    for (let k = 0; k <= 48; k++) {
      const phase = (k / 48) * (duty - 1e-4);
      const g = G.legs(phase, step, duty);
      assert.ok(g.l.down);
      const f = sole(g.l);
      const foot = phase * 2 * step + f.ahead;
      first ??= foot;
      assert.ok(Math.abs(foot - first) < 1e-6, `foot slides ${(foot - first).toFixed(4)} m at ${v} m/s`);
      // ... and on the floor: the hip is as high above it as the body is lowered.
      assert.ok(Math.abs(f.down - (G.LEG - g.drop)) < 1e-6, `foot ${(f.down - (G.LEG - g.drop)).toFixed(4)} m off the floor`);
      // The swinging foot is off the floor.
      assert.ok(sole(g.r).down <= G.LEG - g.drop + 1e-9);
    }
  }
});

test('walking keeps a foot on the floor, jogging has a moment in the air', () => {
  const air = (v) => {
    const { step, duty } = G.gaitFor(v);
    let n = 0;
    for (let k = 0; k < 400; k++) {
      const g = G.legs(k / 400, step, duty);
      if (!g.l.down && !g.r.down) n++;
    }
    return n / 400;
  };
  assert.equal(air(1.3), 0);
  assert.ok(air(4.2) > 0.3, `in the air ${air(4.2)} of the stride`);
  // The step grows with the speed, without jumps from walk to jog.
  let prev = G.gaitFor(1);
  for (let v = 1.01; v <= 4.2; v += 0.01) {
    const g = G.gaitFor(v);
    assert.ok(g.step >= prev.step - 1e-9 && g.step - prev.step < 0.01 && Math.abs(g.duty - prev.duty) < 0.01, `jump at ${v.toFixed(2)} m/s`);
    prev = g;
  }
});

test('the legs move without jumps, and the hip bobs only a little', () => {
  const { step } = G.gaitFor(1.9);
  let prev = G.legs(0, step);
  let lo = Infinity, hi = -Infinity;
  for (let k = 1; k <= 400; k++) {
    const g = G.legs(k / 200, step);
    for (const s of ['l', 'r']) {
      assert.ok(Math.abs(g[s].thigh - prev[s].thigh) < 0.06, `thigh jumps at ${k}`);
      assert.ok(Math.abs(g[s].knee - prev[s].knee) < 0.08, `knee jumps at ${k}`);
      assert.ok(g[s].knee >= 0, 'knees bend one way only');
    }
    assert.ok(g.l.down !== g.r.down, 'always one foot on the floor');
    lo = Math.min(lo, g.drop);
    hi = Math.max(hi, g.drop);
    prev = g;
  }
  assert.ok(hi - lo < 0.05, `the hip goes up and down ${(hi - lo).toFixed(3)} m`);
  assert.ok(hi < 0.08, `the hip sinks ${hi.toFixed(3)} m`);
});

test('jogging legs move without jumps too', () => {
  for (const v of [2.3, 3.2, 4.2]) {
    const { step, duty } = G.gaitFor(v);
    let prev = G.legs(0, step, duty);
    for (let k = 1; k <= 800; k++) {
      const g = G.legs(k / 400, step, duty);
      for (const s of ['l', 'r']) {
        assert.ok(Math.abs(g[s].thigh - prev[s].thigh) < 0.06, `thigh jumps at ${k}, ${v} m/s`);
        assert.ok(Math.abs(g[s].knee - prev[s].knee) < 0.08, `knee jumps at ${k}, ${v} m/s`);
      }
      assert.ok(Math.abs(g.drop - prev.drop) < 0.01, `hip jumps at ${k}, ${v} m/s`);
      prev = g;
    }
  }
});
