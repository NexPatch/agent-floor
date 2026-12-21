// How an agent walks (NexPatch: natural walking). Plain math, no Three.js, so it is tested in
// Node (test/gait.test.mjs) and used by Character.ts:
//
// - routes: corners become short curves, and each point knows how fast it may be passed;
// - speed: the agent speeds up and slows down instead of starting and stopping at full pace,
//   slows for corners and comes to a stop at the end;
// - steps: the legs follow the distance walked, so a foot on the ground stays where it is.

/** A point of a walk on the floor (room-local x and z). */
export interface Waypoint {
  x: number;
  z: number;
  /** Fastest speed at this point (m/s): lower in a curve, 0 at the end. */
  vmax: number;
  /** How many of the original route's waypoints are behind the agent once it reaches this point. */
  passes: number;
}

/** Hip to the sole of the shoe (the figure's leg: thigh 0.30 + shin and shoe 0.26). */
export const LEG = 0.56;
/** Speeding up and slowing down (m/s²). */
export const ACCEL = 2.8;
export const DECEL = 3.0;
/** Sideways acceleration a curve allows (m/s²): sets how much an agent slows for a corner. */
const LATERAL = 3.6;
/** The slowest an agent passes through a sharp corner. */
const CORNER_MIN = 0.55;
/** Below this an agent still moves on: it never creeps the last centimetres. */
const CREEP = 0.18;

/**
 * Round a route's corners. `start` is where the agent stands, `route` the waypoints ahead (the
 * last one is the goal and stays exact). A corner is replaced by a short curve that starts and
 * ends at most `radius` before and after it, on the inner side, so the walk never leaves the
 * triangle of the two legs at the corner: it cannot swing out into a wall it did not touch before.
 */
export function roundRoute(start: { x: number; z: number }, route: [number, number][], radius = 0.7, samples = 6): Waypoint[] {
  const pts: [number, number][] = [[start.x, start.z], ...route];
  // Points on top of the one before have no direction: drop them, but count them as passed
  // together with the next one (the floor counts waypoints to re-plan a walk, Character.replan).
  const clean: [number, number][] = [pts[0]];
  const count: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const [px, pz] = clean[clean.length - 1];
    if (Math.hypot(pts[i][0] - px, pts[i][1] - pz) < 1e-3) {
      count[count.length - 1]++;
      continue;
    }
    clean.push(pts[i]);
    count.push(1);
  }
  const out: Waypoint[] = [];
  // Waypoints at the start point itself are passed with the first point ahead.
  let carry = count[0];
  const passes = (i: number) => {
    const n = count[i] + carry;
    carry = 0;
    return n;
  };
  if (clean.length === 1) return route.length ? [{ x: start.x, z: start.z, vmax: 0, passes: carry }] : [];
  for (let i = 1; i < clean.length; i++) {
    const b = clean[i];
    const last = i === clean.length - 1;
    if (last) {
      out.push({ x: b[0], z: b[1], vmax: 0, passes: passes(i) });
      break;
    }
    const a = clean[i - 1];
    const c = clean[i + 1];
    const abx = b[0] - a[0], abz = b[1] - a[1];
    const bcx = c[0] - b[0], bcz = c[1] - b[1];
    const lab = Math.hypot(abx, abz), lbc = Math.hypot(bcx, bcz);
    const ux = abx / lab, uz = abz / lab, vx = bcx / lbc, vz = bcz / lbc;
    // Turn angle at the corner: 0 straight on, π back the way it came.
    const turn = Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz)));
    if (turn < 0.05) {
      out.push({ x: b[0], z: b[1], vmax: Infinity, passes: passes(i) });
      continue;
    }
    // Leave half of each leg to the neighbouring corners.
    const r = Math.min(radius, lab / 2, lbc / 2);
    // Radius of the curve through the corner: a tangent distance r with this turn.
    const R = r * Math.tan((Math.PI - turn) / 2);
    const vmax = Math.max(CORNER_MIN, Math.sqrt(LATERAL * Math.max(R, 0)));
    const p1x = b[0] - ux * r, p1z = b[1] - uz * r;
    const p2x = b[0] + vx * r, p2z = b[1] + vz * r;
    const n = passes(i);
    for (let k = 0; k <= samples; k++) {
      const t = k / samples;
      // Quadratic Bézier from p1 over the corner to p2: tangent to both legs.
      const w0 = (1 - t) * (1 - t), w1 = 2 * (1 - t) * t, w2 = t * t;
      out.push({
        x: w0 * p1x + w1 * b[0] + w2 * p2x,
        z: w0 * p1z + w1 * b[1] + w2 * p2z,
        vmax: k === 0 ? Infinity : vmax,
        passes: k === samples ? n : 0,
      });
    }
  }
  return out;
}

/** The route's length from `from` through every point. */
export function routeLength(from: { x: number; z: number }, path: Waypoint[]) {
  let len = 0;
  let px = from.x, pz = from.z;
  for (const p of path) {
    len += Math.hypot(p.x - px, p.z - pz);
    px = p.x;
    pz = p.z;
  }
  return len;
}

/**
 * The speed to aim for now: no faster than `cruise`, and slow enough to brake in time for every
 * point ahead (its `vmax`), the end included. Looks only as far as braking from `cruise` needs.
 */
export function allowedSpeed(from: { x: number; z: number }, path: Waypoint[], cruise: number) {
  const reach = (cruise * cruise) / (2 * DECEL) + 0.5;
  let v = cruise;
  let d = 0;
  let px = from.x, pz = from.z;
  for (const p of path) {
    d += Math.hypot(p.x - px, p.z - pz);
    px = p.x;
    pz = p.z;
    if (Number.isFinite(p.vmax)) v = Math.min(v, Math.sqrt(p.vmax * p.vmax + 2 * DECEL * d));
    if (d > reach) break;
  }
  return Math.max(Math.min(CREEP, cruise), v);
}

/** One step of the speed: up with ACCEL toward `target`, down at once (the plan already brakes in time). */
export function nextSpeed(v: number, target: number, dt: number) {
  return v < target ? Math.min(target, v + ACCEL * dt) : target;
}

/**
 * How the agent moves at a speed. For legs this short (0.56 m) walking ends at about 2 m/s, so a
 * faster agent jogs: longer steps and each foot on the floor for less of the stride (`duty`), with
 * a moment in the air between steps. `run` is 0 walking, 1 jogging, in between a blend.
 */
export function gaitFor(v: number) {
  const run = smooth(1.9, 2.6, v);
  const walk = 0.3 + 0.075 * Math.min(v, 2.6);
  const jog = Math.max(v, 1.9) / 4.4;
  return { step: walk + (jog - walk) * run, duty: 0.5 - 0.2 * run, run };
}

/** Step length (m) at a speed. */
export function stepLength(v: number) {
  return gaitFor(v).step;
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Thigh (hip to knee) and shin with shoe (knee to sole) of the figure. */
export const THIGH = 0.3;
export const SHIN = 0.26;
/** How much of the up and down of stiff legs the hip keeps (the knee takes the rest). */
const BOB = 0.85;
/** The leg is never quite straight: a straight knee snaps when it starts to bend. */
const REACH = LEG * 0.995;
/** How high a swinging foot lifts. */
const LIFT = 0.07;

/** Hip and knee angles that put the sole `ahead` m in front of and `down` m below the hip. */
export function reach(ahead: number, down: number) {
  const d = Math.min(THIGH + SHIN - 1e-6, Math.hypot(ahead, down));
  const knee = Math.acos(Math.max(-1, Math.min(1, (d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN))));
  const bend = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))));
  return { thigh: Math.atan2(ahead, down) + bend, knee };
}

/**
 * The legs at a moment of the walk. `phase` counts strides (two steps): for the first `duty` of
 * it the left foot is on the floor and moves back under the hip as the body passes over it, then
 * it swings forward, lifted. The right leg is half a stride behind. Walking (`duty` 0.5) one foot
 * is always down; jogging (less) both are up for a moment. `step` is the current step length.
 *
 * A foot on the floor stays put: its distance in front of the hip falls exactly as the body
 * moves on, and hip and knee are solved to reach it (`reach`), so the feet do not slide. The hip
 * rises a little over the planted foot (BOB) and floats between steps when jogging. Angles are
 * rotations around x, positive = forward; `knee` bends the shin back. `drop` is how far the hip is
 * below standing height.
 */
export function legs(phase: number, step: number, duty = 0.5) {
  // The body moves two steps a stride; a foot is down for `duty` of it.
  const half = Math.min(duty * step, REACH * 0.6);
  const low = Math.sqrt(REACH * REACH - half * half);
  const run = (0.5 - duty) / 0.2;
  const stanceAhead = (p: number) => half * (1 - (2 * p) / duty);
  const wrap = (p: number) => ((p % 1) + 1) % 1;
  const pl = wrap(phase), pr = wrap(phase + 0.5);
  let hip: number;
  if (pl < duty || pr < duty) {
    const onFloor = stanceAhead(pl < duty ? pl : pr);
    hip = low + BOB * (Math.sqrt(REACH * REACH - onFloor * onFloor) - low);
  } else {
    // Both feet up (jogging): a small float from one step to the next.
    const w = ((pl < 0.5 ? pl : pl - 0.5) - duty) / (0.5 - duty);
    hip = low + Math.sin(Math.PI * w) * 0.025 * run;
  }
  const one = (p: number) => {
    if (p < duty) {
      const ahead = stanceAhead(p);
      return { ...reach(ahead, hip), down: true, ahead };
    }
    // In the air: back to the front, eased, lifted most halfway (higher when jogging).
    const u = (p - duty) / (1 - duty);
    const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    const ahead = half * (-1 + 2 * e);
    return { ...reach(ahead, hip - Math.sin(Math.PI * u) * LIFT * (1 + 1.6 * run)), down: false, ahead };
  };
  return { l: one(pl), r: one(pr), drop: LEG - hip, run };
}
