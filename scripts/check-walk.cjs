// Checks that walking agents never cross an office's corridor wall away from its door
// (NexPatch plan 027, D186). Six agents join one team 0.4 s apart, so the office is laid out
// again while the first ones still walk; a seventh leaves while others arrive. Every frame,
// every walking or leaving character inside the wall band must be at the door.
//
//   npx electron scripts/check-walk.cjs            # with the fix
//   NOFIX=1 npx electron scripts/check-walk.cjs    # without re-planning, to see the old fault
//
// Needs a running floor (agent-floor start). Exit code 1 when a wall was crossed.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');

const PORT = Number(process.env.AGENT_FLOOR_PORT) || 4317;
const FPS = 60;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 900,
    height: 700,
    show: false,
    webPreferences: {
      offscreen: true,
      backgroundThrottling: false,
      partition: `walk-${Date.now()}`,
      preload: path.join(__dirname, 'vtime-preload.cjs'),
      contextIsolation: false,
      sandbox: false,
    },
  });
  await win.loadURL(`http://127.0.0.1:${PORT}/?stats&rec`);
  const js = (code) => win.webContents.executeJavaScript(code);
  for (let i = 0; i < 30; i++) await js(`__vt.step(${1000 / FPS})`);

  const join = (id, t) =>
    `__store.applyLocal({ type: 'join', agent: '${id}', name: '${id}', team: 'Walk test', status: 'working', ts: Date.now() })`;
  const names = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];
  const plan = names.map((n, i) => [Math.round(i * 0.4 * FPS), join(n)]);
  plan.push([Math.round(1.0 * FPS), `__store.applyLocal({ type: 'leave', agent: 'a1', ts: Date.now() })`]);
  plan.push([Math.round(4.0 * FPS), `__store.applyLocal({ type: 'leave', agent: 'a3', ts: Date.now() })`]);
  plan.sort((a, b) => a[0] - b[0]);

  const probe = `(() => {
    const out = [];
    const room = __floor.layout.get('walk-test');
    if (!room) return out;
    for (const [id, s] of __floor.agents) {
      const c = s.character;
      if (${process.env.NOFIX ? 'true' : 'false'} && !window.__nofix) { Object.getPrototypeOf(c).replan = () => {}; window.__nofix = true; }
      if (c.mode !== 'walking' && c.mode !== 'leaving') continue;
      const p = c.root.position;
      const wall = room.d / 2;
      if (Math.abs(p.z - wall) < 0.2 && Math.abs(p.x - room.doorX) > 0.75)
        out.push(id + ' x=' + p.x.toFixed(2) + ' z=' + p.z.toFixed(2) + ' door=' + room.doorX.toFixed(2) + ' ' + c.mode);
    }
    return out;
  })()`;

  const frames = 14 * FPS;
  const hits = [];
  for (let f = 0; f < frames; f++) {
    while (plan.length && plan[0][0] <= f) await js(plan.shift()[1]);
    await js(`__vt.step(${1000 / FPS})`);
    const bad = await js(probe);
    if (bad.length) hits.push(`${(f / FPS).toFixed(2)}s ${bad.join('; ')}`);
  }
  console.log(hits.length ? `[walk] ${hits.length} frame(s) with a wall crossed:\n  ` + hits.slice(0, 12).join('\n  ') : '[walk] no wall crossed');
  app.exit(hits.length ? 1 : 0);
});
