// The fallback tokens first (generated from app-kit, plan 043 D300); the installation's
// /brand/tokens.css and /_brand/fonts.css, loaded by loadBrand(), win.
import './brand/fallback.css';
import './styles.css';
import { BRAND, loadBrand, markHtml } from './brand';
import { t } from './i18n';
import { connect, isDemoRunning, startDemo, switchWorld } from './core/connection';
import { store } from './core/store';
import { Hud } from './ui/hud';
import { World } from './world/World';
import type { ThemeName } from './world/palette';

const app = document.getElementById('app')!;
// Running inside the desktop app window (Electron or a Chromium app window).
if (new URLSearchParams(location.search).has('app')) {
  document.documentElement.classList.add('in-app');
  if (/Mac/.test(navigator.platform)) document.documentElement.classList.add('in-app-mac');
}
// ?kiosk: a wall screen or a demo. No organization menu, no tools, minimal chrome.
const KIOSK = new URLSearchParams(location.search).has('kiosk');
if (KIOSK) document.documentElement.classList.add('kiosk');
// Outside the kiosk view: /capture.js, which the host may replace with the loader of a bug
// button (NexPatch: the capture widget). Ours in public/ is a comment.
else {
  const capture = document.createElement('script');
  capture.src = '/capture.js';
  capture.async = true;
  document.head.append(capture);
}
const stage = document.createElement('div');
stage.className = 'stage';
app.append(stage);

// ---------------------------------------------------------------- theme
const THEME_KEY = 'agent-floor:theme';
function savedTheme(): ThemeName | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}
// Dark first, in our warm dark (NexPatch plan 028, D192): a person's own choice wins; the
// kiosk view (wall screens, demos) is always dark. `?theme=light|dark` for recordings and the
// design check.
function initialTheme(): ThemeName {
  const asked = new URLSearchParams(location.search).get('theme');
  if (asked === 'light' || asked === 'dark') return asked;
  if (KIOSK) return 'dark';
  return savedTheme() || 'dark';
}
let theme: ThemeName = initialTheme();
document.documentElement.dataset.theme = theme;

async function boot() {
  // The installation's brand (name, tokens, fonts, logos, language) before anything is drawn:
  // canvas textures draw text in the kit's fonts. One deadline for all of it (D299).
  await loadBrand();

  // Until the first state arrives: the brand, not an empty grey scene.
  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.setAttribute('role', 'status');
  const name = document.createElement('span');
  name.className = 'loading-name';
  name.textContent = BRAND.name;
  const what = document.createElement('span');
  what.className = 'eyebrow';
  what.textContent = t('loading');
  loading.innerHTML = `<span class="loading-mark" aria-hidden="true">${markHtml()}</span>`;
  loading.append(name, what);
  app.append(loading);

  const world = new World(stage, {
    onPick(agentId, teamId) {
      if (agentId) store.select(agentId);
      else if (teamId) {
        store.select(null);
        world.focusTeam(teamId);
      } else store.select(null);
    },
    onHover(id) {
      hud.setHovered(id);
    },
    onMessage(from, to, text) {
      const target = store.state.agents[to];
      hud.say(from, text, target?.name);
    },
  });

  const hud = new Hud(app, {
    select: (id) => store.select(id),
    focusTeam: (id) => world.focusTeam(id),
    frameAll: () => world.frameAll(),
    toggleTheme: () => applyTheme(theme === 'dark' ? 'light' : 'dark', true),
    startDemo: () => {
      if (!isDemoRunning()) startDemo();
    },
    switchWorld: (id) => switchWorld(id),
  });

  function applyTheme(next: ThemeName, persist = false) {
    theme = next;
    document.documentElement.dataset.theme = next;
    world.setTheme(next);
    hud.setTheme(next === 'dark');
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        /* storage unavailable: theme still applies for this visit */
      }
    }
  }
  applyTheme(theme);

  let lastSelected: string | null = null;
  store.onEffect((e) => world.handleEffect(e));
  // The loading screen goes once the first state is drawn and its shaders are compiled
  // (plan 043, D299), so the scene does not stutter in.
  let preparing = false;
  store.subscribe(() => {
    if (store.mode !== 'connecting' && !preparing) {
      preparing = true;
      requestAnimationFrame(() =>
        world.prepare().finally(() => {
          loading.classList.add('gone');
          setTimeout(() => loading.remove(), 700);
        }),
      );
    }
    world.setWorldName(store.mode === 'demo' || !store.world || store.world.id === 'default' ? '' : store.world.name);
    world.sync(store.state);
    if (store.selected !== lastSelected) {
      lastSelected = store.selected;
      world.setSelected(store.selected);
    }
    hud.setMode(store.mode);
    hud.setWorlds(store.mode === 'demo' ? [] : store.worlds, store.mode === 'demo' ? null : store.world);
    hud.setState(store.state, store.selected);
  });
  world.onFrame = () => hud.frame(world.anchors());
  // Refresh relative times on the card.
  setInterval(() => hud.setState(store.state, store.selected), 5000);

  hud.setMode(store.mode);
  connect();

  // ?stats shows a small performance readout (for contributors and bug reports).
  if (new URLSearchParams(location.search).has('stats')) {
    const box = document.createElement('pre');
    box.className = 'stats';
    document.body.append(box);
    // Handles for scripted captures (scripts/capture.cjs, scripts/record.cjs).
    Object.assign(window, { __floor: world, __store: store, __hud: hud });
    setInterval(() => {
      const p = world.perf;
      box.textContent = `${p.fps.toFixed(0)} fps  cpu ${p.frameMs.toFixed(1)} ms\n${p.calls} draws  ${(p.triangles / 1000).toFixed(0)}k tris\n${p.agents} agents  sync ${p.syncMs.toFixed(1)} ms (worst ${p.worstSyncMs.toFixed(0)})`;
    }, 500);
  }
}

boot();
