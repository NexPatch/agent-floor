/**
 * <nexpatch-floor>: Agent Floor in any website's hero (NexPatch plan 043, D295).
 *
 *   <script type="module" src="https://nexpatch.ai/_floor/loader.js"></script>
 *   <nexpatch-floor story="showroom" lang="de"></nexpatch-floor>
 *
 * Attributes (all optional): story (default "demo"), lang ("en", "de"), theme ("light",
 * "dark", "auto": the page's own, from its class/data-theme or the system), ratio (box
 * width/height, default 16/9 unless the page sizes the element), label (the poster's
 * alternative text), eager (load without waiting for the browser to be idle).
 *
 * The tag reserves its box (no layout shift) and shows the story's poster at once. It loads
 * the scene, an iframe of /_floor/ next to this file, only when the box is in view and the
 * browser is idle, and keeps the poster without WebGL2, with reduced motion, Save-Data or a
 * weak device. The scene pauses when the box leaves the view. Events on the element:
 * floor-ready, floor-beat (detail: from, to, text) and floor-loop, so the hero's own text
 * can follow the story. No dependencies, no cookies, nothing from a third party.
 */
const BASE = new URL('./', import.meta.url);
const TYPE = 'nexpatch-floor';

type Theme = 'light' | 'dark';

function pageTheme(): Theme {
  const root = document.documentElement;
  if (root.classList.contains('dark') || root.dataset.theme === 'dark') return 'dark';
  if (root.classList.contains('light') || root.dataset.theme === 'light') return 'light';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function canRun() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (nav.connection?.saveData) return false;
  if ((nav.deviceMemory ?? 8) < 4 || (navigator.hardwareConcurrency ?? 8) < 4) return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

const slug = (v: string | null, fallback: string) => (v && /^[a-z0-9-]{1,40}$/.test(v) ? v : fallback);

const STYLE = `
:host { display: block; position: relative; contain: layout paint; overflow: hidden; }
:host([hidden]) { display: none; }
.box { position: relative; width: 100%; height: 100%; }
img, iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block; }
img { object-fit: cover; }
iframe { opacity: 0; transition: opacity 600ms ease; background: transparent; color-scheme: normal; }
iframe.ready { opacity: 1; }
img.gone { opacity: 0; transition: opacity 600ms ease 200ms; }
@media (prefers-reduced-motion: reduce) { iframe, img.gone { transition: none; } }
`;

class NexPatchFloor extends HTMLElement {
  private frame: HTMLIFrameElement | null = null;
  private poster!: HTMLImageElement;
  private io: IntersectionObserver | null = null;
  private themeWatch: MutationObserver | null = null;
  private theme: Theme = 'light';
  private ready = false;

  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    const box = document.createElement('div');
    box.className = 'box';
    // Reserve the box: the page's own size wins, else the ratio.
    if (!this.style.height && !this.style.aspectRatio) {
      const r = Number(this.getAttribute('ratio')) || 16 / 9;
      this.style.aspectRatio = String(r);
    }
    this.theme = this.wantedTheme();
    this.poster = document.createElement('img');
    this.poster.decoding = 'async';
    this.poster.alt = this.getAttribute('label') || (this.language().startsWith('de') ? 'KI-Agenten bei der Arbeit auf dem Agent Floor' : 'AI agents at work on Agent Floor');
    this.poster.src = this.posterUrl(this.story());
    this.poster.onerror = () => {
      // A story without its own poster shows the demo's.
      if (!this.poster.src.includes('/posters/demo-')) this.poster.src = this.posterUrl('demo');
    };
    box.append(this.poster);
    root.append(style, box);

    if (this.getAttribute('theme') !== 'light' && this.getAttribute('theme') !== 'dark') {
      this.themeWatch = new MutationObserver(() => this.setTheme(this.wantedTheme()));
      this.themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.setTheme(this.wantedTheme()));
    }
    if (!canRun()) return;
    this.io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        if (visible && !this.frame) this.whenIdle(() => this.load(box));
        else this.send({ action: visible ? 'play' : 'pause' });
      },
      { rootMargin: '200px' },
    );
    this.io.observe(this);
  }

  disconnectedCallback() {
    this.io?.disconnect();
    this.themeWatch?.disconnect();
  }

  private story() {
    return slug(this.getAttribute('story'), 'demo');
  }

  private language() {
    return (this.getAttribute('lang') || document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  }

  private wantedTheme(): Theme {
    const t = this.getAttribute('theme');
    return t === 'light' || t === 'dark' ? t : pageTheme();
  }

  private posterUrl(story: string) {
    return new URL(`posters/${story}-${this.theme}.webp`, BASE).href;
  }

  private whenIdle(fn: () => void) {
    if (this.hasAttribute('eager')) return fn();
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(fn, { timeout: 2500 });
    else setTimeout(fn, 1200);
  }

  private load(box: HTMLElement) {
    if (this.frame) return;
    const url = new URL('./', BASE);
    url.searchParams.set('story', this.story());
    url.searchParams.set('theme', this.theme);
    url.searchParams.set('lang', this.language());
    const f = document.createElement('iframe');
    f.title = this.poster.alt;
    f.src = url.href;
    f.loading = 'eager';
    f.setAttribute('allowtransparency', 'true');
    f.setAttribute('tabindex', '-1');
    f.setAttribute('aria-hidden', 'true');
    this.frame = f;
    window.addEventListener('message', this.onMessage);
    box.append(f);
  }

  private onMessage = (e: MessageEvent) => {
    if (!this.frame || e.source !== this.frame.contentWindow || e.origin !== BASE.origin) return;
    const d = e.data as Record<string, unknown> | null;
    if (!d || d.type !== TYPE) return;
    if (d.event === 'ready' && !this.ready) {
      this.ready = true;
      this.frame.classList.add('ready');
      this.poster.classList.add('gone');
      this.dispatchEvent(new CustomEvent('floor-ready', { detail: { story: d.story, title: d.title } }));
    } else if (d.event === 'beat') {
      this.dispatchEvent(new CustomEvent('floor-beat', { detail: { from: d.from, to: d.to, text: d.text } }));
    } else if (d.event === 'loop') {
      this.dispatchEvent(new CustomEvent('floor-loop'));
    }
  };

  private setTheme(t: Theme) {
    if (t === this.theme) return;
    this.theme = t;
    if (!this.ready) this.poster.src = this.posterUrl(this.story());
    this.send({ action: 'theme', value: t });
  }

  private send(msg: Record<string, unknown>) {
    this.frame?.contentWindow?.postMessage({ type: TYPE, ...msg }, BASE.origin);
  }
}

if (!customElements.get('nexpatch-floor')) customElements.define('nexpatch-floor', NexPatchFloor);
