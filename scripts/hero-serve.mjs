// A small static server for the hero's checks (NexPatch plan 043): dist-hero at /_floor/, an
// optional brand kit directory at /_brand/, extra stories at /_floor/stories/. Unknown paths
// are 404, as on the edge.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
};

/** mounts: { '/_floor/': dir, '/_brand/': dir, ... } (longest prefix wins). */
export function serve(mounts) {
  const prefixes = Object.keys(mounts).sort((a, b) => b.length - a.length);
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    // An exact path names a single file ({ '/_floor/brand.json': file }).
    const prefix = mounts[path] && !path.endsWith('/') ? path : prefixes.find((p) => p.endsWith('/') && path.startsWith(p));
    if (!prefix) {
      res.writeHead(404).end();
      return;
    }
    let file = prefix === path ? mounts[path] : join(mounts[prefix], path.slice(prefix.length));
    if (path.endsWith('/')) file = join(file, 'index.html');
    try {
      if (!(await stat(file)).isFile()) throw new Error();
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(await readFile(file));
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })),
  );
}
