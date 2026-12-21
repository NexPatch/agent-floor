/**
 * The agent figure as data (NexPatch infra plan 050, D355): which simple shapes, in which
 * colour, where, for a look. No Three.js here, so every renderer builds the same figure:
 * the agent floor through its batching kit, videos through buildFigure (three.ts).
 *
 * Units are metres; the figure faces -z. Groups are the joints the floor animates.
 */
import { lookColours, type Look } from './vocabulary.ts';

export type Shape =
  | { kind: 'box'; w: number; h: number; d: number }
  | { kind: 'rbox'; w: number; h: number; d: number; r: number }
  | { kind: 'sphere'; r: number; ws?: number; hs?: number }
  | { kind: 'hemi'; r: number }
  | { kind: 'capsule'; r: number; l: number }
  | { kind: 'cyl'; rt: number; rb: number; h: number; s?: number }
  | { kind: 'torus'; r: number; tube: number; rs: number; ts: number; arc?: number };

export type GroupName = 'torso' | 'head' | 'eyes' | 'armL' | 'armR' | 'legL' | 'legR' | 'shinL' | 'shinR';
/** Elbow and wrist: only with `arms: 'jointed'`. */
export type ArmJoint = 'foreL' | 'foreR' | 'handL' | 'handR';

export interface Part {
  group: GroupName | ArmJoint;
  shape: Shape;
  colour: string;
  roughness?: number;
  at: [number, number, number];
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  /** Casts a shadow (default: the renderer decides). */
  cast?: boolean;
}

export interface FigureSpec {
  /** Each joint: its parent ('body' is the figure's root group) and its offset there. */
  joints: Record<GroupName, { parent: GroupName | 'body'; at: [number, number, number] }> &
    Partial<Record<ArmJoint, { parent: GroupName | ArmJoint; at: [number, number, number] }>>;
  parts: Part[];
}

export interface FigureOptions {
  /** The installation's accent, for the `accent` colour and the headset's light. */
  accent: string;
  /** A team lead wears a headset. */
  lead?: boolean;
  /**
   * 'straight' (default): each arm is one piece, as the floor animates and batches it.
   * 'jointed': elbow, wrist and a thumb, for close views (videos). Looks the same at rest.
   */
  arms?: 'straight' | 'jointed';
}

/** Shoulder to elbow, and elbow to wrist, of a jointed arm. The hand's centre is HAND below the wrist. */
export const UPPER_ARM = 0.165;
export const FOREARM = 0.135;
export const HAND = 0.03;

const DARK = '#1c1b1b';
const CHEEK = '#f19a8a';
const LINEN = '#ece8e4';

/** A colour darker by `f` (0..1), for seams and lapels. */
export function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v * (1 - f)).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

/** Worn personal props are part of the figure; others are held props of the video library. */
export const WORN_PROPS = ['headset'] as const;

export function describeFigure(look: Look, opts: FigureOptions): FigureSpec {
  const col = lookColours(look, opts.accent);
  const parts: Part[] = [];
  const add = (group: Part['group'], shape: Shape, colour: string, at: [number, number, number], o: Partial<Part> = {}) =>
    parts.push({ group, shape, colour, at, ...o });
  const SKIN = { roughness: 0.7 };
  const HAIR = { roughness: 0.9 };

  // Torso: outfit capsule with a little collar of skin.
  add('torso', { kind: 'capsule', r: 0.2, l: 0.2 }, col.outfit, [0, 0, 0]);
  add('torso', { kind: 'cyl', rt: 0.07, rb: 0.08, h: 0.06, s: 12 }, col.skin, [0, 0.22, 0], SKIN);
  if (look.outfit === 'hoodie') {
    const seam = shade(col.outfit, 0.18);
    add('torso', { kind: 'sphere', r: 0.13, ws: 12, hs: 8 }, seam, [0, 0.2, 0.1], { sx: 1.25, sy: 0.65, sz: 0.75 });
    add('torso', { kind: 'rbox', w: 0.26, h: 0.07, d: 0.04, r: 0.02 }, seam, [0, -0.12, -0.19]);
    for (const side of [-1, 1]) add('torso', { kind: 'capsule', r: 0.008, l: 0.08 }, LINEN, [side * 0.035, 0.1, -0.2], { cast: false });
  } else if (look.outfit === 'blazer') {
    add('torso', { kind: 'box', w: 0.07, h: 0.12, d: 0.02 }, LINEN, [0, 0.13, -0.19], { cast: false });
    for (const side of [-1, 1])
      add('torso', { kind: 'box', w: 0.035, h: 0.16, d: 0.02 }, shade(col.outfit, 0.3), [side * 0.05, 0.1, -0.197], { rz: -side * 0.3, cast: false });
    for (const y of [-0.02, -0.08]) add('torso', { kind: 'sphere', r: 0.012, ws: 8, hs: 6 }, DARK, [0, y, -0.2], { cast: false });
  }

  // Head: face, cheeks, hair, accessories. Eyes are their own group so they can blink.
  add('head', { kind: 'sphere', r: 0.25 }, col.skin, [0, 0, 0], SKIN);
  for (const side of [-1, 1])
    add('head', { kind: 'sphere', r: 0.035, ws: 8, hs: 6 }, CHEEK, [side * 0.14, -0.06, -0.2], { roughness: 0.9, sx: 1, sy: 0.6, sz: 0.4, cast: false });
  const style = look.hair_style;
  add('head', { kind: 'hemi', r: 0.268 }, style === 'beanie' ? col.outfit : col.hair, [0, 0.02, 0.02], { rx: -0.32, ...(style === 'beanie' ? {} : HAIR) });
  if (style === 'bun') add('head', { kind: 'sphere', r: 0.1 }, col.hair, [0, 0.22, 0.14], HAIR);
  if (style === 'long') add('head', { kind: 'rbox', w: 0.46, h: 0.36, d: 0.16, r: 0.07 }, col.hair, [0, -0.1, 0.13], HAIR);
  if (style === 'curls') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add('head', { kind: 'sphere', r: 0.075, ws: 8, hs: 6 }, col.hair, [Math.cos(a) * 0.12, 0.24, Math.sin(a) * 0.12 + 0.03], HAIR);
    }
  }
  if (style === 'beanie') {
    add('head', { kind: 'cyl', rt: 0.272, rb: 0.272, h: 0.06, s: 18 }, col.hair, [0, 0.06, 0.02], { rx: -0.32, ...HAIR });
    add('head', { kind: 'sphere', r: 0.06, ws: 8, hs: 6 }, col.hair, [0, 0.29, 0.08], HAIR);
  }
  if (look.glasses) {
    for (const side of [-1, 1])
      add('head', { kind: 'torus', r: 0.055, tube: 0.012, rs: 5, ts: 14 }, DARK, [side * 0.085, 0.02, -0.235], { roughness: 0.4, cast: false });
    add('head', { kind: 'box', w: 0.06, h: 0.012, d: 0.012 }, DARK, [0, 0.03, -0.24], { roughness: 0.4, cast: false });
  }
  if (opts.lead || look.prop === 'headset') {
    add('head', { kind: 'torus', r: 0.27, tube: 0.018, rs: 6, ts: 20, arc: Math.PI }, DARK, [0, 0.02, 0], { roughness: 0.4 });
    for (const side of [-1, 1])
      add('head', { kind: 'cyl', rt: 0.07, rb: 0.07, h: 0.06, s: 12 }, DARK, [side * 0.26, 0, 0], { roughness: 0.4, rz: Math.PI / 2 });
    add('head', { kind: 'capsule', r: 0.012, l: 0.16 }, DARK, [-0.2, -0.12, -0.12], { roughness: 0.4, rx: 0.6, rz: 0.9 });
    add('head', { kind: 'sphere', r: 0.025, ws: 8, hs: 6 }, opts.accent, [-0.13, -0.17, -0.2]);
  }
  for (const side of [-1, 1]) add('eyes', { kind: 'sphere', r: 0.034, ws: 8, hs: 6 }, DARK, [side * 0.085, 0, 0], { roughness: 0.4, cast: false });

  // Arms hang from shoulder pivots; legs from the hip, shins from the knee.
  const jointed = opts.arms === 'jointed';
  for (const side of ['L', 'R'] as const) {
    if (!jointed) {
      add(`arm${side}`, { kind: 'capsule', r: 0.062, l: 0.24 }, col.outfit, [0, -0.16, 0]);
      add(`arm${side}`, { kind: 'sphere', r: 0.07, ws: 10, hs: 8 }, col.skin, [0, -0.33, 0], SKIN);
      continue;
    }
    // Both capsules end in a ball at the elbow, so it stays round at every bend.
    add(`arm${side}`, { kind: 'capsule', r: 0.062, l: UPPER_ARM - 0.04 }, col.outfit, [0, -(UPPER_ARM + 0.04) / 2, 0]);
    add(`fore${side}`, { kind: 'capsule', r: 0.0615, l: FOREARM - 0.03 }, col.outfit, [0, -(FOREARM - 0.03) / 2, 0]);
    add(`hand${side}`, { kind: 'sphere', r: 0.07, ws: 14, hs: 10 }, col.skin, [0, -HAND, 0], SKIN);
    // The thumb points forward (-z) when the arm hangs, up when the forearm points forward.
    add(`hand${side}`, { kind: 'capsule', r: 0.024, l: 0.06 }, col.skin, [0, -HAND + 0.004, -0.08], { ...SKIN, rx: Math.PI / 2 - 0.3 });
  }
  for (const g of ['legL', 'legR'] as const) add(g, { kind: 'capsule', r: 0.078, l: 0.2 }, col.trousers, [0, -0.14, 0]);
  for (const g of ['shinL', 'shinR'] as const) {
    add(g, { kind: 'capsule', r: 0.07, l: 0.18 }, col.trousers, [0, -0.12, 0]);
    add(g, { kind: 'rbox', w: 0.13, h: 0.08, d: 0.2, r: 0.035 }, DARK, [0, -0.26, -0.04], { roughness: 0.4 });
  }

  return {
    joints: {
      torso: { parent: 'body', at: [0, 0.3, 0] },
      head: { parent: 'torso', at: [0, 0.52, 0] },
      eyes: { parent: 'head', at: [0, 0.02, -0.228] },
      armL: { parent: 'torso', at: [-0.255, 0.14, 0] },
      armR: { parent: 'torso', at: [0.255, 0.14, 0] },
      legL: { parent: 'body', at: [-0.1, 0.08, 0] },
      legR: { parent: 'body', at: [0.1, 0.08, 0] },
      shinL: { parent: 'legL', at: [0, -0.3, 0] },
      shinR: { parent: 'legR', at: [0, -0.3, 0] },
      ...(jointed && {
        foreL: { parent: 'armL', at: [0, -UPPER_ARM, 0] },
        foreR: { parent: 'armR', at: [0, -UPPER_ARM, 0] },
        handL: { parent: 'foreL', at: [0, -FOREARM, 0] },
        handR: { parent: 'foreR', at: [0, -FOREARM, 0] },
      }),
    },
    parts,
  };
}
