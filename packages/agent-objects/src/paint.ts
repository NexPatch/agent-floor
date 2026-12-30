/** What the moving programs share (mail.ts, work.ts): letters, boxes, and the person's yes. */
import type { ScreenOptions } from './screens.ts';

export interface ScreenColours { ink: string; bar: string; side: string; raised: string; line: string; text: string; muted: string; tones: string[] }

/** The end of every work: it waits, a person's pointer comes and presses. Every value 0..1. */
export interface ApprovalMoment {
  /** The buttons and "waits for your yes". */
  waits: number;
  /** The person's pointer on its way to the button. */
  pointer: number;
  /** The button is pressed. */
  pressed: number;
  /** The yes is given. */
  sent: number;
}

export function painter(c: CanvasRenderingContext2D, opts: ScreenOptions, col: ScreenColours) {
  const family = opts.font ?? 'system-ui, sans-serif';
  const { accent } = opts;
  const green = col.tones[2];
  const box = (colour: string, x: number, y: number, W: number, H: number, r = 0) => {
    c.fillStyle = colour;
    c.beginPath();
    c.roundRect(x, y, W, H, r);
    c.fill();
  };
  const font = (size: number, weight = 500) => (c.font = `${weight} ${size}px ${family}`);
  const text = (s: string, x: number, y: number, size: number, colour = col.text, weight = 500, max?: number, align: CanvasTextAlign = 'left') => {
    font(size, weight);
    c.fillStyle = colour;
    c.textAlign = align;
    let shown = s;
    if (max) while (shown.length > 1 && c.measureText(shown).width > max) shown = `${shown.slice(0, -2).trimEnd()}…`;
    c.fillText(shown, x, y);
  };
  const width = (s: string, size: number, weight = 500) => {
    font(size, weight);
    return c.measureText(s).width;
  };
  /** Paragraphs as lines, broken once for the whole text, so no word jumps while it is typed. */
  const lines = (paragraphs: string[], size: number, max: number) => {
    font(size);
    const out: { text: string; gap: number }[] = [];
    paragraphs.forEach((p, i) => {
      let line = '';
      let gap = i ? size * 0.55 : 0;
      for (const word of p.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (line && c.measureText(next).width > max) {
          out.push({ text: line, gap });
          gap = 0;
          line = word;
        } else line = next;
      }
      out.push({ text: line, gap });
    });
    return out;
  };
  const faded = (alpha: number, draw: () => void) => {
    if (alpha <= 0) return;
    c.save();
    c.globalAlpha *= Math.min(1, alpha);
    draw();
    c.restore();
  };
  const tick = (x: number, y: number, s: number, colour: string, lineWidth = 6) => {
    c.strokeStyle = colour;
    c.lineWidth = lineWidth;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 11 * s, y + 11 * s);
    c.lineTo(x + 31 * s, y - 13 * s);
    c.stroke();
  };
  /** The button, "waits for your yes" and the person's pointer; `y` is the button's top. */
  const approval = (m: ApprovalMoment, at: { x: number; y: number; right: number; yes: string; done: string; change: string; waits: string }) =>
    faded(m.waits, () => {
      const done = m.sent > 0.5;
      const label = done ? at.done : at.yes;
      const W = width(label, 34, 650) + (done ? 128 : 88);
      const s = 1 - m.pressed * 0.06;
      c.save();
      c.translate(at.x + W / 2, at.y + 36);
      c.scale(s, s);
      box(done ? green : accent, -W / 2, -36, W, 72, 16);
      text(label, done ? 20 : 0, 2, 34, col.ink, 650, undefined, 'center');
      if (done) tick(-W / 2 + 28, 2, 1, col.ink);
      c.restore();
      faded(1 - m.sent * 2, () => {
        text(at.change, at.x + W + 50, at.y + 38, 32, col.text, 600);
        text(at.waits, at.right, at.y + 38, 31, accent, 650, undefined, 'right');
      });
      faded(Math.min(1, m.pointer * 4) * (1 - m.sent * 0.75), () => {
        c.save();
        c.translate(at.x + W * 0.62 + (1 - m.pointer) * 520, at.y + 44 + (1 - m.pointer) * 150);
        c.scale(2.3 * s, 2.3 * s);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(0, 30);
        c.lineTo(8, 23);
        c.lineTo(13.5, 35);
        c.lineTo(19, 32.5);
        c.lineTo(13.5, 21);
        c.lineTo(23, 20);
        c.closePath();
        c.fillStyle = col.text;
        c.strokeStyle = col.ink;
        c.lineWidth = 2.6;
        c.lineJoin = 'round';
        c.fill();
        c.stroke();
        c.restore();
      });
    });
  return { box, font, text, width, lines, faded, tick, approval };
}
