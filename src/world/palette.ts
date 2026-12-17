import { Color } from 'three';
import type { Status } from '../../shared/protocol';
import { BRAND, token } from '../brand';
import { FALLBACK } from '../brand/fallback';
import { t } from '../i18n';

export type ThemeName = 'light' | 'dark';

export interface WorldPalette {
  sky: string;
  skyHorizon: string;
  floor: string;
  wall: string;
  wallTrim: string;
  wood: string;
  woodDark: string;
  metal: string;
  chair: string;
  screenOff: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunColor: string;
  sunIntensity: number;
  lampIntensity: number;
  bloom: number;
  carpetLightness: number;
  carpetSaturation: number;
}

/**
 * The world's colours (NexPatch plan 028, D192, D193): warm neutrals after the brand kit's
 * tokens (--np-page, --np-card, --np-tile, --np-fg, --np-muted), so a client installation's
 * floor takes its own neutrals; the defaults are NexPatch's (design guide). Dark is our warm
 * dark (#131313 / #201f1f / #353534) under warm lamp light, not a blue night.
 * `refreshPalette(theme)` reads the tokens again after a theme change; the rest reads
 * PALETTES[theme] as before.
 */
const BASE: Record<ThemeName, WorldPalette> = {
  light: {
    sky: '#e9e4df',
    skyHorizon: '#f6f4f3',
    floor: '#ebe6e1',
    wall: '#f8f6f4',
    wallTrim: '#e2dbd5',
    wood: '#c9a77f',
    woodDark: '#8c6a4a',
    metal: '#a39b95',
    chair: '#201f1f',
    screenOff: '#1c1b1b',
    hemiSky: '#ffffff',
    hemiGround: '#d6ccc4',
    hemiIntensity: 1.55,
    sunColor: '#fff4e6',
    sunIntensity: 2.3,
    lampIntensity: 0.25,
    bloom: 0.12,
    carpetLightness: 0.84,
    carpetSaturation: 0.1,
  },
  dark: {
    sky: '#0e0e0e',
    skyHorizon: '#1c1b1b',
    floor: '#181717',
    wall: '#2a2827',
    wallTrim: '#353534',
    wood: '#6b5440',
    woodDark: '#3e3026',
    metal: '#5f5853',
    chair: '#151414',
    screenOff: '#0e0e0e',
    hemiSky: '#c9b8ad',
    hemiGround: '#1c1b1b',
    hemiIntensity: 0.7,
    sunColor: '#ffe2cc',
    sunIntensity: 0.55,
    lampIntensity: 1.6,
    bloom: 0.8,
    carpetLightness: 0.2,
    carpetSaturation: 0.08,
  },
};

export const PALETTES: Record<ThemeName, WorldPalette> = {
  light: { ...BASE.light },
  dark: { ...BASE.dark },
};

const c = (v: string) => new Color(v);
const mixHex = (a: string, b: string, k: number) => '#' + c(a).lerp(c(b), k).getHexString();

/** Re-read the brand kit's neutrals for `theme`; call after the page's data-theme changed. */
export function refreshPalette(theme: ThemeName) {
  const b = BASE[theme];
  const p = PALETTES[theme];
  const page = safe(token('page', ''), FALLBACK[theme].page);
  const card = safe(token('card', ''), FALLBACK[theme].card);
  const tile = safe(token('tile', ''), FALLBACK[theme].tile);
  if (theme === 'dark') {
    p.sky = mixHex(page, '#000000', 0.3);
    p.skyHorizon = mixHex(page, card, 0.6);
    p.floor = mixHex(page, card, 0.4);
    p.wall = mixHex(card, tile, 0.6);
    p.wallTrim = mixHex(tile, '#ffffff', 0.06);
    p.hemiGround = mixHex(page, card, 0.5);
  } else {
    p.sky = mixHex(card, tile, 0.5);
    p.skyHorizon = mixHex(page, card, 0.5);
    p.floor = mixHex(card, tile, 0.3);
    p.wall = mixHex(page, card, 0.35);
    p.wallTrim = mixHex(tile, '#000000', 0.04);
    p.hemiGround = mixHex(tile, '#a08a7a', 0.25);
  }
  for (const k of ['wood', 'woodDark', 'metal', 'chair', 'screenOff', 'hemiSky', 'hemiIntensity', 'sunColor', 'sunIntensity', 'lampIntensity', 'bloom', 'carpetLightness', 'carpetSaturation'] as const) {
    (p as unknown as Record<string, unknown>)[k] = b[k];
  }
  refreshStatus(theme);
}

/** A colour from a token if three.js can read it (hex or rgb()); else the fallback. */
function safe(v: string, fallback: string) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) || /^rgb\(/i.test(v) ? v : fallback;
}

/**
 * Status colours (D193, plan 043 D300): the style guide's agent states from the brand kit,
 * working (thinking shares it and differs by motion), needs you (waiting) and done; error is
 * the kit's red, idle its muted colour. STATUS_COLORS follows the page's theme (HUD, 3D
 * rings) and reads the installation's tokens; screens are always dark and whiteboards always
 * light, so they ask for their own set. Values without a kit: src/brand/fallback.ts.
 */
function statusSet(v: (name: 'muted' | 'page' | 'red' | 'state-working' | 'state-needs' | 'state-done') => string): Record<Status, string> {
  return {
    idle: v('muted'),
    thinking: v('state-working'),
    working: v('state-working'),
    waiting: v('state-needs'),
    done: v('state-done'),
    error: v('red'),
    offline: mixHex(v('muted'), v('page'), 0.45),
  };
}

const STATUS_BASE: Record<ThemeName, Record<Status, string>> = {
  light: statusSet((n) => FALLBACK.light[n]),
  dark: statusSet((n) => FALLBACK.dark[n]),
};

export const STATUS_COLORS: Record<Status, string> = { ...STATUS_BASE.light };
let statusTheme: ThemeName = 'light';

function refreshStatus(theme: ThemeName) {
  statusTheme = theme;
  Object.assign(STATUS_COLORS, statusSet((n) => safe(token(n, ''), FALLBACK[theme][n])));
}

/** The status colours on a given ground: 'dark' for screens, 'light' for whiteboards. */
export function statusColors(ground: ThemeName) {
  if (ground === statusTheme) return STATUS_COLORS;
  const set = STATUS_BASE[ground];
  // brand.json's states are the installation's dark values (infra stacks/floor, plan 035).
  if (ground === 'dark' && BRAND.states) return { ...set, working: BRAND.states.working, thinking: BRAND.states.working, waiting: BRAND.states.needs, done: BRAND.states.done };
  return set;
}

export function statusLabel(status: Status) {
  return t(`status.${status}` as Parameters<typeof t>[0]);
}

/** The installation's filled accent (BRAND.accent; ours: UI orange #ff571a). */
export function accent() {
  return BRAND.accent;
}

/** Shirt colours: six muted, warm tones; the lead wears the accent (D193). */
const SHIRTS = ['#5b6475', '#7a6a5d', '#4f5d56', '#8a7f72', '#3f4a5a', '#6e5a63'];
const SKIN = ['#f1c7a5', '#e0ac85', '#c68863', '#9c6644', '#7a4a2e', '#f6d5bd', '#d9a066'];
const HAIR = ['#1f1a17', '#3b2a20', '#6b4423', '#a5682a', '#d9b26f', '#b6b6b6', '#2f2f3a', '#7c2d12'];

export function hash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function shirtFor(role: string) {
  const key = role.toLowerCase();
  return key === 'lead' ? BRAND.accent : SHIRTS[hash(key) % SHIRTS.length];
}

export function looksFor(id: string) {
  const h = hash(id);
  return {
    skin: SKIN[h % SKIN.length],
    hair: HAIR[(h >>> 4) % HAIR.length],
    hairStyle: (h >>> 8) % 5,
    glasses: ((h >>> 12) & 7) === 0,
    pants: ['#2b2a29', '#3b3735', '#4a3f35', '#33363d'][(h >>> 14) % 4],
  };
}

/**
 * Team colours (D193): offices are neutral, each with a thin edge in one of three colours,
 * the installation's accent and the guide's blue and purple, in the order teams arrive
 * (protocol's TEAM_HUES), so one accent leads and no office shouts.
 */
// Keep in step with TEAM_HUES in shared/protocol.js.
const TEAM_HUES = [212, 152, 28, 340, 262, 188, 96, 8];

export function teamAccent(hue: number) {
  const i = Math.max(0, TEAM_HUES.indexOf(hue));
  return c([BRAND.accent, BRAND.secondary, BRAND.tertiary][i % 3]);
}

/** The office carpet: the theme's neutral with a breath of the team's colour. */
export function teamColor(hue: number, theme: ThemeName) {
  const p = PALETTES[theme];
  const base = theme === 'dark' ? c(p.floor).lerp(c('#ffffff'), 0.07) : c(p.floor).lerp(c('#000000'), 0.05);
  return base.lerp(teamAccent(hue), theme === 'dark' ? 0.06 : 0.08);
}

export function sourceLabel(source: string) {
  const map: Record<string, string> = {
    'claude-code': 'Claude Code',
    codex: 'Codex',
    cursor: 'Cursor',
    cli: 'CLI',
    custom: 'Custom',
  };
  return map[source] || source;
}
