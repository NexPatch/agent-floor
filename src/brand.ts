/**
 * The floor's brand: name, marks, colours, fonts and language (NexPatch plans 027 and 028).
 *
 * The defaults are neutral (NexPatch/infra plan 061, D445): the product's own name, a plain
 * mark, greys and the device's fonts, never a company's look. An installation replaces them without a new image (plan 028, D191): its host mounts
 * `/brand/brand.json` (and the brand kit's `tokens.css`, logos and icon next to it) over the
 * empty file in public/brand/. `loadBrand()` reads them once, before the scene is built, so
 * everything else reads BRAND synchronously.
 *
 * brand.json (every key optional):
 *   name        the organization's name on the sign, in the top bar and the title
 *   language    "en" or "de": the floor's own words
 *   accent      filled accent for the 3D world and buttons (lead's shirt, selection, lamps)
 *   secondary, tertiary   the two other team colours (one dominant accent, D193)
 *   tokens      URL of the brand kit's tokens.css (--np-*), same origin
 *   icon        URL of the square mark (SVG), same origin
 *   logo, logoDark   URL of the full logo for light and dark grounds, same origin
 *   docs        URL of the floor's page in the installation's documentation
 *   fonts       URL of the brand kit's fonts.css (/_brand/fonts.css, D241), same origin
 *   guide       URL of the installation's style guide (/_brand/guide.html, D242), same origin
 *   states      the agent-state colours for the 3D world: { working, needs, done } (dark)
 * Fonts, corners, glass and the agent states of the interface come from tokens.css (plan 043,
 * D300); without a kit, src/brand/fallback.* (generated from app-kit) stands in.
 */
import markSvg from './brand/mark.svg?raw';
import { FALLBACK } from './brand/fallback';

export type Language = 'en' | 'de';

export interface Brand {
  name: string;
  product: string;
  /** The filled accent: buttons, the lead's shirt, the selection, lamps. */
  accent: string;
  /** Team colours two and three. */
  secondary: string;
  tertiary: string;
  /** The kit's three soft colours (--np-glow-1..3): the way line, posters, code on screens. */
  glows: [string, string, string];
  ink: string;
  language: Language;
  docs: string;
  fontDisplay: string;
  fontUi: string;
  fontMono: string;
  markSvg: string;
  /** The installation's mark and logos, when it has some (drawn instead of markSvg). */
  icon: HTMLImageElement | null;
  logoLight: HTMLImageElement | null;
  logoDark: HTMLImageElement | null;
  /** The installation's icon as a URL, for <img> in the top bar. */
  iconUrl: string;
  /** True when the installation's tokens.css is loaded (the HUD then follows it). */
  tokens: boolean;
  /** The installation's style guide, when it has one (About sheet). */
  guide: string;
  /** Agent-state colours from brand.json for the 3D world (dark ground); null: the tokens'. */
  states: { working: string; needs: string; done: string } | null;
}

export const BRAND: Brand = {
  name: 'Agent Floor',
  product: 'Agent Floor',
  accent: FALLBACK.dark.accent,
  secondary: FALLBACK.dark['glow-2'],
  tertiary: FALLBACK.dark['glow-3'],
  glows: [FALLBACK.light['glow-1'], FALLBACK.light['glow-2'], FALLBACK.light['glow-3']],
  ink: '#131313',
  language: 'en',
  docs: '',
  fontDisplay: FALLBACK.dark['font-heading'],
  fontUi: FALLBACK.dark.font,
  fontMono: FALLBACK.dark['font-mono'],
  markSvg,
  icon: null,
  logoLight: null,
  logoDark: null,
  iconUrl: '',
  tokens: false,
  guide: '',
  states: null,
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Only paths on this host: the floor never loads a look from elsewhere (plan 020, D132). */
function sameOrigin(url: unknown): string {
  if (typeof url !== 'string' || !url) return '';
  try {
    const u = new URL(url, location.href);
    return u.origin === location.origin ? u.pathname + u.search : '';
  } catch {
    return '';
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

function image(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return withTimeout(
    img.decode().then(
      () => (img.naturalWidth > 0 ? img : null),
      () => null,
    ),
    2500,
    null,
  );
}

function stylesheet(url: string): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  const done = new Promise<boolean>((resolve) => {
    link.onload = () => resolve(true);
    link.onerror = () => {
      link.remove();
      resolve(false);
    };
  });
  document.head.append(link);
  return withTimeout(done, 2500, false);
}

/** `?lang=de|en` overrides the installation's language (design check, a guest's wish). */
function languageFrom(...values: unknown[]): Language {
  for (const v of values) {
    const s = typeof v === 'string' ? v.toLowerCase().slice(0, 2) : '';
    if (s === 'de' || s === 'en') return s;
  }
  return 'en';
}

/**
 * Read /brand/brand.json and what it names. Never fails: the defaults stay.
 *
 * One deadline for everything (plan 043, D299): brand.json first (it names the rest), then
 * tokens, fonts and logos in parallel, then the fonts the canvases draw with. A slow or
 * missing kit costs at most `budgetMs`, not a chain of timeouts.
 */
export async function loadBrand(budgetMs = 2500) {
  const deadline = performance.now() + budgetMs;
  const left = () => Math.max(0, deadline - performance.now());
  const params = new URLSearchParams(location.search);
  let data: Record<string, unknown> = {};
  try {
    const res = await withTimeout(fetch(brandFile(), { cache: 'no-cache' }), left(), null);
    // The server answers unknown paths with the page itself: only JSON counts.
    if (res?.ok && (res.headers.get('content-type') || '').includes('json')) data = await res.json();
  } catch {
    /* no brand file: the neutral defaults */
  }
  if (typeof data.name === 'string' && data.name.trim()) BRAND.name = data.name.trim().slice(0, 60);
  for (const key of ['accent', 'secondary', 'tertiary'] as const) {
    const v = data[key];
    if (typeof v === 'string' && HEX.test(v)) BRAND[key] = v;
  }
  BRAND.language = languageFrom(params.get('lang'), data.language);
  if (typeof data.docs === 'string' && /^https:\/\//.test(data.docs)) BRAND.docs = data.docs;
  BRAND.guide = sameOrigin(data.guide);
  const st = data.states as Record<string, unknown> | undefined;
  if (st && typeof st === 'object' && ['working', 'needs', 'done'].every((k) => typeof st[k] === 'string' && HEX.test(st[k] as string))) {
    BRAND.states = { working: st.working as string, needs: st.needs as string, done: st.done as string };
  }

  const [tokens, , icon, logoLight, logoDark] = await Promise.all([
    withTimeout(stylesheet(sameOrigin(data.tokens)), left(), false),
    withTimeout(stylesheet(sameOrigin(data.fonts)), left(), false),
    withTimeout(image(sameOrigin(data.icon)), left(), null),
    withTimeout(image(sameOrigin(data.logo)), left(), null),
    withTimeout(image(sameOrigin(data.logoDark)), left(), null),
  ]);
  BRAND.tokens = tokens;
  BRAND.icon = icon;
  BRAND.iconUrl = icon ? sameOrigin(data.icon) : '';
  BRAND.logoLight = logoLight;
  BRAND.logoDark = logoDark || logoLight;
  BRAND.glows = [1, 2, 3].map((n, i) => {
    const v = token(`glow-${n}`, '');
    return HEX.test(v) ? v : BRAND.glows[i];
  }) as Brand['glows'];
  // The kit names the families (D241); the canvases draw with them, so wait for them too.
  BRAND.fontUi = token('font', BRAND.fontUi);
  BRAND.fontDisplay = token('font-heading', BRAND.fontDisplay);
  BRAND.fontMono = token('font-mono', BRAND.fontMono);
  await withTimeout(
    Promise.all([`600 24px ${BRAND.fontUi}`, `600 24px ${BRAND.fontDisplay}`, `500 20px ${BRAND.fontMono}`].map((f) => document.fonts.load(f).catch(() => []))),
    left(),
    [],
  );

  if (BRAND.iconUrl) document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', BRAND.iconUrl);
  document.documentElement.lang = BRAND.language;
  document.documentElement.style.setProperty('--accent', BRAND.accent);
  document.documentElement.style.setProperty('--accent-ink', BRAND.ink);
  document.title = brandTitle();
}

/** "Company · Agent Floor", or the product's name alone without a brand. */
export function brandTitle() {
  return BRAND.name === BRAND.product ? BRAND.product : `${BRAND.name} · ${BRAND.product}`;
}

/** Where brand.json lives: /brand/ next to the app; the hero (D296) passes its own. */
let brandPath = '/brand/brand.json';
export function setBrandFile(path: string) {
  brandPath = path;
}
function brandFile() {
  return brandPath;
}

/** The mark's paths and fills, to draw it on a canvas without loading an image. */
export function markPaths(svg: string = markSvg): { d: string; fill: string }[] {
  return [...svg.matchAll(/<path[^>]*\sd="([^"]+)"[^>]*fill="([^"]+)"/g)].map((m) => ({ d: m[1], fill: m[2] }));
}

/** Draw the mark into a square of `size` at (x, y): the installation's icon, else the plain one. */
export function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  if (BRAND.icon) {
    ctx.drawImage(BRAND.icon, x, y, size, size);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 40, size / 40);
  for (const { d, fill } of markPaths()) {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(d));
  }
  ctx.restore();
}

/** The mark for the top bar: the installation's icon, else the plain one inline. */
export function markHtml() {
  return BRAND.iconUrl ? `<img src="${BRAND.iconUrl}" alt="" />` : BRAND.markSvg;
}

/** A token of the brand kit (--np-*) as the page resolves it now, or the fallback. */
export function token(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--np-${name}`).trim();
  return v || fallback;
}
