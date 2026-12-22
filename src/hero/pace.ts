// The story's pace on a website (NexPatch). A recorded run hands work over in bursts, several
// messages within milliseconds; nobody can follow that. Here every hand-over gets its own moment,
// long enough to read. Plain math, no imports, tested in Node (test/pace.test.mjs).

/** How long a hand-over has the stage (ms): time for the throw, the catch and to read its text. */
export function dwell(text: string) {
  return 3000 + Math.min(110, text.length) * 24;
}

interface Timed {
  t: number;
  event: { type: string; text?: string };
}

/**
 * The same events in the same order, with the hand-overs one after another: each starts when the
 * one before it has had its `dwell`, or later if it was recorded later. What happens between two
 * hand-overs keeps its relative place between them. The end leaves the last one time, and `rest`
 * before the story starts over.
 */
export function paced<E extends Timed>(events: E[], duration: number, rest = 2500): { events: E[]; duration: number } {
  const marks: { from: number; to: number }[] = [{ from: 0, to: 0 }];
  let free = 0;
  for (const { t, event } of events) {
    if (event.type !== 'message') continue;
    const last = marks[marks.length - 1];
    const to = Math.max(last.to + (t - last.from), free);
    marks.push({ from: t, to });
    free = to + dwell(event.text ?? '');
  }
  let i = 0;
  const out = events.map((e) => {
    // The hand-over this event is, or the last one before it.
    if (e.event.type === 'message') i++;
    const a = marks[i];
    const b = marks[i + 1];
    const share = b && b.from > a.from ? (e.t - a.from) / (b.from - a.from) : 0;
    return { ...e, t: b ? a.to + share * (b.to - a.to) : a.to + (e.t - a.from) };
  });
  const last = marks[marks.length - 1];
  return { events: out, duration: Math.max(last.to + (duration - last.from), free + rest) };
}
