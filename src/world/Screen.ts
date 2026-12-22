import { Color, MeshBasicMaterial } from 'three';
import type { Agent, Status } from '../../shared/protocol';
import { statusColors, statusLabel } from './palette';
import { BRAND, drawMark } from '../brand';
import { t } from '../i18n';
import { DISPLAY_FONT, fit, makeCanvas, MONO_FONT, roundRect, UI_FONT, wrap } from './text';
import { REC } from './quality';
import { defineMaterial, materialFactory } from './kit';

const RES = REC ? 2 : 1;

const W = 512;
const H = 320;

// Syntax-ish colours for the fake code scroll. Muted so the activity text leads.
// In the brand kit's three soft colours (BRAND.glows), read on first use: brand.json is
// loaded by then. No company's colours here (NexPatch/infra plan 061, D445).
let code: string[] | null = null;
function codeColours() {
  if (!code) {
    const [a, b, d] = BRAND.glows.map(onDark);
    code = [a, b, d, TEXT, mix(a, INK, 0.35), mix(TEXT, INK, 0.6), mix(a, TEXT, 0.5)];
  }
  return code;
}
const mix = (a: string, b: string, k: number) => '#' + new Color(a).lerp(new Color(b), k).getHexString();
/** A soft colour light enough to read on a dark screen: some kits' dark glows are too dim. */
function onDark(v: string) {
  const { r, g, b } = new Color(v);
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return light >= 0.3 ? v : mix(v, '#ffffff', (0.3 - light) / (1 - light));
}
// Screens are dark in both themes: the guide's dark surfaces.
const INK = '#131313';
const BAR = '#201f1f';
const TEXT = '#e5e2e1';

/**
 * The monitor on each desk. Draws the agent's live state into a canvas texture.
 * Only redraws when something visible changes, or on a slow tick while working.
 */
export class Screen {
  readonly texture;
  private ctx;
  private key = '';
  private scroll = 0;
  private seed: number;
  private lastTick = 0;

  constructor(seed: number) {
    const { ctx, texture } = makeCanvas(W * RES, H * RES);
    // Draw in the same 512x320 units at any resolution.
    ctx.scale(RES, RES);
    this.ctx = ctx;
    this.texture = texture;
    this.seed = seed;
  }

  update(agent: Agent, time: number, dark: boolean) {
    const animated = agent.status === 'working' || agent.status === 'thinking';
    const key = `${agent.status}|${agent.tool}|${agent.activity}|${dark}`;
    if (key === this.key && !(animated && time - this.lastTick > 0.14)) return;
    this.key = key;
    this.lastTick = time;
    if (agent.status === 'working') this.scroll += 1;
    this.draw(agent, time);
  }

  private draw(agent: Agent, time: number) {
    const c = this.ctx;
    const status: Status = agent.status;
    const color = statusColors('dark')[status];

    c.fillStyle = status === 'error' ? '#2a1413' : status === 'waiting' ? '#2a1f0b' : INK;
    c.fillRect(0, 0, W, H);

    if (status === 'idle' || status === 'offline' || status === 'done') {
      this.drawRest(status, color, time);
      this.texture.needsUpdate = true;
      return;
    }

    // Title bar: tool + status
    c.fillStyle = BAR;
    c.fillRect(0, 0, W, 54);
    c.fillStyle = color;
    roundRect(c, 20, 17, 20, 20, 2);
    c.fill();
    c.font = `600 24px ${UI_FONT()}`;
    c.fillStyle = TEXT;
    c.textBaseline = 'middle';
    c.fillText(fit(c, agent.tool || statusLabel(status), 300), 54, 28);
    c.font = `500 18px ${MONO_FONT()}`;
    c.fillStyle = color;
    c.textAlign = 'right';
    c.fillText(statusLabel(status).toUpperCase(), W - 20, 28);
    c.textAlign = 'left';

    // Activity, large
    c.font = `500 27px ${UI_FONT()}`;
    c.fillStyle = TEXT;
    const lines = wrap(c, agent.activity || '', W - 40, 2);
    lines.forEach((l, i) => c.fillText(l, 20, 90 + i * 34));

    // Body: code scroll while working, pulsing dots while thinking, banner when waiting/error
    const top = 90 + lines.length * 34 + 8;
    if (status === 'working') {
      this.drawCode(top);
    } else if (status === 'thinking') {
      for (let i = 0; i < 3; i++) {
        const a = 0.35 + 0.65 * Math.max(0, Math.sin(time * 4 - i * 0.7));
        c.globalAlpha = a;
        c.fillStyle = color;
        c.beginPath();
        c.arc(W / 2 - 34 + i * 34, top + (H - top) / 2, 10, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    } else {
      c.fillStyle = color;
      c.font = `700 30px ${UI_FONT()}`;
      c.textAlign = 'center';
      c.fillText(status === 'waiting' ? t('screen.waiting') : t('screen.error'), W / 2, top + (H - top) / 2);
      c.textAlign = 'left';
    }
    this.texture.needsUpdate = true;
  }

  private drawCode(top: number) {
    const c = this.ctx;
    const lineH = 20;
    const rows = Math.floor((H - top - 10) / lineH);
    for (let r = 0; r < rows; r++) {
      const n = r + this.scroll;
      let x = 20 + ((n * 7 + this.seed) % 4) * 18;
      const pieces = 1 + ((n * 13 + this.seed) % 4);
      for (let p = 0; p < pieces; p++) {
        const w = 24 + ((n * 31 + p * 17 + this.seed) % 90);
        if (x + w > W - 20) break;
        c.fillStyle = codeColours()[(n * 5 + p * 3 + this.seed) % codeColours().length];
        c.globalAlpha = 0.85;
        roundRect(c, x, top + r * lineH + 4, w, 10, 2);
        c.fill();
        x += w + 10;
      }
    }
    c.globalAlpha = 1;
    // Caret
    c.fillStyle = TEXT;
    c.fillRect(20, top + rows * lineH - 6, 10, 16);
  }

  private drawRest(status: Status, color: string, time: number) {
    const c = this.ctx;
    // Calm screensaver: a soft glow that drifts slowly.
    const gx = W / 2 + Math.sin(time * 0.3 + this.seed) * 90;
    const g = c.createRadialGradient(gx, H / 2, 10, gx, H / 2, 260);
    g.addColorStop(0, status === 'done' ? 'rgba(34,197,94,0.24)' : `${codeColours()[0]}1a`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // The mark, quietly, above the state (plan 028, D195).
    c.globalAlpha = status === 'offline' ? 0.45 : 0.85;
    drawMark(c, W / 2 - 28, H / 2 - 104, 56);
    c.globalAlpha = 1;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.font = `600 36px ${DISPLAY_FONT()}`;
    c.fillText(status === 'done' ? t('screen.done') : status === 'offline' ? t('screen.offline') : t('screen.idle'), W / 2, H / 2 + 6);
    c.font = `500 20px ${MONO_FONT()}`;
    c.fillStyle = 'rgba(229,226,225,0.55)';
    c.fillText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), W / 2, H / 2 + 50);
    c.textAlign = 'left';
  }

  dispose() {
    this.texture.dispose();
  }
}

// ---------------------------------------------------------------- side monitors
// Second screens show something static: docs, a terminal, a PR, a chart.
const sideCache: MeshBasicMaterial[] = [];

materialFactory('screen:side:', (rest) => sideScreenMaterial(Number(rest)));

export function sideScreenMaterial(i: number) {
  const k = i % 4;
  if (sideCache[k]) return sideCache[k];
  const { ctx, texture } = makeCanvas(256, 160);
  if (k === 0) {
    // Docs page
    ctx.fillStyle = '#f6f4f3';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#1c1b1b';
    ctx.fillRect(16, 16, 120, 12);
    ctx.fillStyle = '#d9d1cb';
    for (let y = 40; y < 150; y += 12) ctx.fillRect(16, y, 140 + ((y * 7) % 80), 5);
    ctx.fillStyle = BRAND.accent;
    ctx.fillRect(16, 100, 60, 5);
  } else if (k === 1) {
    // Terminal
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, 256, 160);
    ctx.font = `600 13px ${MONO_FONT()}`;
    const lines = ['$ npm test', '  ✓ cart totals', '  ✓ checkout flow', '  ✓ refunds', 'Tests 48 passed', '$ git push', '$ _'];
    lines.forEach((l, i) => {
      ctx.fillStyle = l.startsWith('$') ? codeColours()[0] : l.includes('✓') ? '#22c55e' : TEXT;
      ctx.fillText(l, 12, 22 + i * 19);
    });
  } else if (k === 2) {
    // Pull request diff
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, 256, 160);
    for (let y = 10; y < 160; y += 11) {
      const add = (y * 13) % 5 === 0;
      const del = (y * 7) % 6 === 0;
      ctx.fillStyle = add ? 'rgba(46,160,67,0.35)' : del ? 'rgba(248,81,73,0.3)' : 'transparent';
      ctx.fillRect(0, y - 2, 256, 10);
      ctx.fillStyle = add ? '#86efac' : del ? '#ffb4ab' : '#ad897e';
      ctx.fillRect(14, y, 40 + ((y * 17) % 150), 5);
    }
  } else {
    // A metrics chart
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#e5e2e1';
    for (let y = 30; y < 150; y += 30) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(240, y);
      ctx.stroke();
    }
    ctx.strokeStyle = BRAND.secondary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 16; x <= 240; x += 16) ctx.lineTo(x, 120 - Math.sin(x / 30) * 30 - x / 6);
    ctx.stroke();
  }
  texture.needsUpdate = true;
  sideCache[k] = defineMaterial(`screen:side:${k}`, new MeshBasicMaterial({ map: texture, toneMapped: false }));
  return sideCache[k];
}
