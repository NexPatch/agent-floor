/**
 * The mail program in motion: a mail arrives, opens, the answer is typed, a person sends it.
 * Drawn from the content and one moment (every value 0..1), never from a clock, so any frame of a
 * video can be drawn on its own. Larger type than the still program (screens.ts): it is read from
 * close up. Demo data only: the content is invented, never a client's mail.
 */
import type { ScreenOptions } from './screens.ts';

export interface MailContent {
  from: string;
  subject: string;
  /** As shown in the list, e.g. "08:12". */
  time: string;
  /** Paragraphs of the mail. */
  body: string[];
  /** Paragraphs of the answer the agent prepares. */
  reply: string[];
}

export interface MailMoment {
  /** The new mail slides into the list. */
  arrived: number;
  /** It is opened. */
  opened: number;
  /** The answer's card comes up. */
  draft: number;
  /** How much of the answer is typed. */
  typed: number;
  /** The buttons and "waits for your yes". */
  waits: number;
  /** The person's pointer on its way to Send. */
  pointer: number;
  /** Send is pressed. */
  pressed: number;
  /** The answer is sent. */
  sent: number;
}

export const MAIL_START: MailMoment = { arrived: 0, opened: 0, draft: 0, typed: 0, waits: 0, pointer: 0, pressed: 0, sent: 0 };

/** The part of the screen a close view shows, in screen units: the open mail and its answer. */
export const MAIL_PANE = { x: 560, y: 116, w: 1040, h: 884 };

export interface MailColours { ink: string; bar: string; raised: string; line: string; text: string; muted: string; tones: string[] }
export interface MailWords { inbox: string; draft: string; reply: string; waits: string; send: string; change: string; sent: string; empty: string; mails: string[][] }

const LIST = 560;
const ROW = 168;

export function drawMail(c: CanvasRenderingContext2D, content: MailContent, m: MailMoment, opts: ScreenOptions, w: MailWords, col: MailColours): void {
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
    c.globalAlpha = Math.min(1, alpha);
    draw();
    c.restore();
  };
  const envelope = (x: number, y: number, s: number, colour: string, width: number) => {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    c.roundRect(x, y, 62 * s, 44 * s, 8 * s);
    c.moveTo(x + 3 * s, y + 6 * s);
    c.lineTo(x + 31 * s, y + 27 * s);
    c.lineTo(x + 59 * s, y + 6 * s);
    c.stroke();
  };

  box(col.ink, 0, 0, 1600, 1000);

  // The list; the new mail pushes the others down.
  c.save();
  c.beginPath();
  c.rect(0, 116, LIST, 884);
  c.clip();
  box('#191818', 0, 116, LIST, 884);
  const row = (i: number, y: number, [from, subject, start, at]: string[], unread: boolean, open: number) => {
    if (open > 0) faded(open, () => { box(col.raised, 0, y, LIST, ROW); box(accent, 0, y, 10, ROW); });
    else if (i) box(col.line, 36, y, LIST - 72, 2);
    box(col.tones[i % col.tones.length], 34, y + 46, 72, 72, 36);
    text(from[0], 70, y + 84, 34, col.ink, 700, undefined, 'center');
    text(from, 128, y + 46, 32, col.text, unread ? 700 : 500, 280);
    text(at, LIST - 28, y + 46, 25, unread ? accent : col.muted, unread ? 700 : 500, undefined, 'right');
    text(subject, 128, y + 88, 28, col.text, unread ? 650 : 500, 380);
    text(start, 128, y + 127, 26, col.muted, 500, 380);
  };
  w.mails.forEach((mail, i) => row(i + 1, 116 + (i + m.arrived) * ROW, mail, false, 0));
  if (m.arrived > 0) {
    const y = 116 + (m.arrived - 1) * ROW;
    box('#191818', 0, y, LIST, ROW);
    // Just in: the row glows until it is opened.
    faded(m.arrived * (1 - m.opened) * 0.3, () => box(accent, 0, y, LIST, ROW));
    row(0, y, [content.from, content.subject, content.body.at(-1) ?? '', content.time], m.opened < 0.5, m.opened);
  }
  c.restore();

  // The bar, over the row that slides out from under it.
  box(col.bar, 0, 0, 1600, 116);
  envelope(48, 36, 1, accent, 7);
  text(w.inbox, 140, 59, 44, col.text, 650);
  const unread = m.arrived * (1 - m.opened);
  if (unread > 0.01) {
    font(44, 650);
    const x = 140 + c.measureText(w.inbox).width + 50;
    const s = Math.min(1, unread * 1.4);
    c.fillStyle = accent;
    c.beginPath();
    c.arc(x, 58, 27 * s, 0, Math.PI * 2);
    c.fill();
    if (s > 0.6) text('1', x, 60, 32, col.ink, 750, undefined, 'center');
  }

  // Nothing open yet.
  const x = MAIL_PANE.x + 52;
  const max = MAIL_PANE.w - 104;
  faded(1 - m.opened * 2, () => {
    envelope(MAIL_PANE.x + MAIL_PANE.w / 2 - 62, 470, 2, col.line, 9);
    text(w.empty, MAIL_PANE.x + MAIL_PANE.w / 2, 620, 32, col.muted, 500, undefined, 'center');
  });

  // The open mail.
  let y = 184;
  faded(m.opened * 2 - 1, () => {
    text(content.subject, x, y, 50, col.text, 700, max);
    box(col.tones[0], x, y + 44, 52, 52, 26);
    text(content.from[0], x + 26, y + 72, 27, col.ink, 700, undefined, 'center');
    text(content.from, x + 70, y + 72, 33, col.text, 600, max - 200);
    text(content.time, x + max, y + 72, 29, col.muted, 500, undefined, 'right');
    let at = y + 152;
    for (const l of lines(content.body, 38, max)) {
      at += l.gap;
      text(l.text, x, at, 38);
      at += 52;
    }
  });
  let top = y + 152;
  for (const l of lines(content.body, 38, max)) top += l.gap + 52;
  top = Math.max(top + 4, 470);

  // The answer: the card rises, the letters come one after another.
  faded(m.draft, () => {
    const rise = (1 - m.draft) * 40;
    const done = m.sent;
    const H = 976 - top;
    const X = x - 24;
    box(col.bar, X, top + rise, max + 48, H, 22);
    box(done > 0.5 ? green : accent, X, top + 26 + rise, 8, H - 52, 4);
    text(`${w.draft}: ${w.reply}`, x + 14, top + 48 + rise, 31, col.muted, 650);
    const all = lines(content.reply, 37, max - 28);
    let left = Math.round(all.reduce((n, l) => n + l.text.length, 0) * m.typed);
    let at = top + 110 + rise;
    for (const l of all) {
      if (left <= 0 && m.typed > 0) break;
      at += l.gap;
      const shown = l.text.slice(0, left);
      text(shown, x + 14, at, 37);
      left -= l.text.length;
      if (left <= 0 && m.typed < 1) {
        font(37);
        box(accent, x + 18 + c.measureText(shown).width, at - 22, 4, 42, 2);
      }
      at += 50;
      if (left <= 0) break;
    }
    faded(m.waits, () => {
      const by = 976 - 96;
      font(34, 650);
      const label = done > 0.5 ? w.sent : w.send;
      const W = c.measureText(label).width + (done > 0.5 ? 128 : 88);
      const s = 1 - m.pressed * 0.06;
      c.save();
      c.translate(x + 14 + W / 2, by + 36);
      c.scale(s, s);
      box(done > 0.5 ? green : accent, -W / 2, -36, W, 72, 16);
      text(label, done > 0.5 ? 20 : 0, 2, 34, col.ink, 650, undefined, 'center');
      if (done > 0.5) {
        c.strokeStyle = col.ink;
        c.lineWidth = 6;
        c.lineCap = c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(-W / 2 + 28, 2);
        c.lineTo(-W / 2 + 39, 13);
        c.lineTo(-W / 2 + 59, -11);
        c.stroke();
      }
      c.restore();
      faded(1 - done * 2, () => {
        text(w.change, x + W + 50, by + 38, 32, col.text, 600);
        text(w.waits, x + max, by + 38, 31, accent, 650, undefined, 'right');
      });
      // The person's pointer.
      faded(Math.min(1, m.pointer * 4) * (1 - m.sent * 0.75), () => {
        const [px, py] = [x + 14 + W * 0.62 + (1 - m.pointer) * 520, by + 44 + (1 - m.pointer) * 150];
        c.save();
        c.translate(px, py);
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
  });
}
