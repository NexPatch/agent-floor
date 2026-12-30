/**
 * The programs a screen shows: our own plain look, never a vendor's, with demo data only.
 * Drawn in 1600 x 1000 units on a 2D canvas; dark, as every screen on the floor.
 */
import { drawMail, type MailContent, type MailMoment } from './mail.ts';
import { drawWork, type WorkContent, type WorkMoment } from './work.ts';

/** What an object shows by itself; an agent's work (work.ts) needs its content. */
export const PROGRAMS = ['mail', 'calendar'] as const;
export type Program = (typeof PROGRAMS)[number];
export type Language = 'de' | 'en';

export const SCREEN_W = 1600;
export const SCREEN_H = 1000;

export interface ScreenOptions {
  accent: string;
  language?: Language;
  /** A CSS font-family list whose fonts are loaded already. */
  font?: string;
  /** The mail program in motion (mail.ts): this mail at this moment, instead of the still demo inbox. */
  mail?: { content: MailContent; at: MailMoment };
  /** An agent's work in motion (work.ts), instead of any program. */
  work?: { content: WorkContent; at: WorkMoment };
}

const INK = '#131313';
const BAR = '#201f1f';
const SIDE = '#191818';
const RAISED = '#2b2a29';
const LINE = '#3a3735';
const TEXT = '#e5e2e1';
const MUTED = '#a99f99';
const TONES = ['#b1c5ff', '#c7bfff', '#9fd6b4', '#f2cc8f', '#ffb59e'];

const WORDS = {
  de: {
    inbox: 'Posteingang', search: 'Suchen', draft: 'Entwurf', reply: 'Antwort', waits: 'Wartet auf Ihr Ja', send: 'Senden', change: 'Ändern', sent: 'Gesendet', empty: 'Keine Nachricht geöffnet', release: 'Freigeben', released: 'Freigegeben', nothing: 'Nichts geöffnet',
    mails: [
      ['Anna Beispiel', 'Rückfrage zum Angebot', 'Können wir den Start auf …', '09:12'],
      ['Buchhaltung', 'Rechnung für Dezember', 'Anbei die Rechnung zur …', '08:47'],
      ['Jonas Muster', 'Termin nächste Woche', 'Passt Ihnen Dienstag um …', '08:30'],
      ['Empfang', 'Paket für Sie', 'Am Empfang liegt ein …', 'Gestern'],
      ['Team Vertrieb', 'Notizen vom Gespräch', 'Die wichtigsten Punkte …', 'Gestern'],
    ],
    body: ['Guten Tag,', 'können wir den Start auf Montag legen?', 'Dann ist das ganze Team dabei.'],
    answer: ['Guten Tag Anna Beispiel,', 'Montag passt gut. Den neuen Plan finden Sie im Anhang.'],
    week: 'Diese Woche', days: ['Mo', 'Di', 'Mi', 'Do', 'Fr'], today: 'Heute',
    events: ['Teamrunde', 'Angebot prüfen', 'Kundentermin', 'Fokuszeit', 'Schulung', 'Rückblick', 'Planung'],
  },
  en: {
    inbox: 'Inbox', search: 'Search', draft: 'Draft', reply: 'Reply', waits: 'Waits for your yes', send: 'Send', change: 'Change', sent: 'Sent', empty: 'No message open', release: 'Release', released: 'Released', nothing: 'Nothing open',
    mails: [
      ['Anna Example', 'Question about the offer', 'Could we move the start …', '09:12'],
      ['Accounting', 'Invoice for December', 'Please find the invoice …', '08:47'],
      ['Jonas Sample', 'Meeting next week', 'Would Tuesday at ten …', '08:30'],
      ['Front desk', 'A parcel for you', 'There is a parcel at …', 'Yesterday'],
      ['Sales team', 'Notes from the call', 'The most important …', 'Yesterday'],
    ],
    body: ['Hello,', 'could we move the start to Monday?', 'Then the whole team can join.'],
    answer: ['Hello Anna Example,', 'Monday works well. You will find the new plan attached.'],
    week: 'This week', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], today: 'Today',
    events: ['Team round', 'Check the offer', 'Client meeting', 'Focus time', 'Training', 'Review', 'Planning'],
  },
};

/** Draw a program into the context, scaled to its canvas. */
export function drawScreen(c: CanvasRenderingContext2D, program: Program, opts: ScreenOptions): void {
  const w = WORDS[opts.language ?? 'de'];
  const family = opts.font ?? 'system-ui, sans-serif';
  const { accent } = opts;
  c.save();
  c.scale(c.canvas.width / SCREEN_W, c.canvas.height / SCREEN_H);
  c.textBaseline = 'middle';
  const colours = { ink: INK, bar: BAR, side: SIDE, raised: RAISED, line: LINE, text: TEXT, muted: MUTED, tones: TONES };
  if (opts.work) {
    drawWork(c, opts.work.content, opts.work.at, opts, w, colours);
    c.restore();
    return;
  }
  if (program === 'mail' && opts.mail) {
    drawMail(c, opts.mail.content, opts.mail.at, opts, w, colours);
    c.restore();
    return;
  }
  const fill = (colour: string, x: number, y: number, W: number, H: number, r = 0) => {
    c.fillStyle = colour;
    c.beginPath();
    c.roundRect(x, y, W, H, r);
    c.fill();
  };
  const text = (s: string, x: number, y: number, size: number, colour = TEXT, weight = 500, max?: number, align: CanvasTextAlign = 'left') => {
    c.font = `${weight} ${size}px ${family}`;
    c.fillStyle = colour;
    c.textAlign = align;
    let shown = s;
    if (max) while (shown.length > 1 && c.measureText(shown).width > max) shown = `${shown.slice(0, -2).trimEnd()}…`;
    c.fillText(shown, x, y);
  };
  /** Text broken into lines of at most `max`; the y after the last one. */
  const flow = (s: string, x: number, y: number, size: number, max: number, colour = TEXT) => {
    c.font = `500 ${size}px ${family}`;
    let line = '';
    for (const word of s.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && c.measureText(next).width > max) {
        text(line, x, y, size, colour);
        y += size * 1.45;
        c.font = `500 ${size}px ${family}`;
        line = word;
      } else line = next;
    }
    text(line, x, y, size, colour);
    return y + size * 1.45;
  };

  fill(INK, 0, 0, SCREEN_W, SCREEN_H);
  fill(BAR, 0, 0, SCREEN_W, 116);

  if (program === 'mail') {
    // An envelope as the program's sign.
    c.strokeStyle = accent;
    c.lineWidth = 7;
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    c.roundRect(48, 36, 62, 44, 8);
    c.moveTo(51, 42);
    c.lineTo(79, 63);
    c.lineTo(107, 42);
    c.stroke();
    text(w.inbox, 140, 59, 44, TEXT, 650);
    fill(RAISED, 1120, 28, 432, 60, 30);
    text(w.search, 1156, 59, 28, MUTED);

    const listW = 640;
    fill(SIDE, 0, 116, listW, SCREEN_H - 116);
    w.mails.forEach(([from, subject, start, at], i) => {
      const y = 116 + i * 177;
      if (i === 0) {
        fill(RAISED, 0, y, listW, 177);
        fill(accent, 0, y, 10, 177);
      } else fill(LINE, 40, y, listW - 80, 2);
      fill(TONES[i % TONES.length], 40, y + 50, 76, 76, 38);
      text(from[0], 78, y + 90, 36, INK, 700, undefined, 'center');
      text(from, 144, y + 48, 32, TEXT, i < 2 ? 700 : 500, 300);
      text(at, listW - 32, y + 48, 25, MUTED, 500, undefined, 'right');
      text(subject, 144, y + 91, 29, TEXT, i < 2 ? 600 : 500, 460);
      text(start, 144, y + 131, 27, MUTED, 500, 460);
    });

    const x = listW + 56;
    const max = SCREEN_W - x - 56;
    text(w.mails[0][1], x, 178, 46, TEXT, 700, max);
    text(w.mails[0][0], x, 236, 30, MUTED);
    let y = 308;
    for (const line of w.body) y = flow(line, x, y, 32, max);
    // The answer an agent prepared: a person sends it.
    const top = 500;
    fill(BAR, x - 24, top, max + 48, 448, 20);
    fill(accent, x - 24, top + 24, 8, 400, 4);
    text(`${w.draft}: ${w.reply}`, x + 16, top + 52, 32, TEXT, 700);
    y = top + 122;
    for (const line of w.answer) y = flow(line, x + 16, y, 31, max - 32);
    c.font = `650 30px ${family}`;
    const sendW = c.measureText(w.send).width + 76;
    fill(accent, x + 16, top + 352, sendW, 66, 14);
    text(w.send, x + 16 + sendW / 2, top + 386, 30, INK, 650, undefined, 'center');
    text(w.change, x + sendW + 52, top + 386, 30, TEXT, 600);
    text(w.waits, x + max, top + 386, 26, MUTED, 500, undefined, 'right');
  } else {
    c.strokeStyle = accent;
    c.lineWidth = 7;
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    c.roundRect(50, 34, 54, 50, 8);
    c.moveTo(50, 51);
    c.lineTo(104, 51);
    c.moveTo(65, 26);
    c.lineTo(65, 40);
    c.moveTo(89, 26);
    c.lineTo(89, 40);
    c.stroke();
    text(w.week, 140, 59, 44, TEXT, 650);
    fill(RAISED, 1392, 28, 160, 60, 30);
    text(w.today, 1472, 59, 28, TEXT, 600, undefined, 'center');

    const [x0, y0] = [120, 226];
    const colW = (SCREEN_W - x0 - 24) / 5;
    const rowH = (SCREEN_H - y0 - 14) / 8;
    const today = 2;
    fill('#1b1a1a', x0 + today * colW, 116, colW, SCREEN_H - 116);
    w.days.forEach((d, i) => {
      const cx = x0 + (i + 0.5) * colW;
      if (i === today) fill(accent, cx - 88, 140, 176, 62, 31);
      text(`${d} ${14 + i}`, cx, 172, 34, i === today ? INK : TEXT, 650, undefined, 'center');
    });
    for (let r = 0; r <= 7; r++) {
      fill(LINE, x0, y0 + r * rowH, SCREEN_W - x0 - 24, 2);
      text(`${9 + r}:00`, x0 - 18, y0 + r * rowH + 24, 24, MUTED, 500, undefined, 'right');
    }
    for (let i = 1; i < 5; i++) fill(LINE, x0 + i * colW, y0, 2, SCREEN_H - y0);
    // Day, start and length in hours, tone.
    const at: [number, number, number, number][] = [[0, 0, 1, 0], [0, 3, 2, 1], [1, 1, 2, 2], [2, 2, 2, 4], [3, 0, 2, 3], [4, 4, 2, 0], [3, 4, 2, 1]];
    at.forEach(([day, from, hours, tone], i) => {
      const [x, y, W, H] = [x0 + day * colW + 12, y0 + from * rowH + 10, colW - 22, hours * rowH - 18];
      c.globalAlpha = 0.24;
      fill(TONES[tone], x, y, W, H, 12);
      c.globalAlpha = 1;
      fill(TONES[tone], x, y, 9, H, 4);
      text(w.events[i], x + 26, y + 38, 29, TEXT, 650, W - 38);
      if (hours > 1) text(`${9 + from}:00`, x + 26, y + 80, 25, MUTED);
    });
    // Now.
    const ny = y0 + 4.55 * rowH;
    fill(accent, x0 + today * colW, ny, colW, 5);
    fill(accent, x0 + today * colW - 9, ny - 7, 19, 19, 10);
  }
  c.restore();
}
