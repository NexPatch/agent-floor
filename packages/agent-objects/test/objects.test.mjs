import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Color } from 'three';
// The built module (npm run build:objects).
import { buildObject, CATALOGUE, describeObject, FLOOR_OBJECTS, MAIL_START, OBJECTS, PROGRAMS, TINTED, WORK_START } from '../dist/agent-objects.js';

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
  for (const name of Object.keys(CATALOGUE)) {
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

test("the floor's own things are drawn by the floor, the same every time", () => {
  const meshes = (root) => {
    const out = [];
    root.traverse((o) => o.isMesh && out.push(o));
    return out;
  };
  for (const name of Object.keys(FLOOR_OBJECTS)) {
    assert.ok(!(name in OBJECTS), `${name} is in both lists`);
    const [a, b] = [buildObject(name, { accent }), buildObject(name, { accent })];
    assert.ok(meshes(a.root).length, name);
    const size = (o) => new Box3().setFromObject(o.root).getSize(new Box3().min).toArray().map((n) => n.toFixed(4)).join();
    assert.equal(size(a), size(b), `${name} changes from one picture to the next`);
    a.dispose();
    b.dispose();
  }
});

test("the floor's things in the brand's colour take the caller's accent", () => {
  const { root } = buildObject('reception-desk', { accent });
  const colours = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const c = o.geometry.getAttribute('color');
    for (let i = 0; c && i < c.count; i += 3) colours.push('#' + new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString());
  });
  assert.ok(colours.includes(accent), 'no part in the accent');
});

/** A canvas that notes the letters drawn on it. */
function watchScreen() {
  const shown = [];
  const spy = new Proxy({ canvas: { width: 1600, height: 1000 }, measureText: (s) => ({ width: s.length * 18 }), fillText: (s) => shown.push(s) }, { get: (t, k) => t[k] ?? (() => {}), set: () => true });
  const was = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => spy }) };
  return { shown, restore: () => (globalThis.document = was) };
}

test('a mail plays from its moment alone, and only screens draw again', () => {
  const { shown, restore } = watchScreen();
  const content = { from: 'Miriam Brandt', subject: 'Betreff', time: '08:12', body: ['Guten Tag.'], reply: ['Vielen Dank für Ihre Anfrage.'] };
  const at = (change) => {
    shown.length = 0;
    monitor.redraw({ mail: { content, at: { ...MAIL_START, ...change } } });
    return shown.join('|');
  };
  const monitor = buildObject('monitor', { accent, mail: { content, at: MAIL_START } });
  assert.ok(!at({}).includes('Miriam Brandt'), 'no mail before it arrives');
  assert.ok(at({ arrived: 1 }).includes('Miriam Brandt'));
  const typing = { arrived: 1, opened: 1, draft: 1, typed: 0.5 };
  const half = at(typing);
  assert.ok(half.includes('Vielen Dank') && !half.includes('Ihre Anfrage.'), 'half of the answer');
  assert.ok(!half.includes('Senden'), 'no button while it is typed');
  assert.ok(at({ ...typing, typed: 1, waits: 1 }).includes('Wartet auf Ihr Ja'));
  assert.ok(at({ ...typing, typed: 1, waits: 1, sent: 1 }).includes('Gesendet'));
  assert.equal(at(typing), half, 'the same moment, the same picture');
  buildObject('mug', { accent }).redraw({});
  monitor.dispose();
  restore();
});

test("an agent's work plays from its moment alone: checked line by line, drafted, released", () => {
  const { shown, restore } = watchScreen();
  const content = {
    program: 'Buchhaltung',
    documents: [{ name: 'Zahlungen', detail: '2 vom Konto' }],
    title: 'Zahlungen und Belege',
    columns: ['Zahlung', 'Betrag'],
    rows: [
      { cells: ['Miete', '1.190,00 €'], note: 'Beleg da' },
      { cells: ['Druckerei', '357,00 €'], note: 'Beleg fehlt', open: true },
    ],
    draft: { title: 'Umsatzsteuer', lines: [{ label: 'Umsatzsteuer', value: '380,00 €' }, { label: 'Vorauszahlung', value: '142,50 €' }] },
  };
  const monitor = buildObject('monitor', { accent, work: { content, at: WORK_START } });
  const at = (change) => {
    shown.length = 0;
    monitor.redraw({ work: { content, at: { ...WORK_START, ...change } } });
    return shown.join('|');
  };
  assert.ok(!at({}).includes('Zahlungen'), 'nothing before it comes in');
  const there = { arrived: 1, opened: 1 };
  assert.ok(at(there).includes('Druckerei') && !at(there).includes('Beleg da'), 'the lines are there, not checked');
  const half = at({ ...there, checked: 0.5 });
  assert.ok(half.includes('Beleg da') && !half.includes('Beleg fehlt'), 'only the first line is checked');
  const checked = at({ ...there, checked: 1 });
  assert.ok(checked.includes('Beleg fehlt') && !checked.includes('Entwurf'), 'all checked, no draft yet');
  const typing = at({ ...there, checked: 1, draft: 1, typed: 0.5 });
  assert.ok(typing.includes('380,00 €') && !typing.includes('142,50 €') && !typing.includes('Freigeben'), 'half of the draft, no button');
  const done = { ...there, checked: 1, draft: 1, typed: 1, waits: 1 };
  assert.ok(at(done).includes('Wartet auf Ihr Ja') && at(done).includes('Freigeben'));
  assert.ok(at({ ...done, sent: 1 }).includes('Freigegeben'));
  assert.equal(at({ ...there, checked: 0.5 }), half, 'the same moment, the same picture');

  const makes = (draft, change) => {
    shown.length = 0;
    monitor.redraw({ work: { content: { ...content, draft }, at: { ...done, ...change } } });
    return shown.join('|');
  };
  const dates = { title: 'Zeitstrahl', timeline: [{ date: '15.01.', name: 'Kündigung', source: 'Bl. 12' }, { date: '18.01.', name: 'Zugang', source: 'Bl. 14', open: true }, { date: '08.02.', name: 'Klagefrist', source: '§ 4 KSchG' }] };
  assert.ok(makes(dates, {}).includes('Klagefrist') && !makes(dates, { typed: 0.3 }).includes('Klagefrist'), 'date after date');
  const sums = { title: 'Rechner', calculator: { input: 'Gewinn', from: 40000, to: 100000, cases: [{ name: 'GmbH', rate: 0.14, free: 0 }, { name: 'Einzelunternehmen', rate: 0.14, free: 24500 }] } };
  const begins = makes(sums, { typed: 0.25 });
  assert.ok(begins.includes('40.000 €') && begins.includes('5.600 €') && begins.includes('2.170 €'), 'worked out from the first value');
  const ends = makes(sums, {});
  assert.ok(ends.includes('100.000 €') && ends.includes('14.000 €') && ends.includes('10.570 €'), 'and from the last');
  const passed = makes({ ...content.draft, next: 'Geht an Bernd' }, {});
  assert.ok(passed.includes('Geht an Bernd') && !passed.includes('Freigeben'), 'handed on: no buttons for a person');
  monitor.dispose();
  restore();
});
