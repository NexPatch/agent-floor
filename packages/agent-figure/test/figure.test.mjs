import { test } from 'node:test';
import assert from 'node:assert/strict';
// The built module (npm run build:figure), as NexPatch/studio-templates pins it.
import { buildFigure, colourForRole, describeFigure, hash, lookColours, lookFor, lookFromHash, parseLook } from '../dist/agent-figure.js';

// The floor's palette before the package (agent-floor src/world/palette.ts, 0.1.0-nexpatch.5).
const OLD = {
  SHIRTS: ['#5b6475', '#7a6a5d', '#4f5d56', '#8a7f72', '#3f4a5a', '#6e5a63'],
  SKIN: ['#f1c7a5', '#e0ac85', '#c68863', '#9c6644', '#7a4a2e', '#f6d5bd', '#d9a066'],
  HAIR: ['#1f1a17', '#3b2a20', '#6b4423', '#a5682a', '#d9b26f', '#b6b6b6', '#2f2f3a', '#7c2d12'],
  PANTS: ['#2b2a29', '#3b3735', '#4a3f35', '#33363d'],
};

test('an agent without a look is drawn exactly as before', () => {
  for (const id of ['otto', 'rp-agent-5f2c', 'claude-code:abc', 'nova', 'x']) {
    for (const role of ['Lead', 'Backend', 'Agent']) {
      const h = hash(id);
      const look = lookFromHash(id, role);
      const c = lookColours(look, '#ff571a');
      assert.equal(c.skin, OLD.SKIN[h % 7]);
      assert.equal(c.hair, OLD.HAIR[(h >>> 4) % 8]);
      assert.equal(c.trousers, OLD.PANTS[(h >>> 14) % 4]);
      assert.equal(['short', 'bun', 'long', 'curls', 'beanie'].indexOf(look.hair_style), (h >>> 8) % 5);
      assert.equal(look.glasses, ((h >>> 12) & 7) === 0);
      assert.equal(c.outfit, role === 'Lead' ? '#ff571a' : OLD.SHIRTS[hash(role.toLowerCase()) % 6]);
    }
  }
  assert.equal(colourForRole('lead'), 'accent');
});

test('a chosen look wins part by part; unknown names fall back and are reported', () => {
  const chosen = { skin: 'tan', hair: 'dark-brown', hair_style: 'short', glasses: false, outfit: 'hoodie',
    colour: 'navy', trousers: 'charcoal', prop: 'headset', pose: 'seated' };
  assert.deepEqual(lookFor({ id: 'otto', role: 'Agent', look: chosen }), chosen);
  const problems = [];
  const partial = parseLook({ skin: 'green', hair: 'red', shoes: 'red' }, problems);
  assert.deepEqual(partial, { hair: 'red' });
  assert.deepEqual(problems, ['skin: unknown "green"', 'shoes: not a look key']);
  const mixed = lookFor({ id: 'otto', look: { skin: 'green', hair: 'red' } });
  assert.equal(mixed.hair, 'red');
  assert.equal(mixed.skin, lookFromHash('otto').skin);
});

test('every look in the manifests is fully known', async () => {
  // site-nexpatch site/agents/looks.toml names (2026-12-18), as the vocabulary must accept them.
  for (const look of [
    { skin: 'porcelain', hair: 'blue-black', hair_style: 'beanie', glasses: true, outfit: 'blazer', colour: 'accent', trousers: 'ink', prop: 'paintbrush', pose: 'presenting' },
    { skin: 'deep', hair: 'auburn', hair_style: 'curls', glasses: false, outfit: 'shirt', colour: 'sage', trousers: 'brown', prop: 'magnifier', pose: 'standing' },
  ]) {
    const problems = [];
    assert.deepEqual(parseLook(look, problems), look);
    assert.deepEqual(problems, []);
  }
});

test('outfits and worn props change the figure; the description is plain data', () => {
  const base = lookFromHash('otto');
  const n = (o, lead = false) => describeFigure({ ...base, ...o }, { accent: '#ff571a', lead }).parts.length;
  const parts = (o) => JSON.stringify(describeFigure({ ...base, ...o }, { accent: '#ff571a' }).parts);
  // Each outfit has its own details (a shirt its collar and buttons, a hoodie its hood and pocket).
  assert.notEqual(parts({ outfit: 'hoodie' }), parts({ outfit: 'shirt' }));
  assert.notEqual(parts({ outfit: 'blazer' }), parts({ outfit: 'shirt' }));
  assert.notEqual(parts({ outfit: 'blazer' }), parts({ outfit: 'hoodie' }));
  assert.equal(n({ prop: 'headset' }), n({}, true));
  assert.ok(n({ prop: 'headset' }) > n({ prop: 'notebook' }));
  const spec = describeFigure(base, { accent: '#ff571a' });
  assert.deepEqual(JSON.parse(JSON.stringify(spec)), spec);
  for (const p of spec.parts) assert.match(p.colour, /^#[0-9a-f]{6}$/);
});

test('buildFigure stands on the ground with every joint', () => {
  const f = buildFigure(lookFromHash('otto'), { accent: '#ff571a', detail: 2 });
  f.root.updateMatrixWorld(true);
  for (const g of ['torso', 'head', 'eyes', 'armL', 'armR', 'legL', 'legR', 'shinL', 'shinR']) assert.ok(f[g].children.length > 0, g);
  let minY = Infinity;
  f.root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    minY = Math.min(minY, b.min.y);
  });
  assert.ok(Math.abs(minY) < 0.02, `feet at ${minY}`);
});

test('jointed arms are opt-in: same rest pose, elbows and wrists that bend', () => {
  const look = lookFromHash('otto');
  const straight = describeFigure(look, { accent: '#ff571a' });
  assert.ok(!('foreL' in straight.joints), 'the floor keeps its nine joints');
  const box = (f) => {
    const b = { min: Infinity, max: -Infinity };
    f.root.updateMatrixWorld(true);
    for (const o of ['armL', 'foreL', 'handL'].flatMap((g) => f[g]?.children ?? [])) {
      if (!o.isMesh) continue;
      o.geometry.computeBoundingBox();
      const w = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      b.min = Math.min(b.min, w.min.y);
      b.max = Math.max(b.max, w.max.y);
    }
    return b;
  };
  const a = box(buildFigure(look, { accent: '#ff571a' }));
  const f = buildFigure(look, { accent: '#ff571a', arms: 'jointed' });
  const b = box(f);
  assert.ok(Math.abs(a.min - b.min) < 0.02 && Math.abs(a.max - b.max) < 0.02, `${JSON.stringify([a, b])}`);
  const before = f.handL.getWorldPosition(f.root.position.clone()).z;
  f.foreL.rotation.x = Math.PI / 2;
  f.root.updateMatrixWorld(true);
  assert.ok(f.handL.getWorldPosition(f.root.position.clone()).z < before - 0.1, 'bends forward');
});
