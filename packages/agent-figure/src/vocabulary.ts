/**
 * The look vocabulary (NexPatch infra plan 050, D353): the names a `looks.toml` may use and
 * the values they stand for. Looks are written in names, never in colour values, so this
 * file is the only place that turns a name into a colour.
 *
 * The lists keep the order of the agent floor's old palette, so an agent without a look
 * (lookFromHash) is drawn exactly as before.
 */

export const SKIN = {
  light: '#f1c7a5',
  warm: '#e0ac85',
  tan: '#c68863',
  brown: '#9c6644',
  deep: '#7a4a2e',
  porcelain: '#f6d5bd',
  honey: '#d9a066',
} as const;

export const HAIR = {
  black: '#1f1a17',
  'dark-brown': '#3b2a20',
  brown: '#6b4423',
  auburn: '#a5682a',
  blond: '#d9b26f',
  grey: '#b6b6b6',
  'blue-black': '#2f2f3a',
  red: '#7c2d12',
} as const;

export const HAIR_STYLES = ['short', 'bun', 'long', 'curls', 'beanie'] as const;

/** Signature colours: six muted, warm tones and the installation's accent. */
export const COLOURS = {
  slate: '#5b6475',
  taupe: '#7a6a5d',
  sage: '#4f5d56',
  sand: '#8a7f72',
  navy: '#3f4a5a',
  mauve: '#6e5a63',
  accent: null, // the installation's accent, given when building
} as const;

export const TROUSERS = {
  charcoal: '#2b2a29',
  graphite: '#3b3735',
  brown: '#4a3f35',
  ink: '#33363d',
} as const;

export const OUTFITS = ['shirt', 'hoodie', 'blazer'] as const;
export const POSES = ['standing', 'seated', 'presenting'] as const;

export type Skin = keyof typeof SKIN;
export type Hair = keyof typeof HAIR;
export type HairStyle = (typeof HAIR_STYLES)[number];
export type Colour = keyof typeof COLOURS;
export type Trousers = keyof typeof TROUSERS;
export type Outfit = (typeof OUTFITS)[number];
export type Pose = (typeof POSES)[number];

/** A complete look, in names. */
export interface Look {
  skin: Skin;
  hair: Hair;
  hair_style: HairStyle;
  glasses: boolean;
  outfit: Outfit;
  colour: Colour;
  trousers: Trousers;
  /** A personal prop of NexPatch/studio-templates props.toml [personal]; worn ones are drawn. */
  prop?: string;
  pose?: Pose;
}

const PROP_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

const has = (table: object, key: unknown): boolean =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);

/**
 * The valid part of a look from anywhere (an event, a manifest): known keys with known
 * names only. Unknown keys and names are left out (and listed in `problems`), never guessed.
 */
export function parseLook(raw: unknown, problems: string[] = []): Partial<Look> {
  const out: Partial<Look> = {};
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  const pick = <K extends keyof Look>(key: K, ok: boolean) => {
    if (r[key] === undefined) return;
    if (ok) out[key] = r[key] as Look[K];
    else problems.push(`${key}: unknown ${JSON.stringify(r[key])}`);
  };
  pick('skin', has(SKIN, r.skin));
  pick('hair', has(HAIR, r.hair));
  pick('hair_style', (HAIR_STYLES as readonly unknown[]).includes(r.hair_style));
  pick('glasses', typeof r.glasses === 'boolean');
  pick('outfit', (OUTFITS as readonly unknown[]).includes(r.outfit));
  pick('colour', has(COLOURS, r.colour));
  pick('trousers', has(TROUSERS, r.trousers));
  pick('prop', typeof r.prop === 'string' && PROP_RE.test(r.prop));
  pick('pose', (POSES as readonly unknown[]).includes(r.pose));
  for (const k of Object.keys(r)) if (!LOOK_KEYS.includes(k as keyof Look)) problems.push(`${k}: not a look key`);
  return out;
}

const LOOK_KEYS: (keyof Look)[] = ['skin', 'hair', 'hair_style', 'glasses', 'outfit', 'colour', 'trousers', 'prop', 'pose'];

/** FNV-1a, as the agent floor has always used for looks. */
export function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const nth = <T extends object>(table: T, i: number) => Object.keys(table)[i % Object.keys(table).length] as keyof T;

/** The colour a role wears when no look names one: the lead the accent, others by the role's hash. */
export function colourForRole(role: string): Colour {
  const key = role.toLowerCase();
  if (key === 'lead') return 'accent';
  return nth(COLOURS, hash(key) % 6) as Colour; // the six muted tones, not the accent
}

/** The look of an agent nobody chose one for: from a hash of its id (the floor's old look). */
export function lookFromHash(id: string, role = ''): Look {
  const h = hash(id);
  return {
    skin: nth(SKIN, h % 7) as Skin,
    hair: nth(HAIR, (h >>> 4) % 8) as Hair,
    hair_style: HAIR_STYLES[(h >>> 8) % 5],
    glasses: ((h >>> 12) & 7) === 0,
    outfit: 'shirt',
    colour: colourForRole(role),
    trousers: nth(TROUSERS, (h >>> 14) % 4) as Trousers,
  };
}

/** An agent's look: the chosen one where it names a part, the hash look for the rest. */
export function lookFor(agent: { id: string; role?: string; look?: unknown }): Look {
  return { ...lookFromHash(agent.id, agent.role ?? ''), ...parseLook(agent.look) };
}

/** The colour values of a look; `accent` is the installation's accent colour. */
export function lookColours(look: Look, accent: string) {
  return {
    skin: SKIN[look.skin],
    hair: HAIR[look.hair],
    outfit: COLOURS[look.colour] ?? accent,
    trousers: TROUSERS[look.trousers],
  };
}
