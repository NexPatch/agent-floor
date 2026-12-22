/**
 * The hero (NexPatch plan 043): Agent Floor for a website's hero, served at /_floor/ on every
 * host of an installation (D296) and embedded by the loader tag (src/embed/loader.ts, D295).
 *
 * The world, an automatic camera and the agents' speech, nothing else (D293): no toolbar,
 * menus, sheets or bug button, no live stream, no free camera. It plays a recorded story
 * (D294) in an office built ahead of time (D298) on a transparent canvas (D301), within the
 * budget of D297. Brand, fonts and words come from the host's brand kit (/_brand/, D300).
 *
 *   /_floor/?story=showroom&theme=dark&lang=de
 */
import '../brand/fallback.css';
import './hero.css';
import { applyEvent } from '../../shared/protocol.js';
import type { Effect, WorldState } from '../../shared/protocol';
import { BRAND, loadBrand, setBrandFile } from '../brand';
import { TeamRoom } from '../world/TeamRoom';
import { Character } from '../world/Character';
import { Courier } from '../world/Courier';
import { glassMat } from '../world/props';
import { FrontSide } from 'three';
import { World } from '../world/World';
import type { ThemeName } from '../world/palette';
import { Bubbles } from './bubbles';
import { listen, post } from './messages';
import { loadOffice } from './office';
import { paced } from './pace';
import { HERO_DETAIL, officeFor, officeState, SlotMap } from './roster';
import { Building } from '../world/Building';
import { setDetail } from '../world/quality';
import { loadStory, rosterOf, stateAt, StoryPlayer } from './story';

const params = new URLSearchParams(location.search);
const base = new URL('.', location.href);
const slug = (v: string | null) => (v && /^[a-z0-9-]{1,40}$/.test(v) ? v : null);

/** A weak device draws fewer pixels (D297); the loader keeps the poster on the weakest. */
function weak() {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
}

function initialTheme(): ThemeName {
  const asked = params.get('theme');
  if (asked === 'light' || asked === 'dark') return asked;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

async function boot() {
  // Lighter geometry for people (and for an office the hero has to build itself), no garden.
  setDetail(HERO_DETAIL);
  Building.outdoors = false;
  Character.badges = false;
  Character.lean = true;
  Courier.lean = true;
  Courier.slow = 1.4;
  // Glass partitions are boxes: one-sided, they share the walls' shader (D297).
  glassMat.side = FrontSide;
  TeamRoom.signOnly = true;
  const app = document.getElementById('hero')!;
  // Opened on its own (not in a page's frame): it stands on the theme's own page colour, so a
  // dark office never sits on the browser's white (hero.css).
  if (window.parent === window) document.documentElement.classList.add('standalone');
  let theme = initialTheme();
  document.documentElement.dataset.theme = theme;
  // The installation's brand next to this page (infra renders /_floor/brand.json from [brand]).
  setBrandFile(new URL('brand.json', base).pathname);
  const name = slug(params.get('story')) || 'demo';
  const [, story] = await Promise.all([loadBrand(), loadStory(new URL(`stories/${name}.json`, base).href)]);
  const recorded = story || (await loadStory(new URL('stories/demo.json', base).href));
  if (!recorded) {
    post('error', { reason: 'no story' });
    return;
  }
  // One hand-over at a time, with time to read it (pace.ts).
  const playing = { ...recorded, ...paced(recorded.events, recorded.duration) };

  const roster = rosterOf(playing);
  const officeName = officeFor(roster);
  const office = officeName ? await loadOffice(new URL('office', base).href.replace(/\/$/, ''), officeName) : null;
  // Without a baked office that fits, the hero builds the office itself (slower, still right).
  TeamRoom.builtDecor = Boolean(office);
  const map = office && officeName ? new SlotMap(roster) : null;

  const stage = document.createElement('div');
  stage.className = 'stage';
  app.append(stage);
  const bubbles = new Bubbles(app);
  // The story starts with its people at their desks: they work from the first moment, and the
  // walk in takes longer than the first hand-overs. Who joins later still walks in.
  const opening = () => stateAt(playing, 100);
  let state: WorldState = opening();
  const view = () => (map ? map.state(state) : state);
  const nameOf = (slotId: string) => Object.values(view().agents).find((a) => a.id === slotId)?.name || '';

  const world = new World(
    stage,
    {
      onPick() {},
      onHover() {},
      onMessage(from, to, text) {
        bubbles.say(from, nameOf(from), text, nameOf(to));
      },
    },
    {
      hero: true,
      // Sharp and fluid where the device can; World.adaptResolution steps down where it cannot.
      maxFps: weak() ? 30 : 60,
      pixelRatioCap: weak() ? 1.5 : 2,
      pinned: office && officeName ? officeState(officeName) : null,
      office: office?.root ?? null,
      desks: office ? 'none' : 'agents',
    },
  );
  world.closeUp = true;
  // Nothing comes nearer than this: more depth precision for the floor's thin layers.
  world.camera.near = 1;
  world.camera.updateProjectionMatrix();
  world.setTheme(theme);
  office?.setTheme(theme === 'dark');
  world.setWorldName(playing.world.name);
  world.sync(view());
  office?.bind();
  world.onFrame = () => bubbles.frame(world.anchors());

  // The camera: the people at their desks, a slow sway, and a lean toward the two who hand work
  // over; still for people who ask for less motion.
  world.sway.amplitude = 0.1;
  // Room for the sway, and above the heads for the bubbles.
  world.safeArea = { x: 0.84, y: 0.66 };
  world.frameAll(true);
  // A slow drift: it follows the hand-overs without ever stopping short, and goes back to the
  // whole team when nothing has been handed over for a while.
  world.flightResponse = 4;
  let quietAt = 0;
  setInterval(() => {
    if (quietAt && performance.now() > quietAt) {
      quietAt = 0;
      world.frameAll();
    }
  }, 500);
  const focus = (from: string, to: string) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    quietAt = performance.now() + 8000;
    // A lean, not a cut: the rest of the team stays in the picture.
    world.leanTo([from, to], 0.3);
  };

  const apply = (e: Effect) => {
    const m = map ? map.effect(e) : e;
    if (!m) return;
    world.handleEffect(m);
    if (m.kind === 'message') {
      focus(m.from, m.to);
      post('beat', { kind: 'message', from: nameOf(m.from), to: nameOf(m.to), text: m.text });
    }
  };
  const player = new StoryPlayer(
    playing,
    (ev) => {
      const { effects } = applyEvent(state, ev);
      world.sync(view());
      for (const e of effects) apply(e);
    },
    () => {
      // The story starts again with the same people at the same desks.
      state = opening();
      world.sync(view());
      bubbles.clear();
      world.frameAll();
      post('loop');
    },
  );
  player.speed = Number(params.get('speed')) > 0 ? Math.min(8, Number(params.get('speed'))) : 1;

  // Plays only while someone can see it: in view, tab visible, and not paused by the page.
  let inView = true;
  let pausedByPage = false;
  const run = () => (inView && !pausedByPage && document.visibilityState !== 'hidden' ? player.play() : player.pause());
  new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    run();
  }).observe(app);
  document.addEventListener('visibilitychange', run);
  listen((a) => {
    if (a.action === 'play' || a.action === 'pause') {
      pausedByPage = a.action === 'pause';
      run();
    } else if (a.action === 'theme' && a.value !== theme) {
      theme = a.value;
      document.documentElement.dataset.theme = theme;
      world.setTheme(theme);
      office?.setTheme(theme === 'dark');
    }
  });

  await world.prepare();
  run();
  document.documentElement.classList.add('ready');
  post('ready', { story: playing.name, title: playing.title, lang: BRAND.language });
  // The poster at a moment of the story (scripts/poster.mjs): everyone seated, still camera,
  // the canvas as WebP with its transparency.
  const poster = (fraction: number) => {
    player.pause();
    pausedByPage = true;
    state = stateAt(playing, playing.duration * fraction);
    world.sync(view());
    world.settle();
    world.sway.amplitude = 0;
    world.frameAll(true);
    bubbles.clear();
    world.still();
    return world.renderer.domElement.toDataURL('image/webp', 0.7);
  };
  // Handles for the budget check and the poster script (scripts/check-budget.mjs, poster.mjs).
  Object.assign(window, { __hero: { world, player, office: officeName, story: playing.name, poster } });
}

boot();
