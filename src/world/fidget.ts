// The small movements of a seated agent (NexPatch: natural poses): typing in bursts, glances,
// looking around, a wave now and then. People do not move in sine waves: they do something for a
// while, stop, and do it a little differently. Plain math, no Three.js, so it is tested in Node
// (test/fidget.test.mjs); Character.ts feeds the results through its joint springs.
//
// Every agent has its own random numbers, seeded from its id, so a recording shows the same
// movements every time it is made.

/** A random number source in [0, 1), the same sequence for the same seed (mulberry32). */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed from a string (FNV-1a). */
export function seedOf(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

type Rand = () => number;
const between = (r: Rand, a: number, b: number) => a + (b - a) * r();

/**
 * Typing: bursts of key taps (1.2–4 s) with pauses between them (0.4–2 s). The hands mostly take
 * turns, at uneven intervals. In some pauses the right hand goes to the mouse.
 */
export class Typist {
  /** Each hand's tap: 0 resting on the keys, 1 at the top of a tap. */
  l = 0;
  r = 0;
  /** In a burst of typing (false: a pause, hands still). */
  typing = true;
  /** The right hand on the mouse (0 or 1; the arm's spring makes the move). */
  mouse = 0;
  private left: number;
  private nextTap: number;
  private taps: { hand: 'l' | 'r'; t: number; dur: number; h: number }[] = [];
  private lastHand: 'l' | 'r' = 'r';

  constructor(private rand: Rand) {
    this.left = between(rand, 1.2, 4);
    this.nextTap = between(rand, 0, 0.15);
  }

  update(dt: number) {
    this.left -= dt;
    if (this.left <= 0) {
      this.typing = !this.typing;
      this.left = this.typing ? between(this.rand, 1.2, 4) : between(this.rand, 0.4, 2);
      this.mouse = !this.typing && this.rand() < 0.35 ? 1 : 0;
      this.nextTap = this.typing ? between(this.rand, 0.05, 0.2) : Infinity;
    }
    if (this.typing) {
      this.nextTap -= dt;
      while (this.nextTap <= 0) {
        // Mostly the other hand; sometimes the same one twice.
        const hand = this.rand() < 0.72 ? (this.lastHand === 'l' ? 'r' : 'l') : this.lastHand;
        this.lastHand = hand;
        this.taps.push({ hand, t: 0, dur: between(this.rand, 0.08, 0.14), h: between(this.rand, 0.55, 1) });
        // Now and then a longer gap: a word ends, a thought.
        this.nextTap += this.rand() < 0.12 ? between(this.rand, 0.25, 0.5) : between(this.rand, 0.07, 0.17);
      }
    }
    let l = 0, r = 0;
    for (const tap of this.taps) {
      tap.t += dt;
      const v = tap.t < tap.dur ? Math.sin((Math.PI * tap.t) / tap.dur) * tap.h : 0;
      if (tap.hand === 'l') l = Math.max(l, v);
      else r = Math.max(r, v);
    }
    this.taps = this.taps.filter((tap) => tap.t < tap.dur);
    this.l = l;
    this.r = this.mouse ? 0 : r;
  }
}

/**
 * A value that holds for a while (`hold` seconds) and then jumps somewhere else in [min, max],
 * at least `jump` away: where someone looks, how they sit. A spring turns the jump into a quick
 * movement and a rest, like a glance.
 */
export class Glance {
  value: number;
  private left: number;

  constructor(
    private rand: Rand,
    private min: number,
    private max: number,
    private hold: [number, number],
    private jump = (max - min) * 0.25,
  ) {
    this.value = between(rand, min, max);
    this.left = between(rand, hold[0], hold[1]);
  }

  update(dt: number) {
    this.left -= dt;
    if (this.left > 0) return this.value;
    this.left = between(this.rand, this.hold[0], this.hold[1]);
    // Somewhere in the range, but not within `jump` of here: below or above, by their room.
    const below = Math.max(0, this.value - this.jump - this.min);
    const above = Math.max(0, this.max - (this.value + this.jump));
    const u = this.rand() * (below + above);
    if (below + above <= 0) this.value = between(this.rand, this.min, this.max);
    else this.value = u < below ? this.min + u : this.value + this.jump + (u - below);
    return this.value;
  }
}

/**
 * Something done now and then: on for `on` seconds, then off for `off` seconds, each a little
 * different every time (a wave, a stretch).
 */
export class Bouts {
  on = false;
  /** Seconds since the current bout began. */
  t = 0;
  private left: number;

  constructor(
    private rand: Rand,
    private onFor: [number, number],
    private offFor: [number, number],
    startOn = true,
  ) {
    this.on = startOn;
    this.left = startOn ? between(rand, onFor[0], onFor[1]) : between(rand, offFor[0], offFor[1]);
  }

  update(dt: number) {
    this.left -= dt;
    this.t += dt;
    if (this.left <= 0) {
      this.on = !this.on;
      this.t = 0;
      const [a, b] = this.on ? this.onFor : this.offFor;
      this.left = between(this.rand, a, b);
    }
    return this.on;
  }
}
