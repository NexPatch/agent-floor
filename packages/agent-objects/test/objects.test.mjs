import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
// The built module (npm run build:objects).
import { buildObject, describeObject, OBJECTS, PROGRAMS, TINTED } from '../dist/agent-objects.js';

const accent = '#123456';
const names = Object.keys(OBJECTS);

// A screen is drawn on a canvas; Node has none, so its drawing does nothing here.
const context = new Proxy({ canvas: { width: 1600, height: 1000 }, measureText: () => ({ width: 1 }) }, { get: (t, k) => t[k] ?? (() => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => context }) };

test('every object is described with parts in known groups and valid numbers', () => {
  for (const name of names) {
    const spec = describeObject(name, { accent });
    assert.ok(spec.parts.length, name);
    for (const p of [...spec.parts, ...spec.screens]) {
      assert.ok(!p.group || spec.groups[p.group], `${name}: group ${p.group}`);
      assert.ok(p.at.every(Number.isFinite), name);
    }
    for (const p of spec.parts) assert.match(p.colour, /^#[0-9a-f]{6}$/, name);
  }
});

test('what is not worn stands on the ground', () => {
  for (const name of names) {
    const { root, spec, dispose } = buildObject(name, { accent });
    const { min } = new Box3().setFromObject(root);
    if (!spec.worn) assert.ok(Math.abs(min.y) < 0.005, `${name} starts at ${min.y}`);
    dispose();
  }
});

test('a screen shows the program it is given', () => {
  for (const name of ['monitor', 'laptop', 'mail-screen', 'calendar-screen'])
    for (const program of PROGRAMS) assert.equal(describeObject(name, { accent, program }).screens[0].program, program);
  assert.equal(describeObject('mail-screen', { accent }).screens[0].program, 'mail');
});

test('held things have a grip, and the accent comes from the caller', () => {
  for (const name of ['briefcase', 'magnifier']) assert.equal(describeObject(name, { accent }).grip.length, 3);
  for (const name of ['headset', 'letter-tray']) assert.ok(describeObject(name, { accent }).parts.some((p) => p.colour === accent), name);
});

test('a colour by name changes the objects that come in colours, and only those', () => {
  const same = (a, b) => JSON.stringify(a.parts) === JSON.stringify(b.parts);
  for (const name of names) {
    const [own, navy, orange] = [undefined, 'navy', 'accent'].map((colour) => describeObject(name, { accent, colour }));
    assert.equal(same(own, navy), !TINTED.includes(name), name);
    if (TINTED.includes(name)) assert.ok(orange.parts.some((p) => p.colour === accent), name);
  }
});
