/**
 * An agent's work in motion: something comes in, its lines are checked one after another and those
 * that need a person light up, a draft is written below, a person releases it. The content says what
 * it is (payments and their receipts, an assessment and the return, an offer's prices).
 * Drawn from the content and one moment (every value 0..1), never from a clock (as mail.ts).
 * Demo data only: the content is invented, never a client's.
 */
import { painter, type ApprovalMoment, type ScreenColours } from './paint.ts';
import type { ScreenOptions } from './screens.ts';

export interface WorkRow {
  /** One per column; amounts and numbers stand on the right. */
  cells: string[];
  /** What the check says, a word or two. */
  note: string;
  /** It needs a person: the row lights up. */
  open?: boolean;
}

export interface WorkContent {
  /** The program's name in the bar, short: a close view does not show it. */
  program: string;
  /** The documents on the left, the one that comes in first: name and a detail. */
  documents: { name: string; detail: string }[];
  title: string;
  columns: string[];
  rows: WorkRow[];
  draft: WorkDraft;
}

/** What the agent makes below the lines: exactly one of `lines`, `timeline` and `calculator`. */
export interface WorkDraft {
  title: string;
  /** Lines of a label and a value; the last one is the sum or the outcome. */
  lines?: { label: string; value: string }[];
  /** Dates in their order; `open` for one that needs a person. */
  timeline?: { date: string; name: string; source: string; open?: boolean }[];
  /** A value somebody moves, and what comes out per case: `rate` of what is above `free`. */
  calculator?: { input: string; from: number; to: number; cases: { name: string; rate: number; free: number }[] };
  /** Who gets it next: shown instead of the person's buttons. */
  next?: string;
}

export interface WorkMoment extends ApprovalMoment {
  /** The new document slides into the list. */
  arrived: number;
  /** It is opened: its lines are there. */
  opened: number;
  /** How far the check has come through the lines. */
  checked: number;
  /** The draft's card comes up. */
  draft: number;
  /** How much of the draft is written. */
  typed: number;
}

export const WORK_START: WorkMoment = { arrived: 0, opened: 0, checked: 0, draft: 0, typed: 0, waits: 0, pointer: 0, pressed: 0, sent: 0 };

/** The part of the screen a close view shows, in screen units: the lines and the draft. */
export const WORK_PANE = { x: 560, y: 116, w: 1040, h: 884 };

export interface WorkWords { draft: string; release: string; released: string; change: string; waits: string; nothing: string }

const LIST = 560;
const DOCUMENT = 148;
const NUMBER = /^[-+–−]?[\d.,]+(\s?[€%])?$/;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function drawWork(c: CanvasRenderingContext2D, content: WorkContent, m: WorkMoment, opts: ScreenOptions, w: WorkWords, col: ScreenColours): void {
  const { accent } = opts;
  const [green, open] = [col.tones[2], col.tones[4]];
  const { box, text, width, faded, tick, approval } = painter(c, opts, col);
  const sheet = (x: number, y: number, s: number, colour: string, lineWidth: number) => {
    c.strokeStyle = colour;
    c.lineWidth = lineWidth;
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    c.roundRect(x, y, 40 * s, 52 * s, 6 * s);
    for (const [at, to] of [[17, 29], [27, 29], [37, 22]]) {
      c.moveTo(x + 11 * s, y + at * s);
      c.lineTo(x + to * s, y + at * s);
    }
    c.stroke();
  };

  box(col.ink, 0, 0, 1600, 1000);

  // The documents; the new one pushes the others down.
  c.save();
  c.beginPath();
  c.rect(0, 116, LIST, 884);
  c.clip();
  box(col.side, 0, 116, LIST, 884);
  const [first, ...others] = content.documents;
  const document = (y: number, d: WorkContent['documents'][number], fresh: boolean) => {
    sheet(48, y + 46, 1.1, fresh ? accent : col.muted, 4);
    text(d.name, 122, y + 56, 32, col.text, fresh ? 700 : 550, 400);
    text(d.detail, 122, y + 98, 27, col.muted, 500, 400);
  };
  others.forEach((d, i) => {
    const y = 116 + (i + m.arrived) * DOCUMENT;
    if (i + m.arrived > 0) box(col.line, 36, y, LIST - 72, 2);
    document(y, d, false);
  });
  if (m.arrived > 0) {
    const y = 116 + (m.arrived - 1) * DOCUMENT;
    box(col.side, 0, y, LIST, DOCUMENT);
    faded(m.arrived * (1 - m.opened) * 0.3, () => box(accent, 0, y, LIST, DOCUMENT));
    faded(m.opened, () => {
      box(col.raised, 0, y, LIST, DOCUMENT);
      box(accent, 0, y, 10, DOCUMENT);
    });
    document(y, first, true);
  }
  c.restore();

  box(col.bar, 0, 0, 1600, 116);
  sheet(52, 32, 1, accent, 5);
  text(content.program, 120, 59, 44, col.text, 650, LIST - 140);

  const x = WORK_PANE.x + 52;
  const right = WORK_PANE.x + WORK_PANE.w - 52;
  faded(1 - m.opened * 2, () => {
    sheet(WORK_PANE.x + WORK_PANE.w / 2 - 40, 450, 2, col.line, 8);
    text(w.nothing, WORK_PANE.x + WORK_PANE.w / 2, 620, 32, col.muted, 500, undefined, 'center');
  });

  // The lines and their check.
  const { rows, columns } = content;
  const size = 35;
  const rowH = Math.min(62, 340 / rows.length);
  const top = 268;
  const noteW = Math.max(...rows.map((r) => width(r.note, 29, 650))) + 82;
  const isNumber = columns.map((_, i) => rows.every((r) => NUMBER.test(r.cells[i])));
  const widths = columns.map((name, i) => Math.max(width(name, 27, 600), ...rows.map((r) => width(r.cells[i], size, 550))));
  // The first column begins at the left; the others stand in front of the notes, each as wide as it needs.
  const ends = columns.map((_, i) => right - noteW - 40 - widths.slice(i + 1).reduce((n, v) => n + v + 40, 0));
  const cell = (s: string, i: number, y: number, px: number, colour: string, weight: number) => {
    if (i && isNumber[i]) text(s, ends[i], y, px, colour, weight, undefined, 'right');
    else text(s, i ? ends[i] - widths[i] : x, y, px, colour, weight, i ? undefined : ends[0] - x);
  };
  faded(m.opened * 2 - 1, () => {
    text(content.title, x, 176, 46, col.text, 700, right - x);
    columns.forEach((name, i) => cell(name, i, 240, 27, col.muted, 600));
    rows.forEach((r, n) => {
      const y = top + n * rowH;
      const done = clamp((m.checked * rows.length - n) * 1.6 - 0.6);
      const looking = m.checked > 0 && m.checked < 1 && Math.floor(m.checked * rows.length) === n;
      if (looking) box(col.raised, x - 24, y + 3, right - x + 48, rowH - 6, 12);
      if (r.open) faded(done * 0.2, () => box(open, x - 24, y + 3, right - x + 48, rowH - 6, 12));
      if (looking) box(accent, x - 24, y + 14, 6, rowH - 28, 3);
      r.cells.forEach((s, i) => cell(s, i, y + rowH / 2 + 1, size, col.text, i ? 550 : 600));
      faded(1 - done * 2, () => box(col.line, right - 46, y + rowH / 2 - 2, 46, 4, 2));
      faded(done, () => {
        const W = width(r.note, 29, 650) + 78;
        const at = right - W;
        const mid = y + rowH / 2;
        if (r.open) {
          box(open, at, mid - 24, W, 48, 24);
          text('!', at + 32, mid + 1, 32, col.ink, 800, undefined, 'center');
          text(r.note, at + 54, mid + 1, 29, col.ink, 700);
        } else {
          tick(at + 18, mid + 1, 0.85, green, 5);
          text(r.note, at + 54, mid + 1, 29, green, 650);
        }
      });
    });
  });

  type Area = { top: number; bottom: number };
  /** Letters come one after another. */
  const drawLines = (list: NonNullable<WorkDraft['lines']>, { top, bottom }: Area) => {
    const step = Math.min(56, (bottom - top) / list.length);
    let left = Math.round(list.reduce((n, l) => n + l.label.length + l.value.length, 0) * m.typed);
    list.forEach((l, i) => {
      const y = top + step * (i + 0.5);
      const label = l.label.slice(0, left);
      const value = l.value.slice(0, Math.max(0, left - l.label.length));
      const writing = left > 0 && left <= l.label.length + l.value.length && m.typed < 1;
      const last = i === list.length - 1;
      left = Math.max(0, left - l.label.length - l.value.length);
      if (label) text(label, x + 14, y, 36, col.text, last ? 700 : 500);
      const from = right - 14 - width(l.value, 36, 700);
      if (value) text(value, from, y, 36, col.text, 700);
      if (writing) box(accent, value ? from + width(value, 36, 700) + 4 : x + 18 + width(label, 36, last ? 700 : 500), y - 21, 4, 42, 2);
    });
  };
  /** The line grows from date to date. */
  const drawTimeline = (dates: NonNullable<WorkDraft['timeline']>, { top, bottom }: Area) => {
    const y = top + (bottom - top) * 0.36;
    const each = (right - x) / dates.length;
    const at = (i: number) => x + each * (i + 0.5);
    const end = at(0) + (at(dates.length - 1) - at(0)) * m.typed;
    box(col.line, at(0), y - 2, at(dates.length - 1) - at(0), 4, 2);
    box(accent, at(0), y - 3, Math.max(0, end - at(0)), 6, 3);
    dates.forEach((d, i) => {
      const there = clamp((m.typed * (dates.length - 1) - i) * 3 + 1) * Math.min(1, m.typed * 8);
      faded(there, () => {
        const colour = d.open ? open : i === dates.length - 1 ? accent : green;
        box(colour, at(i) - 15, y - 15, 30, 30, 15);
        if (d.open) text('?', at(i), y + 2, 24, col.ink, 800, undefined, 'center');
        text(d.date, at(i), y - 42, 31, d.open ? open : col.text, 700, each - 12, 'center');
        text(d.name, at(i), y + 48, 30, col.text, 600, each - 12, 'center');
        text(d.source, at(i), y + 86, 26, col.muted, 500, each - 12, 'center');
      });
    });
  };
  /** The parts come up, then the value is moved and both results follow it. */
  const drawCalculator = (k: NonNullable<WorkDraft['calculator']>, { top, bottom }: Area) => {
    const money = (n: number) => `${Math.round(n).toLocaleString(opts.language === 'en' ? 'en-GB' : 'de-DE')} €`;
    const u = clamp((m.typed - 0.25) / 0.75);
    const moved = u * u * (3 - 2 * u);
    const step = Math.max(1, 10 ** Math.floor(Math.log10(k.to) - 2));
    const value = Math.round((k.from + (k.to - k.from) * moved) / step) * step;
    const out = (free: number, rate: number, of = value) => Math.max(0, of - free) * rate;
    const most = Math.max(...k.cases.map((v) => out(v.free, v.rate, k.to)));
    const rowOf = (bottom - top) / (k.cases.length + 1.35);
    faded(m.typed * 8, () => {
      text(k.input, x + 14, top + rowOf * 0.35, 33, col.text, 600);
      text(money(value), right - 14, top + rowOf * 0.35, 36, accent, 700, undefined, 'right');
      const [from, to] = [x + 14, right - 14];
      const y = top + rowOf * 0.95;
      const knob = from + (to - from) * (value / (k.to * 1.25));
      box(col.line, from, y - 5, to - from, 10, 5);
      box(accent, from, y - 5, knob - from, 10, 5);
      box(col.text, knob - 17, y - 17, 34, 34, 17);
    });
    const names = Math.max(...k.cases.map((v) => width(v.name, 31, 600)));
    const amounts = width(money(most), 34, 700);
    k.cases.forEach((v, i) =>
      faded(m.typed * 8 - 1 - i * 0.6, () => {
        const y = top + rowOf * (i + 1.85);
        const from = x + 14 + names + 26;
        const room = right - 14 - amounts - 26 - from;
        text(v.name, x + 14, y, 31, col.text, 600);
        box(col.line, from, y - 14, room, 28, 8);
        box(col.tones[i], from, y - 14, Math.max(8, (room * out(v.free, v.rate)) / most), 28, 8);
        text(money(out(v.free, v.rate)), right - 14, y, 34, col.text, 700, undefined, 'right');
      }),
    );
  };

  // The draft: the card rises, and what the agent makes comes bit by bit.
  const card = top + rows.length * rowH + 22;
  faded(m.draft, () => {
    const rise = (1 - m.draft) * 40;
    const H = 976 - card;
    box(col.bar, x - 24, card + rise, right - x + 48, H, 22);
    box(m.sent > 0.5 ? green : accent, x - 24, card + 26 + rise, 8, H - 52, 4);
    text(content.draft.next ? content.draft.title : `${w.draft}: ${content.draft.title}`, x + 14, card + 44 + rise, 31, col.muted, 650, right - x - 28);
    const area = { top: card + 74 + rise, bottom: 868 + rise };
    const { lines, timeline, calculator, next } = content.draft;
    if (lines) drawLines(lines, area);
    if (timeline) drawTimeline(timeline, area);
    if (calculator) drawCalculator(calculator, area);
    if (next) {
      faded(m.waits, () => {
        c.strokeStyle = accent;
        c.lineWidth = 6;
        c.lineCap = c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(x + 16, 916);
        c.lineTo(x + 58, 916);
        c.moveTo(x + 42, 900);
        c.lineTo(x + 58, 916);
        c.lineTo(x + 42, 932);
        c.stroke();
        text(next, x + 82, 917, 34, accent, 650, right - x - 96);
      });
      return;
    }
    approval(m, { x: x + 14, y: 880, right: right - 14, yes: w.release, done: w.released, change: w.change, waits: w.waits });
  });
}
