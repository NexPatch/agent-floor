// Records marketing videos of the real interface. Nothing is generated: it is
// the actual app, driven by a storyboard and rendered frame by frame on a
// virtual clock (see vtime-preload.cjs), so there are no dropped frames and
// every frame is supersampled before it is encoded.
//
//   STORY=reel    FFMPEG=$(which ffmpeg) npx electron scripts/record.cjs marketing/reel.mp4
//   STORY=trailer FFMPEG=$(which ffmpeg) npx electron scripts/record.cjs marketing/trailer.mp4
//   STORY=showroom EVENTS=events.json FFMPEG=$(which ffmpeg) npx electron scripts/record.cjs marketing/showroom.mp4
//   (LOOKS=showcases.json gives each figure its look from an agent manifest, plan 050)
//
// Needs a running floor (agent-floor start). reel and trailer use the in-browser demo agents;
// showroom plays a real AgenticOS team run (NexPatch plan 025): EVENTS is the timeline the
// infra replay builds (`[[seconds, event], ...]`, stacks/floor/config/replay.py build()).
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

process.on('uncaughtException', (e) => console.error('[record] uncaught', e));

const STORY = process.env.STORY || 'trailer';
const FORMATS = {
  // CSS size, render scale, delivery size. The render size is also kept as a master.
  reel: { cssW: 540, cssH: 960, scale: 4, outW: 1080, outH: 1920 },
  trailer: { cssW: 1920, cssH: 1080, scale: 2, outW: 1920, outH: 1080 },
  showroom: { cssW: 540, cssH: 960, scale: 4, outW: 1080, outH: 1920 },
};
const F = FORMATS[STORY];
if (!F) throw new Error(`Unknown STORY ${STORY}`);
const FPS = Number(process.env.FPS) || 60;
const RW = F.cssW * F.scale;
const RH = F.cssH * F.scale;
const out = path.resolve(process.argv[2] || `marketing/${STORY}.mp4`);
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const PORT = Number(process.env.AGENT_FLOOR_PORT) || 4317;

app.commandLine.appendSwitch('disable-renderer-backgrounding');

// ------------------------------------------------------------------ overlay

const OVERLAY_CSS = `
  .stats, .demo-note, .hint, .mode { display: none !important; }
  #rec { position: fixed; inset: 0; z-index: 50; pointer-events: none; font-family: 'Inter Variable', system-ui, sans-serif; }
  #rec .rc {
    position: absolute; inset: 0; display: grid; place-items: center; text-align: center;
    background: radial-gradient(ellipse at center, rgba(12,15,20,0.55), rgba(12,15,20,0.84));
    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    color: #f4f6f8; opacity: 0; transition: opacity 550ms ease;
  }
  #rec .rc.on { opacity: 1; }
  #rec .rc .inner { padding: 0 24px; transform: translateY(14px) scale(0.985); transition: transform 900ms cubic-bezier(0.22,1,0.36,1); }
  #rec .rc.on .inner { transform: none; }
  #rec .mark { display: inline-grid; grid-template-columns: 34px 34px; gap: 7px; margin-bottom: 34px; }
  #rec .mark i { width: 34px; height: 34px; border-radius: 10px; background: #8a94a6; }
  #rec .mark i:first-child { background: #ff5f2e; }
  #rec h1 { margin: 0; font-size: min(112px, 13vw); line-height: 1.02; letter-spacing: -0.035em; font-weight: 750; }
  #rec .sub { margin-top: 18px; font-size: min(34px, 4.8vw); color: rgba(244,246,248,0.74); letter-spacing: -0.01em; font-weight: 500; line-height: 1.3; }
  #rec .cmd {
    display: inline-block; margin-top: 40px; padding: 18px 30px; border-radius: 999px;
    background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.16);
    font: 600 min(32px, 4.6vw)/1 'JetBrains Mono Variable', ui-monospace, monospace; color: #fff;
  }
  #rec .url { margin-top: 20px; font: 500 min(24px, 3.2vw)/1 'JetBrains Mono Variable', ui-monospace, monospace; color: rgba(244,246,248,0.6); }
  #rec .cap {
    position: absolute; left: 50%; bottom: 120px; transform: translate(-50%, 16px);
    padding: 22px 34px; border-radius: 26px; max-width: 1200px; text-align: center;
    background: rgba(255,255,255,0.9); color: #141821;
    backdrop-filter: blur(16px) saturate(160%); -webkit-backdrop-filter: blur(16px) saturate(160%);
    border: 1px solid rgba(255,255,255,0.8);
    box-shadow: 0 1px 0 rgba(255,255,255,0.6) inset, 0 24px 60px -18px rgba(20,28,44,0.45);
    font-size: 40px; font-weight: 680; letter-spacing: -0.02em; line-height: 1.15;
    opacity: 0; transition: opacity 320ms ease, transform 520ms cubic-bezier(0.22,1,0.36,1);
  }
  #rec .cap.on { opacity: 1; transform: translate(-50%, 0); }
  #rec .cap small { display: block; margin-top: 8px; font-size: 24px; font-weight: 500; color: #586172; letter-spacing: -0.005em; }
  :root[data-theme='dark'] #rec .cap { background: rgba(26,30,38,0.9); color: #eef1f5; border-color: rgba(255,255,255,0.1); }
  :root[data-theme='dark'] #rec .cap small { color: #a3acbb; }
  @media (orientation: portrait) {
    /* Reels / TikTok / Shorts safe zone, in CSS px of a 540x960 frame:
       top 150 (header + 4:5 feed crop), bottom 190 (caption, audio),
       right 70 (like / comment buttons), left 30. */
    .topbar, .teams, .hint { display: none !important; }
    #rec .cap { bottom: auto; top: 168px; left: 30px; right: 70px; width: auto; max-width: none; transform: translateY(-12px);
      padding: 14px 16px; border-radius: 18px; font-size: 22px; }
    #rec .cap.on { transform: none; }
    #rec .rc .inner { max-width: 400px; margin-right: 40px; }
    #rec h1 { font-size: 62px; }
    #rec .sub { font-size: 19px; }
    /* The agent card: compact, centred in the safe area, above the caption zone. */
    .card { left: 30px !important; right: 70px !important; top: auto !important; bottom: 196px !important;
      max-height: 232px !important; width: auto !important; padding: 12px !important; font-size: 13px; }
    .card .history li:nth-child(n+3) { display: none; } .card .links { display: none; }
    #rec .cap small { font-size: 14px; margin-top: 5px; }
    #rec .mark { grid-template-columns: 20px 20px; gap: 5px; margin-bottom: 20px; }
    #rec .mark i { width: 20px; height: 20px; border-radius: 6px; }
    #rec .cmd { padding: 11px 18px; margin-top: 24px; font-size: 17px; }
    #rec .url { font-size: 12px; }
  }
`;

const card = (id, sub, extra = '', title = 'Agent Floor') => `
  <div class="rc" id="${id}"><div class="inner">
    <div class="mark"><i></i><i></i><i></i><i></i></div>
    <h1>${title}</h1>
    <div class="sub">${sub}</div>${extra}
  </div></div>`;

// ------------------------------------------------------------------ storyboards
// Each beat runs when the video clock reaches `at` seconds. The string runs in the page.

const say = (text, sub = '') =>
  `(() => { const c = document.getElementById('cap'); c.classList.remove('on'); setTimeout(() => { c.innerHTML = ${JSON.stringify(text)} + (${JSON.stringify(sub)} ? '<small>' + ${JSON.stringify(sub)} + '</small>' : ''); c.classList.add('on'); }, ${text ? 300 : 0}); })()`;
const hush = `document.getElementById('cap').classList.remove('on')`;
const ev = (o) => `__store.applyLocal(Object.assign(${JSON.stringify(o)}, { ts: Date.now() }))`;
const on = (id) => `document.getElementById('${id}').classList.add('on')`;
// Shown instantly (no fade) for the very first frame.
const show = (id) =>
  `(() => { const c = document.getElementById('${id}'); const els = [c, c.querySelector('.inner')]; els.forEach(e => e.style.transition = 'none'); c.classList.add('on'); c.offsetWidth; els.forEach(e => e.style.transition = ''); })()`;
const off = (id) => `document.getElementById('${id}').classList.remove('on')`;
const night = `window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }))`;
const betweenOffices = (dx, dy, dz) =>
  `(() => { __store.select(null); const a = __floor.rooms.get('checkout-redesign').center, b = __floor.rooms.get('auth-service').center; const t = a.clone().add(b).multiplyScalar(0.5); t.y = 0.8; const p = t.clone(); p.x += ${dx}; p.y += ${dy}; p.z += ${dz}; __floor.flyTo(t, p, null); })()`;
const outro = (sub) =>
  card('outro', sub, '<div class="cmd">npm i -g agent-floor</div><div class="url">github.com/develop212/agent-floor</div>');

// ------------------------------------------------------------------ showroom (a real team run)
// NexPatch plan 025: Leon's sales team answers an inquiry in AgenticOS. The run took 13 minutes;
// ANCHORS map run seconds to video seconds piecewise, so each hand-over gets screen time.

const DE = [
  [/^Result handed back$/, 'Ergebnis zurück'], [/^Updating the plan$/, 'Plan aktualisiert'], [/^Planning$/, 'Plant'],
  [/^Looking through the project$/, 'Sieht ins Projekt'], [/^Reading (.*)$/, 'Liest $1'], [/^Writing (.*)$/, 'Schreibt $1'],
  [/^Working$/, 'Arbeitet'], [/^Done$/, 'Fertig'],
];
const de = (t) => (typeof t === 'string' ? DE.reduce((s, [re, to]) => s.replace(re, to), t) : t);
const ROLES = { Leon: 'Teamleitung', Rita: 'Recherche', Cem: 'CRM', Arne: 'Angebot', Kim: 'Termine', Pia: 'Prüfung' };

function showroomStory() {
  const raw = JSON.parse(fs.readFileSync(path.resolve(process.env.EVENTS || 'events.json'), 'utf8'));
  // The run's input and results (showcases sales/demo/video_results.py): what the cards show.
  const R = JSON.parse(fs.readFileSync(path.resolve(process.env.RESULTS || 'results.json'), 'utf8'));
  const REASON = (R.review && R.review.reason) || '';
  const lead = raw[0][1].agent;
  const names = new Map(raw.filter(([, e]) => e.type === 'join').map(([, e]) => [e.agent, e.name]));
  // One desk per colleague (plan 027, D187): every delegated run of Arne is Arne at his desk.
  const id = (a) => (a ? (names.get(a) || 'agent').toLowerCase() : a);
  const leadEnd = raw[raw.length - 1][0];
  const joins = raw.filter(([, e]) => e.type === 'join' && e.agent !== lead).map(([t, e]) => [t, e.name]);
  const at = (name, n = 1) => joins.filter(([, w]) => w === name)[n - 1][0];
  const piaFirst = raw.find(([, e]) => e.type === 'join' && e.name === 'Pia')[1].agent;
  const piaDone = raw.find(([, e]) => e.agent === piaFirst && e.type === 'status')[0];
  // How the offer came back, as the run's transcript says (showcases sales/demo/video_results.py):
  // refused (Pia said no), note (Pia noticed something, Leon sent it back) or approved.
  const KIND = (R.review && R.review.kind) || 'approved';
  const sentBack = KIND !== 'approved';
  // Run seconds -> video seconds (D188): each wave and Pia's review get their own beat.
  const ANCHORS = sentBack
    ? [[0, 5.0], [at('Rita'), 7.6], [at('Arne'), 13.0], [at('Pia'), 18.0], [piaDone, 21.8],
       [at('Arne', 2), 23.0], [at('Pia', 2), 25.6], [leadEnd, 31.6]]
    : [[0, 5.0], [at('Rita'), 7.6], [at('Arne'), 13.0], [at('Pia'), 18.0], [piaDone, 22.4], [leadEnd, 31.6]];
  const minutes = Math.max(1, Math.round(leadEnd / 60));
  const map = (t) => {
    for (let i = 1; i < ANCHORS.length; i++) {
      const [r0, v0] = ANCHORS[i - 1], [r1, v1] = ANCHORS[i];
      if (t <= r1) return v0 + ((t - r0) / Math.max(r1 - r0, 1e-6)) * (v1 - v0);
    }
    return ANCHORS[ANCHORS.length - 1][1];
  };
  const team = 'Vertrieb';
  const beats = [];
  // The team, seated before the first frame (warm-up).
  const crew = ['Leon', 'Rita', 'Cem', 'Arne', 'Kim', 'Pia'];
  // Each figure's look (NexPatch plan 050, D353): LOOKS names an agent manifest (site-nexpatch
  // site/agents/showcases.json); matched by name in the showroom organization. Without it the
  // floor draws each figure from the hash of its id, as before.
  const looks = new Map();
  if (process.env.LOOKS) {
    const man = JSON.parse(fs.readFileSync(path.resolve(process.env.LOOKS), 'utf8'));
    const org = process.env.LOOKS_ORG || 'NexPatch Showroom';
    for (const a of man.agents || []) if (a.organization === org && a.look) looks.set(a.name, a.look);
    const missing = crew.filter((n) => !looks.has(n));
    if (missing.length) console.warn(`[record] no look for ${missing.join(', ')} in ${process.env.LOOKS}`);
  }
  crew.forEach((n, i) =>
    beats.push([-12 + i * 0.4, ev({ type: 'join', agent: n.toLowerCase(), name: n, role: n === 'Leon' ? 'Lead' : ROLES[n],
      team, status: 'idle', activity: n === 'Leon' ? 'Wartet auf Anfragen' : 'Bereit', ...(looks.has(n) ? { look: looks.get(n) } : {}) })]));
  beats.push([-0.5, ev({ type: 'status', agent: 'leon', status: 'idle', activity: 'Wartet auf Anfragen' })]);
  for (const [t, e] of raw) {
    const who = id(e.agent);
    const v = map(t);
    if (e.agent === lead && e.type === 'join') continue;
    if (e.type === 'join') {
      // A hand-over: a plane from Leon with the brief, then the colleague gets to work.
      const brief = String(e.activity || '').replace(/…$/, '').split(/[.(]/)[0].trim();
      beats.push([v, ev({ type: 'message', agent: 'leon', to: who, text: brief })]);
      beats.push([v + 0.5, ev({ type: 'status', agent: who, status: 'working', activity: brief })]);
      continue;
    }
    if (e.type === 'leave') {
      beats.push([v, ev({ type: 'status', agent: who, status: 'idle', activity: 'Bereit' })]);
      continue;
    }
    const o = { ...e, agent: who, team };
    if (o.to) o.to = id(o.to);
    if (o.activity) o.activity = de(o.activity);
    if (o.text) o.text = de(o.text);
    // Pia's first review answered „FREIGABE: nein" (the customer's name was misspelt); the timeline
    // only knows „done", so her desk shows the refusal she actually wrote.
    if (KIND === 'refused' && e.agent === piaFirst && e.type === 'status') Object.assign(o, { status: 'error', activity: `FREIGABE: nein – ${REASON}` });
    if (KIND === 'refused' && e.agent === piaFirst && e.type === 'message') o.text = `Zurück an Arne: ${REASON}`;
    if (KIND === 'note' && e.agent === piaFirst && e.type === 'status') Object.assign(o, { status: 'waiting', activity: 'Freigabe mit Hinweis' });
    if (KIND === 'note' && e.agent === piaFirst && e.type === 'message') o.text = 'Hinweis: Termine weichen ab';
    beats.push([v, ev(o)]);
  }
  // A slow dolly round the office (D188): the camera's goal moves a little every frame and the
  // floor's critically damped spring follows it, so the move is continuous and never cuts.
  // `up` is the sine of the camera's height angle: 0.67 (about 42°) shows the room from the side,
  // higher looks down over the room's front glass wall, so its frames don't fill the lower third
  // while the team works (take 4 looked through the wall from about 8 s to 19 s).
  // `push` moves the aim (and with it the camera) that far into the room, away from the wall.
  const UP = Number(process.env.CAM_UP) || 0.88;
  const PUSH = Number(process.env.CAM_PUSH) || 3;
  const office = (az, dist, up = 0.67, push = 0) =>
    `(() => { __floor.autoFrame = false; const r = __floor.rooms.get('vertrieb'); if (!r) return; const t = r.center.clone(); t.y = 0.6;` +
    ` const a = ${az} * Math.PI / 180; t.x -= Math.sin(a) * ${push}; t.z -= Math.cos(a) * ${push};` +
    ` const h = ${dist} * ${Math.sqrt(1 - up * up).toFixed(4)}; const p = t.clone();` +
    ` p.x += Math.sin(a) * h; p.z += Math.cos(a) * h; p.y += ${dist} * ${up}; __floor.flyTo(t, p, null); })()`;
  const dolly = (t0, t1, az0, az1, d0, d1, u0 = 0.67, u1 = u0, p0 = 0, p1 = p0) => {
    for (let t = t0; t <= t1 + 1e-6; t += 1 / 30) {
      const k = (t - t0) / (t1 - t0);
      const e = k * k * (3 - 2 * k);
      beats.push([t, office(az0 + (az1 - az0) * e, d0 + (d1 - d0) * e, u0 + (u1 - u0) * e, p0 + (p1 - p0) * e)]);
    }
  };
  const AZ = Number(process.env.CAM_AZ) || 10;
  const WIDE = Number(process.env.CAM_WIDE) || 1.12;
  beats.push([-1.5, office(36, 22)]);
  // The mail (to 5 s) over the side view, then up over the glass wall and into the room while
  // the work is handed out, and the same view to Pia's review.
  dolly(0, 6.5, 38, 34 + AZ, 22, 20 * WIDE, 0.67, UP, 0, PUSH);
  dolly(6.5, 20.4, 34 + AZ, 30 + AZ, 20 * WIDE, 19 * WIDE, UP, UP, PUSH);
  dolly(25.2, 29.4, 34 + AZ, 28 + AZ, 20.5 * WIDE, 19 * WIDE, UP, UP, PUSH);
  beats.push(
    [0, show('title')],
    [2.2, off('title')],
    [2.4, on('mail')],
    [2.6, say('Eine Anfrage kommt rein.', 'Per Mail, ohne Prompt')],
    [5.0, `document.getElementById('mail').classList.add('away')`],
    [5.8, say('Leon verteilt die Arbeit.', 'Rita recherchiert · Cem trägt ins CRM ein')],
    [13.0, say('Angebot und Termine.', 'Arne rechnet · Kim plant')],
    [18.0, say('Pia prüft Angebot und Termine …')],
    [20.6, `__floor.focusAgent('pia')`],
    ...(KIND === 'refused'
      ? [[21.8, say('… und schickt es zurück.', REASON)], [25.6, say('Arne korrigiert. Pia gibt frei.')]]
      : KIND === 'note'
        ? [[21.8, say('… und findet eine Abweichung.', REASON)], [22.9, `__floor.focusAgent('leon')`],
           [23.1, say('Leon schickt es an Arne zurück.')], [25.6, say('Arne korrigiert. Pia prüft nach: Freigabe.')]]
        : [[22.4, say('… und gibt frei.', 'Preise, Gruppen und Termine nachgerechnet')], [25.6, say('Leon schreibt die Antwort.', 'mit Angebot und drei Terminen')]]),
    [29.6, `__floor.focusAgent('leon')`],
    [31.8, hush],
    [32.0, on('res')],
    [32.2, say('Bereit zur Freigabe.', 'Nichts wurde verschickt')],
    [36.2, `document.querySelector('#res .approve').classList.add('press')`],
    [37.4, hush],
    [37.6, on('outro')],
  );
  beats.sort((a, b) => a[0] - b[0]);
  return {
    warmup: 14,
    length: 40,
    url: '/?stats&rec',
    brand: true,
    overlay:
      brandCard('title', 'AgenticOS', 'Eine Anfrage. Sechs Agenten.', 'NexPatch · Agent Floor') +
      mailCard(R.mail) + resultsCard(R) +
      '<div class="cap" id="cap"></div>' +
      brandCard('outro', '0 Anweisungen.<br>1 Ergebnis.', `${minutes} Minuten Teamarbeit in 40 Sekunden`,
        'AgenticOS by NexPatch', 'Beispielfirma und Beispielpreise, alles erfunden'),
    beats,
  };
}

// NexPatch's cards (plan 027, D189): dark like the website, the NX mark, Space Grotesk headline,
// JetBrains Mono eyebrow.
const NX_MARK = fs.readFileSync(path.join(__dirname, '../src/brand/nx-mark.svg'), 'utf8');
const brandCard = (id, title, sub, eyebrow, note = '') => `
  <div class="rc nx" id="${id}"><div class="inner">
    <div class="nx-mark">${NX_MARK}</div>
    <div class="nx-eyebrow">${eyebrow}</div>
    <h1>${title}</h1>
    <div class="sub">${sub}</div>${note ? `<div class="nx-note">${note}</div>` : ''}
  </div></div>`;

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// The input: the inquiry as it arrives, a mail.
const mailCard = (m) => `
  <div class="scene" id="mail"><div class="mailcard">
    <div class="nx-kicker">Posteingang · Vertrieb</div>
    <div class="from"><span class="avatar">${esc(m.from[0])}</span><div><b>${esc(m.from)}</b><span>${esc(m.company)}</span></div><time>${esc(m.time)}</time></div>
    <div class="subject">${esc(m.subject)}</div>
    ${m.body.map((l) => `<p>${esc(l)}</p>`).join('')}
  </div></div>`;

// The results: what the team produced, each card from the run.
const resultsCard = (r) => `
  <div class="scene" id="res"><div class="nxgrid">
    <div class="nxcard offer" style="--d:0ms">
      <div class="nx-kicker">Angebot ${esc(r.offer.no)} <span class="by">Arne</span></div>
      <table>${r.offer.rows.map((row) => `<tr><td>${esc(row[0])}</td><td>${esc(row[1])}</td><td>${esc(row[2])}</td></tr>`).join('')}</table>
      <div class="sum"><span>Netto</span><b>${esc(r.offer.net)}</b></div>
      <div class="sum gross"><span>Brutto</span><b>${esc(r.offer.gross)}</b></div>
      <div class="ok">✓ geprüft von Pia</div>
    </div>
    <div class="nxcard slots" style="--d:350ms">
      <div class="nx-kicker">Termine <span class="by">Kim</span></div>
      ${r.slots.map((t) => `<div class="slot">${esc(t)}</div>`).join('')}
    </div>
    <div class="nxcard crm" style="--d:650ms">
      <div class="nx-kicker">CRM <span class="by">Cem</span></div>
      <b>${esc(r.crm.id)}</b><div>${esc(r.crm.title)}</div><div class="nxtag">${esc(r.crm.phase)}</div>
    </div>
    <div class="nxcard reply" style="--d:950ms">
      <div class="nx-kicker">Antwort-Entwurf <span class="by">Leon</span></div>
      <div class="to">An ${esc(r.reply.to)}</div><div class="subject">${esc(r.reply.subject)}</div>
      ${r.reply.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
      <div class="approve">Freigeben</div>
    </div>
  </div></div>`;

const BRAND_CSS = `
  #rec { font-family: 'Inter Variable', system-ui, sans-serif; }
  #rec .rc.nx { background: #131313; backdrop-filter: none; -webkit-backdrop-filter: none; color: #e5e2e1; }
  #rec .rc.nx .nx-mark { width: 120px; height: 120px; margin: 0 auto 36px; }
  #rec .rc.nx .nx-mark svg { width: 100%; height: 100%; display: block; }
  #rec .rc.nx .nx-eyebrow { font: 500 18px/1 'JetBrains Mono Variable', ui-monospace, monospace; text-transform: uppercase;
    letter-spacing: 0.2em; color: #ad897e; margin-bottom: 26px; }
  #rec .rc.nx h1 { font-family: 'Space Grotesk Variable', 'Inter Variable', sans-serif; font-weight: 700; letter-spacing: -0.03em;
    color: #e5e2e1; font-size: 92px; line-height: 1.02; }
  #rec #outro.rc.nx h1 { font-size: 64px; }
  #rec .rc.nx .sub { color: #e6beb2; font-size: 30px; font-weight: 400; margin-top: 24px; }
  #rec .rc.nx .nx-note { margin-top: 44px; font: 400 17px/1.4 'JetBrains Mono Variable', ui-monospace, monospace; color: #ad897e; }
  #rec .rc.nx .inner::after { content: ''; display: block; width: 96px; height: 2px; margin: 40px auto 0;
    background: linear-gradient(90deg, #ffb59e, #b1c5ff, #c7bfff); }
  #rec .cap { background: rgba(19,19,19,0.88) !important; color: #e5e2e1 !important; border: 1px solid rgba(255,255,255,0.1) !important;
    border-radius: 3px !important; box-shadow: 0 0 30px rgba(255,181,158,0.18) !important;
    font-family: 'Space Grotesk Variable', 'Inter Variable', sans-serif !important; font-weight: 600 !important; letter-spacing: -0.015em !important;
    backdrop-filter: blur(16px) saturate(1.2) !important; }
  #rec .scene { position: absolute; left: 30px; right: 70px; top: 262px; bottom: 196px; display: grid; align-content: center; opacity: 0;
    transition: opacity 500ms ease; }
  #rec .scene.on { opacity: 1; }
  #rec #res { box-shadow: 0 0 0 3000px rgba(19,19,19,0.38); background: rgba(19,19,19,0.38); }
  #rec .nx-kicker { font: 500 11px/1 'JetBrains Mono Variable', ui-monospace, monospace; text-transform: uppercase; letter-spacing: 0.16em;
    color: #ad897e; margin-bottom: 12px; display: flex; justify-content: space-between; }
  #rec .nx-kicker .by { color: #ffb59e; }
  #rec .mailcard { background: #f6f4f3; color: #1c1b1b; border: 1px solid #e5e2e1; border-radius: 3px; padding: 20px 20px 16px;
    box-shadow: 0 24px 60px -20px rgba(19,19,19,0.55); transform: translateY(24px) scale(0.97);
    transition: transform 700ms cubic-bezier(0.22,1,0.36,1), opacity 600ms ease; }
  #rec #mail.on .mailcard { transform: none; }
  #rec #mail.away .mailcard { transform: translate(-40px, 120px) scale(0.12); opacity: 0; transition: transform 800ms cubic-bezier(0.55,0,0.7,0.2), opacity 700ms ease 150ms; }
  #rec .mailcard .nx-kicker { color: #6b5d57; }
  #rec .from { display: grid; grid-template-columns: 34px 1fr auto; gap: 10px; align-items: center; margin-bottom: 12px; }
  #rec .from .avatar { width: 34px; height: 34px; border-radius: 50%; background: #0559d4; color: #fff; display: grid; place-items: center;
    font: 600 15px/1 'Space Grotesk Variable', sans-serif; }
  #rec .from b { display: block; font: 600 15px/1.2 'Inter Variable', sans-serif; }
  #rec .from span { font-size: 12px; color: #6b5d57; }
  #rec .from time { font: 500 11px 'JetBrains Mono Variable', monospace; color: #6b5d57; }
  #rec .mailcard .subject { font: 700 17px/1.25 'Space Grotesk Variable', sans-serif; margin-bottom: 8px; }
  #rec .mailcard p { margin: 0 0 6px; font-size: 13.5px; line-height: 1.45; color: #1c1b1b; }
  #rec #res .nxgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  #rec #res .nxcard { background: rgba(19,19,19,0.92); color: #e5e2e1; border: 1px solid rgba(255,255,255,0.1); border-radius: 3px;
    padding: 12px 12px 11px; font-size: 12px; line-height: 1.35; opacity: 0; transform: translateY(18px);
    transition: opacity 500ms ease var(--d), transform 700ms cubic-bezier(0.22,1,0.36,1) var(--d); }
  #rec #res.on .nxcard { opacity: 1; transform: none; }
  #rec #res .offer, #rec #res .reply { grid-column: 1 / -1; }
  #rec #res table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  #rec #res td { padding: 3px 0; border-bottom: 1px solid rgba(255,255,255,0.06); vertical-align: top; }
  #rec #res td:nth-child(2) { color: #ad897e; padding: 3px 8px; white-space: nowrap; }
  #rec #res td:last-child { text-align: right; font-family: 'JetBrains Mono Variable', monospace; white-space: nowrap; }
  #rec #res .sum { display: flex; justify-content: space-between; margin-top: 6px; font-family: 'JetBrains Mono Variable', monospace; }
  #rec #res .sum.gross { margin-top: 2px; color: #ad897e; }
  #rec #res .sum b { color: #fff; }
  #rec #res .ok { margin-top: 8px; color: #22c55e; font: 600 11.5px 'JetBrains Mono Variable', monospace; }
  #rec #res .slot { padding: 5px 0; border-bottom: 1px solid rgba(255,255,255,0.06); font-family: 'JetBrains Mono Variable', monospace; font-size: 11px; }
  #rec #res .crm b { font-family: 'JetBrains Mono Variable', monospace; color: #fff; }
  #rec #res .nxtag { display: inline-block; margin-top: 6px; padding: 3px 8px; border-radius: 999px; background: rgba(177,197,255,0.15); color: #b1c5ff;
    font: 500 10.5px 'JetBrains Mono Variable', monospace; text-transform: uppercase; letter-spacing: 0.1em; }
  #rec #res .reply .to { color: #ad897e; font-size: 11px; }
  #rec #res .reply .subject { font: 600 13px/1.3 'Space Grotesk Variable', sans-serif; margin: 3px 0 6px; }
  #rec #res .reply p { margin: 0 0 4px; color: #c9c3c1; }
  #rec #res .approve { margin-top: 10px; display: inline-block; padding: 9px 18px; background: #ff571a; color: #fff; border-radius: 2px;
    font: 700 12px/1 'Space Grotesk Variable', sans-serif; text-transform: uppercase; letter-spacing: 0.06em;
    box-shadow: 0 0 15px rgba(255,87,26,0.4); transition: transform 180ms ease, box-shadow 300ms ease; }
  #rec #res .approve.press { transform: scale(0.94); box-shadow: 0 0 30px rgba(255,181,158,0.6); }
  #rec #res .approve.press::after { content: '  ✓'; }
  #rec .cap small { color: #ffb59e !important; font: 500 15px/1.3 'JetBrains Mono Variable', ui-monospace, monospace !important;
    letter-spacing: 0.04em !important; margin-top: 8px !important; }
`;

const STORIES = {
  // 25 seconds, vertical, fast cuts.
  reel: {
    warmup: 9,
    length: 25,
    overlay: card('title', 'Watch your AI agents work.') + '<div class="cap" id="cap"></div>' + outro('Open source. Works with Claude Code, Codex and Cursor.'),
    beats: [
      [0, show('title')],
      [1.5, off('title')],
      [1.6, ev({ type: 'join', agent: 'nova', name: 'Nova', role: 'Lead', team: 'Payments', status: 'thinking', activity: 'Reading the brief' })],
      [1.9, say('Every agent gets a character and a desk.')],
      [2.2, ev({ type: 'join', agent: 'flux', name: 'Flux', role: 'Backend', parent: 'nova', team: 'Payments', status: 'thinking', activity: 'Getting briefed', text: 'Take the refunds API' })],
      [2.8, ev({ type: 'join', agent: 'iris', name: 'Iris', role: 'Tests', parent: 'nova', team: 'Payments', status: 'thinking', activity: 'Getting briefed', text: 'Cover partial refunds' })],
      [5.4, `__floor.focusTeam('checkout-redesign')`],
      [5.5, say('Every team gets its own office.')],
      [6.4, ev({ type: 'message', agent: 'atlas', to: 'probe', text: 'Cover the declined-card path' })],
      [9.0, `__floor.focusAgent('ledger')`],
      [9.0, ev({ type: 'tool', agent: 'ledger', tool: 'Edit', activity: 'Editing orders/service.py' })],
      [9.1, say('See exactly what each one is doing.')],
      [12.6, ev({ type: 'tool', agent: 'pixel', tool: 'Edit', activity: 'Editing CheckoutForm.tsx' })],
      [12.6, `__store.select('pixel')`],
      [12.7, say('Tap anyone for live status.')],
      [16.0, betweenOffices(2, 24, 13)],
      [16.1, say('Watch work fly between teams.')],
      [16.6, ev({ type: 'message', agent: 'relay', to: 'ledger', text: 'New token format is live' })],
      [17.5, ev({ type: 'message', agent: 'warden', to: 'atlas', text: 'Auth is ready for checkout' })],
      [18.4, ev({ type: 'message', agent: 'ledger', to: 'cipher', text: 'Thanks, wiring it up' })],
      [19.4, `${night}; __floor.focusTeam('checkout-redesign')`],
      [19.5, say('Day shift. Night shift.')],
      [20.4, `__floor.controls.autoRotate = true; __floor.controls.autoRotateSpeed = 1.4`],
      [21.8, hush],
      [21.9, on('outro')],
    ],
  },

  // 74 seconds, landscape, the full walkthrough.
  trailer: {
    warmup: 0.5,
    length: 73.7,
    overlay: card('title', 'A live 3D office for your coding agents') + '<div class="cap" id="cap"></div>' + outro('Open source. Runs on your machine.'),
    beats: [
      [0, show('title')],
      [4.2, off('title')],
      [5.2, say('Every coding agent gets a character and a desk.', 'They walk in the moment a session starts.')],
      [12.7, `__floor.focusTeam('checkout-redesign')`],
      [12.7, say('Each team works in its own office.', 'Helpers get briefed with a paper plane and report back the same way.')],
      [20.7, `__floor.focusAgent('ledger')`],
      [20.7, ev({ type: 'tool', agent: 'ledger', tool: 'Edit', activity: 'Editing orders/service.py' })],
      [20.7, say('Their screens show exactly what they are doing.', 'Every tool call, live: edits, tests, searches, shell commands.')],
      [27.7, ev({ type: 'tool', agent: 'pixel', tool: 'Edit', activity: 'Editing CheckoutForm.tsx' })],
      [27.7, `__store.select('pixel')`],
      [27.7, say('Click anyone for live status and history.')],
      [34.7, betweenOffices(9, 17, 15)],
      [34.7, say('Watch work move between teams.', 'Messages fly as paper planes, coloured by the sender’s team.')],
      [35.9, ev({ type: 'message', agent: 'relay', to: 'ledger', text: 'New token format is live' })],
      [38.1, ev({ type: 'message', agent: 'ledger', to: 'probe', text: 'Price includes tax now' })],
      [40.3, ev({ type: 'message', agent: 'warden', to: 'atlas', text: 'Auth is ready for checkout' })],
      [42.9, `__floor.focusTeam('auth-service')`],
      [42.9, ev({ type: 'status', agent: 'warden', status: 'waiting', activity: 'Needs your approval to push' })],
      [42.9, say('And they raise a hand when they need you.')],
      [49.9, `${night}; __floor.frameAll()`],
      [49.9, say('Day shift. Night shift.', 'Desk lamps and monitors glow after dark.')],
      [53.4, `__floor.controls.autoRotate = true; __floor.controls.autoRotateSpeed = 0.6`],
      [57.4, `__floor.controls.autoRotate = false`],
      [57.4, `${hush}; __hud.openSheet()`],
      [57.4, say('Works with Claude Code, Codex, Cursor, or anything that speaks HTTP.')],
      [60.0, `document.querySelector('.tab[data-tab="codex"]').click()`],
      [62.2, `document.querySelector('.tab[data-tab="cursor"]').click()`],
      [64.4, `document.querySelector('.tab[data-tab="http"]').click()`],
      [66.6, `${hush}; __hud.closeSheet()`],
      [67.2, on('outro')],
    ],
  },
};

// ------------------------------------------------------------------ recording

app.whenReady().then(async () => {
  const story = STORY === 'showroom' ? showroomStory() : STORIES[STORY];
  nativeTheme.themeSource = 'light';
  fs.mkdirSync(path.dirname(out), { recursive: true });

  // Off-screen windows ignore the display scale factor, so render at full size and
  // zoom the page: the layout sees a cssW x cssH screen, every device pixel is real.
  const win = new BrowserWindow({
    width: RW,
    height: RH,
    enableLargerThanScreen: true,
    show: false,
    useContentSize: true,
    webPreferences: {
      offscreen: true,
      backgroundThrottling: false,
      partition: `rec-${Date.now()}`,
      zoomFactor: F.scale,
      // The virtual clock has to replace the page's own timers.
      preload: path.join(__dirname, 'vtime-preload.cjs'),
      contextIsolation: false,
      sandbox: false,
    },
  });
  win.webContents.setFrameRate(60);

  // Every frame carries a marker: a 2x2 CSS-px block in the top-left corner whose
  // colour encodes the frame number. A capture is accepted only when the marker
  // matches, so a stale frame can never be encoded. The marker is painted over
  // with its neighbours before encoding.
  let waiter = null;
  win.webContents.on('paint', (_e, _dirty, image) => {
    if (waiter) waiter(image);
  });
  const markerOf = (image) => {
    const px = image.crop({ x: F.scale, y: F.scale, width: 1, height: 1 }).toBitmap(); // BGRA
    return { r: px[2], g: px[1] };
  };
  const want = (n) => ({ r: (n % 64) * 4 + 2, g: (Math.floor(n / 64) % 64) * 4 + 2 });
  const captureFrame = (n) =>
    new Promise((resolve, reject) => {
      const goal = want(n);
      const timer = setTimeout(() => reject(new Error(`frame ${n} never painted`)), 60000);
      waiter = (image) => {
        const m = markerOf(image);
        if (Math.abs(m.r - goal.r) <= 1 && Math.abs(m.g - goal.g) <= 1) {
          waiter = null;
          clearTimeout(timer);
          resolve(image);
        } else {
          if (process.env.DEBUG_MARKER) console.log('[record] marker', n, 'want', goal, 'got', m, image.getSize());
          win.webContents.invalidate();
        }
      };
      win.webContents.invalidate();
    });
  const MARK = 2 * F.scale; // marker size in device pixels
  const hideMarker = (buf) => {
    // Copy the pixels just right of the marker over it, row by row.
    for (let y = 0; y < MARK; y++) {
      const row = y * RW * 4;
      buf.copy(buf, row, row + MARK * 4, row + MARK * 8);
    }
    return buf;
  };

  // One pass, two files: the delivery cut (Lanczos-downscaled, supersampled) and,
  // when the render is bigger, a full-resolution master.
  const master = out.replace(/\.mp4$/, '-master.mp4');
  const x264 = ['-c:v', 'libx264', '-tune', 'animation', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  const hasMaster = RW > F.outW;
  // SNAP=2.5,11,14: render the timeline but only save stills at those times (layout checks).
  const SNAP = (process.env.SNAP || '').split(',').filter(Boolean).map(Number);
  const ff = SNAP.length ? null : spawn(FFMPEG, [
    '-y', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${RW}x${RH}`, '-r', String(FPS), '-i', '-',
    '-filter_complex', hasMaster ? `[0:v]split=2[m][d];[d]scale=${F.outW}:${F.outH}:flags=lanczos[o]` : `[0:v]scale=${F.outW}:${F.outH}:flags=lanczos[o]`,
    '-map', '[o]', ...x264, '-preset', 'veryslow', '-crf', '10', out,
    ...(hasMaster ? ['-map', '[m]', ...x264, '-preset', 'slow', '-crf', '14', master] : []),
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff?.stderr.on('data', (d) => (ffErr = (ffErr + d).slice(-2000)));
  const done = ff ? new Promise((r) => ff.on('close', r)) : Promise.resolve(0);
  const write = (buf) => new Promise((r) => (ff.stdin.write(buf) ? r() : ff.stdin.once('drain', r)));

  await win.loadURL(`http://127.0.0.1:${PORT}${story.url || '/?demo&stats&rec'}`);
  const js = (code) => win.webContents.executeJavaScript(code);
  await win.webContents.insertCSS(OVERLAY_CSS);
  if (story.brand) await win.webContents.insertCSS(BRAND_CSS);
  await js(`(() => { const d = document.createElement('div'); d.id = 'rec'; d.innerHTML = ${JSON.stringify(story.overlay)}; document.body.append(d);
    const m = document.createElement('div'); m.id = 'frame-marker';
    m.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;z-index:2147483647;pointer-events:none;background:rgb(2,2,2)';
    document.body.append(m); })()`);

  // Let the demo settle (agents walk in and sit down) before the video starts.
  if (F.cssH > F.cssW) await js(`__floor.safeArea = { x: 0.8, y: 0.6 }`);
  const dt = 1000 / FPS;
  const beats = [...story.beats];
  const warm = Math.round(story.warmup * FPS);
  for (let i = 0; i < warm; i++) {
    // Beats at t=0 (the title card) go in a few frames early so frame 0 already shows them.
    // Beats before 0 run at their time in the warm-up (a team walking in before the first frame).
    const tw = (i - warm) / FPS;
    while (beats.length && beats[0][0] < 0 && beats[0][0] <= tw) await js(beats.shift()[1]);
    if (i === warm - 3) while (beats.length && beats[0][0] <= 0) await js(beats.shift()[1]);
    await js(`__vt.step(${dt})`);
  }

  const frames = Math.round((Number(process.env.SECONDS) || story.length) * FPS);
  for (let f = 0; f < frames; f++) {
    const t = f / FPS;
    while (beats.length && beats[0][0] <= t + 1e-6) await js(beats.shift()[1]);
    const g = want(f);
    await js(`__vt.step(${dt}); document.getElementById('frame-marker').style.background = 'rgb(${g.r},${g.g},2)'`);
    if (SNAP.length) {
      const hit = SNAP.find((s) => Math.round(s * FPS) === f);
      if (hit === undefined) continue;
      const still = await captureFrame(f);
      const file = out.replace(/\.mp4$/, `-${hit}s.png`);
      fs.writeFileSync(file, still.resize({ width: F.outW, height: F.outH, quality: 'best' }).toPNG());
      console.log('[record] still', file);
      continue;
    }
    const image = await captureFrame(f);
    const size = image.getSize();
    if (size.width !== RW || size.height !== RH) throw new Error(`paint is ${size.width}x${size.height}, expected ${RW}x${RH}`);
    await write(hideMarker(image.toBitmap()));
    if (f % (FPS * 5) === 0) console.log(`[record] ${STORY} ${t.toFixed(1)}s / ${story.length}s`);
  }

  ff?.stdin.end();
  const code = await done;
  if (code !== 0) console.error(ffErr);
  console.log(`[record] wrote ${frames} frames (${story.length}s at ${FPS} fps) to ${out}${hasMaster ? ` and ${master}` : ''}`);
  app.quit();
});
