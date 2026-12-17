#!/usr/bin/env node
// No colour values in the floor's interface code (NexPatch plan 043, D300).
//
// The interface (CSS, the HUD, the hero's page) takes every colour from the brand kit's
// --np-* tokens, the generated fallback (src/brand/fallback.*) or BRAND (brand.ts, the
// installation's brand.json). The 3D world's materials (src/world/) are not interface and
// may name their own colours (wood, skin, plants). `transparent` and `currentColor` are fine.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const scope = ['src/styles.css', 'src/main.ts', 'src/ui', 'src/hero', 'src/embed', 'hero/index.html', 'index.html'];
const literal = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]/gi;
const allowed = /theme-color/; // <meta name="theme-color"> needs a literal; brand.ts sets it at run time.

function files(path) {
  const abs = join(root, path);
  let st;
  try {
    st = statSync(abs);
  } catch {
    return [];
  }
  if (st.isFile()) return [abs];
  return readdirSync(abs).flatMap((f) => files(join(path, f)));
}

let found = 0;
for (const file of scope.flatMap(files)) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const code = line.replace(/\/\*.*?\*\/|\/\/.*$/g, '');
    if (allowed.test(code)) return;
    for (const m of code.matchAll(literal)) {
      // `#id` at the start of a selector, `a#b` and `url(x#y)` are not colours.
      if (m[0].startsWith('#') && !/[:\s,('"`=]$/.test(code.slice(0, m.index))) continue;
      console.error(`${relative(root, file)}:${i + 1}: colour value ${m[0]} (use a --np-* token or BRAND)`);
      found++;
    }
  });
}
if (found) {
  console.error(`${found} colour value(s) in interface code (plan 043, D300)`);
  process.exit(1);
}
console.log('no colour values in interface code');
