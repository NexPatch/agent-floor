// Loads one of the floor's plain-math TypeScript modules (no imports) in Node: compiled with
// Vite's transformer, which also runs on Node 20.
import { readFile } from 'node:fs/promises';
import { transformWithOxc } from 'vite';

export async function loadTs(rel) {
  const url = new URL(`../${rel}`, import.meta.url);
  const { code } = await transformWithOxc(await readFile(url, 'utf8'), url.pathname, { lang: 'ts' });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
