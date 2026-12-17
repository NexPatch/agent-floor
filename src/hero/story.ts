/**
 * Stories (NexPatch plan 043, D294): a recorded team run the hero plays, again and again.
 *
 * A story is a JSON timeline of floor events with times relative to its start, recorded once
 * from a replay world of a showcase organization (scripts/record-story.mjs) and read by a
 * person before it is published. It never comes from a live floor. Without one the hero
 * plays the fork's synthetic demo (scripts/demo-story.mjs writes it as a story too).
 *
 *   { "version": 1, "name": "showroom", "title": "…", "lang": "de",
 *     "world": { "id": "showroom", "name": "Showroom" },
 *     "duration": 95000,
 *     "events": [ { "t": 0, "event": { "type": "join", "agent": "leon", … } }, … ] }
 *
 * Events are the floor's inbound events (shared/protocol.js normalises them as the server
 * does), so anything a floor accepts a story can hold, and nothing more.
 */
import { applyEvent, createState, normalizeEvent } from '../../shared/protocol.js';
import type { FloorEvent, WorldState } from '../../shared/protocol';

export interface StoryEvent {
  t: number;
  event: FloorEvent;
}

export interface Story {
  version: 1;
  name: string;
  title: string;
  lang: string;
  world: { id: string; name: string };
  duration: number;
  events: StoryEvent[];
}

const MAX_EVENTS = 5000;
const MAX_DURATION = 30 * 60 * 1000;

/** Check and normalise a story file. Null when it is not one. */
export function parseStory(raw: unknown): Story | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || !Array.isArray(r.events) || r.events.length === 0 || r.events.length > MAX_EVENTS) return null;
  const events: StoryEvent[] = [];
  let last = 0;
  for (const item of r.events) {
    if (!item || typeof item !== 'object') return null;
    const { t, event } = item as { t: unknown; event: unknown };
    if (typeof t !== 'number' || !Number.isFinite(t) || t < last || t > MAX_DURATION) return null;
    last = t;
    // Pictures live on a floor's server, which a story never has.
    const ev = normalizeEvent({ ...(event as object), avatar: undefined }, 0);
    if (!ev) return null;
    events.push({ t, event: ev });
  }
  const text = (v: unknown, max: number, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);
  const w = (r.world || {}) as Record<string, unknown>;
  const duration = typeof r.duration === 'number' && r.duration >= last ? Math.min(r.duration, MAX_DURATION) : last + 4000;
  return {
    version: 1,
    name: text(r.name, 60, 'story'),
    title: text(r.title, 120, ''),
    lang: text(r.lang, 5, ''),
    world: { id: text(w.id, 40, 'story'), name: text(w.name, 80, '') },
    duration,
    events,
  };
}

export async function loadStory(url: string): Promise<Story | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return null;
    return parseStory(await res.json());
  } catch {
    return null;
  }
}

/** Everyone who ever appears in the story, in order of arrival: the office is sized for them. */
export interface Roster {
  /** Team ids in order of arrival, each with its lead (if any) and the rest in order. */
  teams: { id: string; lead: string | null; members: string[] }[];
}

export function rosterOf(story: Story): Roster {
  const state = createState();
  const order: string[] = [];
  const seen = new Map<string, { team: string; role: string; parent?: string }>();
  for (const { event } of story.events) {
    applyEvent(state, { ...event, ts: 1 });
    for (const a of Object.values(state.agents)) {
      if (!seen.has(a.id)) order.push(a.id);
      seen.set(a.id, { team: a.team, role: a.role, parent: a.parent });
    }
  }
  const teams = new Map<string, { id: string; lead: string | null; members: string[] }>();
  for (const id of order) {
    const a = seen.get(id)!;
    let t = teams.get(a.team);
    if (!t) teams.set(a.team, (t = { id: a.team, lead: null, members: [] }));
    t.members.push(id);
  }
  // The lead as the floor picks it (layout.ts SeatBook): role "lead", else whoever others report to.
  for (const t of teams.values()) {
    const lead =
      t.members.find((id) => seen.get(id)!.role.toLowerCase() === 'lead') ||
      t.members.find((id) => !seen.get(id)!.parent && t.members.some((m) => seen.get(m)!.parent === id));
    if (lead) {
      t.lead = lead;
      t.members = t.members.filter((id) => id !== lead);
    }
  }
  return { teams: [...teams.values()] };
}

/**
 * Plays a story on a timer: `onEvent` for each event in turn, `onLoop` before it starts over.
 * Pauses while nobody can see it (the page says so), so a returning visitor sees it move.
 */
export class StoryPlayer {
  private i = 0;
  private at = 0; // story time reached, ms
  private timer: number | undefined;
  private wallStart = 0;
  private running = false;
  /** Faster than recorded (1 = as recorded). */
  speed = 1;

  constructor(
    private story: Story,
    private onEvent: (ev: FloorEvent) => void,
    private onLoop: () => void,
  ) {}

  play() {
    if (this.running) return;
    this.running = true;
    this.wallStart = performance.now() - this.at / this.speed;
    this.tick();
  }

  pause() {
    if (!this.running) return;
    this.running = false;
    this.at = (performance.now() - this.wallStart) * this.speed;
    window.clearTimeout(this.timer);
  }

  private tick = () => {
    if (!this.running) return;
    const now = (performance.now() - this.wallStart) * this.speed;
    const events = this.story.events;
    while (this.i < events.length && events[this.i].t <= now) {
      this.onEvent({ ...events[this.i].event, ts: Date.now() });
      this.i++;
    }
    if (this.i >= events.length && now >= this.story.duration) {
      this.i = 0;
      this.at = 0;
      this.wallStart = performance.now();
      this.onLoop();
    }
    const next = this.i < events.length ? events[this.i].t : this.story.duration;
    this.timer = window.setTimeout(this.tick, Math.max(16, Math.min(1000, (next - now) / this.speed)));
  };
}

/** The state a story reaches, for posters and checks. */
export function stateAt(story: Story, t: number): WorldState {
  const state = createState();
  for (const { t: at, event } of story.events) {
    if (at > t) break;
    applyEvent(state, { ...event, ts: Date.now() });
  }
  return state;
}
