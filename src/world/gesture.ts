// Hand-overs (NexPatch: natural hand-overs): the sender throws the paper plane, the receiver
// watches it come and catches it. Plain math, no Three.js, so it is tested in Node
// (test/gesture.test.mjs); Character.ts feeds the poses through its joint springs and
// World.ts launches the plane at the release.
//
// Angles are the arm's rotations as in Character.ts: x forward (positive raises the arm in
// front), z sideways (negative lifts the right arm out). The throw uses the right arm.

/** When the plane leaves the hand, seconds after the throw begins. */
export const RELEASE = 0.5;
/** When the throw is over and the arm is back to whatever the agent was doing. */
export const THROW_END = 1.1;
/** The catching hand goes up this long before the plane arrives. */
export const REACH_BEFORE = 0.45;
/** After the catch: the hand comes in and the head nods, for this long. */
export const CATCH_END = 0.6;

export interface ArmPose {
  /** The right arm's target, or null: the agent's own pose. */
  rx: number;
  rz: number;
  /** Torso: lean forward (+) and turn toward the throwing side (+). */
  lean: number;
  twist: number;
  /** The arm moves fast (the throw itself): Character tightens the arm's spring. */
  snap: boolean;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
const ease = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};

/**
 * The throw, `t` seconds after it began. It turns toward the receiver first (the body's own
 * turn), then winds up: the arm goes back and out, the shoulders turn with it, the body leans
 * back a little. Then the throw: the arm whips forward and up, the shoulders turn through, the
 * body leans in; the plane leaves at RELEASE. The arm follows through and comes back down.
 * Null before 0 and after THROW_END.
 */
export function throwPose(t: number): ArmPose | null {
  if (t < 0 || t > THROW_END) return null;
  // Hands come off the keys (they rest at about 1.2) and the turn finishes.
  if (t < 0.15) return { rx: lerp(0.9, 0.5, ease(t / 0.15)), rz: -0.15, lean: 0, twist: 0, snap: false };
  if (t < 0.4) {
    // Wind-up.
    const u = ease((t - 0.15) / 0.25);
    return { rx: lerp(0.5, -0.55, u), rz: lerp(-0.15, -0.45, u), lean: lerp(0, -0.06, u), twist: lerp(0, 0.22, u), snap: false };
  }
  if (t < 0.62) {
    // The throw: fast, the release in the middle of it.
    const u = ease((t - 0.4) / 0.22);
    return { rx: lerp(-0.55, 1.95, u), rz: lerp(-0.45, -0.12, u), lean: lerp(-0.06, 0.14, u), twist: lerp(0.22, -0.18, u), snap: true };
  }
  // Follow-through and back.
  const u = ease((t - 0.62) / (THROW_END - 0.62));
  return { rx: lerp(1.95, 0.9, u), rz: -0.12, lean: lerp(0.14, 0, u), twist: lerp(-0.18, 0, u), snap: false };
}

/**
 * The catch, by the time to the plane's arrival (`toLand`, negative once it has landed). The
 * hand goes up in front of the face REACH_BEFORE ahead, open; at the landing it takes the
 * plane and pulls it in to the chest. Null outside that time.
 */
export function catchPose(toLand: number): ArmPose | null {
  if (toLand > REACH_BEFORE || toLand < -CATCH_END) return null;
  if (toLand >= 0) {
    const u = ease(1 - toLand / REACH_BEFORE);
    // From about where a working or idle hand is, straight up.
    return { rx: lerp(1.1, 2.15, u), rz: lerp(-0.1, -0.3, u), lean: lerp(0, -0.04, u), twist: 0, snap: false };
  }
  const u = ease(-toLand / CATCH_END);
  return { rx: lerp(2.15, 1.2, u), rz: lerp(-0.3, 0.35, u), lean: lerp(-0.04, 0.05, u), twist: 0, snap: false };
}

/** The nod after a catch: the head dips and comes back, `t` seconds after the landing. */
export function nod(t: number) {
  if (t < 0 || t > 0.55) return 0;
  return Math.sin((Math.PI * t) / 0.55) * 0.22;
}
