/**
 * The floor's brand: name, marks, colours, fonts and language (NexPatch plans 027 and 028).
 *
 * The defaults are NexPatch's, after the NexPatch design guide (nexpatch.ai/design.md).
 * An installation replaces them without a new image (plan 028, D191): its host mounts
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
 * The logo orange (#EA4D20) stays in the mark; the interface uses the UI orange.
 */
import markSvg from './brand/nx-mark.svg?raw';
import markWhiteSvg from './brand/nx-mark-white.svg?raw';

export type Language = 'en' | 'de';

export interface Brand {
  name: string;
  product: string;
  /** UI orange for filled elements and the 3D accents (design guide: #ff571a). */
  accent: string;
  /** The guide's secondary (blue) and tertiary (purple): team colours two and three. */
  secondary: string;
  tertiary: string;
  /** Logo orange, only inside the mark. */
  logo: string;
  ink: string;
  language: Language;
  docs: string;
  fontDisplay: string;
  fontUi: string;
  fontMono: string;
  markSvg: string;
  markWhiteSvg: string;
  /** The installation's mark and logos, when it has some (drawn instead of markSvg). */
  icon: HTMLImageElement | null;
  logoLight: HTMLImageElement | null;
  logoDark: HTMLImageElement | null;
  /** The installation's icon as a URL, for <img> in the top bar. */
  iconUrl: string;
  /** True when the installation's tokens.css is loaded (the HUD then follows it). */
  tokens: boolean;
}

export const BRAND: Brand = {
  name: 'NexPatch',
  product: 'Agent Floor',
  accent: '#ff571a',
  secondary: '#0559d4',
  tertiary: '#8f7fff',
  logo: '#EA4D20',
  ink: '#131313',
  language: 'en',
  docs: '',
  fontDisplay: '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif',
  fontUi: '"Inter Variable", system-ui, -apple-system, sans-serif',
  fontMono: '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace',
  markSvg,
  markWhiteSvg,
  icon: null,
  logoLight: null,
  logoDark: null,
  iconUrl: '',
  tokens: false,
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

/** Read /brand/brand.json and what it names. Never fails: the defaults stay. */
export async function loadBrand() {
  const params = new URLSearchParams(location.search);
  let data: Record<string, unknown> = {};
  try {
    const res = await withTimeout(fetch('/brand/brand.json', { cache: 'no-cache' }), 2500, null);
    // The server answers unknown paths with the page itself: only JSON counts.
    if (res?.ok && (res.headers.get('content-type') || '').includes('json')) data = await res.json();
  } catch {
    /* no brand file: NexPatch's defaults */
  }
  if (typeof data.name === 'string' && data.name.trim()) BRAND.name = data.name.trim().slice(0, 60);
  for (const key of ['accent', 'secondary', 'tertiary'] as const) {
    const v = data[key];
    if (typeof v === 'string' && HEX.test(v)) BRAND[key] = v;
  }
  BRAND.language = languageFrom(params.get('lang'), data.language);
  if (typeof data.docs === 'string' && /^https:\/\//.test(data.docs)) BRAND.docs = data.docs;

  const [tokens, icon, logoLight, logoDark] = await Promise.all([
    stylesheet(sameOrigin(data.tokens)),
    image(sameOrigin(data.icon)),
    image(sameOrigin(data.logo)),
    image(sameOrigin(data.logoDark)),
  ]);
  BRAND.tokens = tokens;
  BRAND.icon = icon;
  BRAND.iconUrl = icon ? sameOrigin(data.icon) : '';
  BRAND.logoLight = logoLight;
  BRAND.logoDark = logoDark || logoLight;

  if (BRAND.iconUrl) document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', BRAND.iconUrl);
  document.documentElement.lang = BRAND.language;
  document.documentElement.style.setProperty('--accent', BRAND.accent);
  document.title = `${BRAND.name} · ${BRAND.product}`;
}

/** The mark's paths and fills, to draw it on a canvas without loading an image. */
export function markPaths(svg: string = markSvg): { d: string; fill: string }[] {
  return [...svg.matchAll(/<path[^>]*\sd="([^"]+)"[^>]*fill="([^"]+)"/g)].map((m) => ({ d: m[1], fill: m[2] }));
}

/** Draw the mark into a square of `size` at (x, y): the installation's icon, else ours. */
export function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, white = false) {
  if (BRAND.icon) {
    ctx.drawImage(BRAND.icon, x, y, size, size);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 40, size / 40);
  for (const { d, fill } of markPaths(white ? markWhiteSvg : markSvg)) {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(d));
  }
  ctx.restore();
}

/** The mark for the top bar: the installation's icon, else our inline SVG. */
export function markHtml() {
  return BRAND.iconUrl ? `<img src="${BRAND.iconUrl}" alt="" />` : BRAND.markSvg;
}

/** A token of the brand kit (--np-*) as the page resolves it now, or the fallback. */
export function token(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--np-${name}`).trim();
  return v || fallback;
}
