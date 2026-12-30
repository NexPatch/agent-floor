# NexPatch fork of Agent Floor

This is NexPatch's fork of [develop212/agent-floor](https://github.com/develop212/agent-floor)
(MIT, unchanged licence). It feeds the floor stack of NexPatch/infra
(`stacks/floor`), where a bridge posts the runs of our AgenticOS organizations.

## Branches

- `main` mirrors upstream and is never changed by us.
- `nexpatch/main` is the reviewed upstream commit
  `c5422bbea7d6d7c814dd8ef60737ccaebef8e6e8`, the base of our work.
- Our changes arrive on `nexpatch/*` branches through pull requests into
  `nexpatch/main`. The image is built from a reviewed commit of `nexpatch/main`.

## What we changed (package version `0.1.0-nexpatch.14`)

**Looks and the figure package** (NexPatch infra plan 050, D353, D355). The figure lives in
`packages/agent-figure` (`@nexpatch/agent-figure`): the look vocabulary (names such as `tan`,
`hoodie`, `navy`, never colours), `describeFigure(look)` (the figure as plain data) and
`buildFigure(look)` (plain Three.js, for videos and portraits). `Character.ts` builds the same
description through the floor's batching kit, so floor and video draw one figure. Events may
carry `look` (an object of names; `shared/protocol.js` keeps only its shape, the package only
the names it knows). An agent without a look, or a part it leaves out, is drawn from the hash
of its id exactly as before. Outfits `hoodie` and `blazer` and the worn prop `headset` are new.
`npm run build:figure` writes `packages/agent-figure/dist/agent-figure.js` (ES module, `three`
external) for NexPatch/studio-templates to pin. The looks come from infra's floor stack, which
reads site-nexpatch's `site/agents/*.json` (infra#1302).

**Objects** (0.1.0-nexpatch.13). `packages/agent-objects` holds the things around the agents, each
on its own: desk, monitor, laptop, mail and calendar screens, letter tray, briefcase, magnifier,
hard hat, headset. `npm run objects` draws them; `npm run build:objects` writes the module
NexPatch/studio-templates pins. The floor does not use it yet: it still draws its own desk.

**Work on the screen** (0.1.0-nexpatch.17). Next to the mail that plays (`mail.ts`), a screen can show
an agent's work (`work.ts`): lines checked one after another, those that need a person light up, a
draft, the person's release. Since 0.1.0-nexpatch.18 the draft can also be a timeline or a calculator, and
go to another agent (`next`) instead of a person. Both share `paint.ts`. For the reels only; the floor does not use it.

**The floor's things as objects** (0.1.0-nexpatch.14). `FLOOR_OBJECTS` adds 45 of the floor's own
things to the objects (furniture, plants, lamps, devices, wall things, mug, rubber duck, paper plane,
outdoor things), so Studio can make pictures of them. They are not described a second time:
`packages/agent-objects/src/floor.ts` draws each with the floor's own functions in
`src/world/props.ts`, at a fixed seed, so a change to the floor changes the picture too. The office
chair, desk lamp, mug and rubber duck moved from `Workstation.ts` into `props.ts` for this (same
shapes, same material keys); the paper plane comes from `Courier.ts`. The module now carries
three's BufferGeometryUtils, so pages still map only `three` and RoundedBoxGeometry.

**Better models** (0.1.0-nexpatch.7). The figure has a face (nose, smile, brows, eyes with a
light in them, ears), hair that starts above the brows and covers the back of the head (each
style its own fringe, bun band, side locks, curls or beanie cuff), a collar and buttons on the
shirt, cuffs, a hem, hips in the trousers' colour, thumbs and soled shoes; the look names did not
change. Leaves are real leaves (`G.leaf`: pointed, folded, drooping) for the fig, snake plant,
palm, olive tree and small plants; pots have a rim, and their soil no longer flickers through it.
Trees are a crown of clumps on a branching trunk, bushes three clumps, the beanbag one slumped
bag (`G.lathe`), side chairs a shell on wooden legs. Desks stand on a steel frame with a drawer
unit and a felt screen; monitors have a thin frame, a housing and a round foot; office chairs a
curved back on a spine. The hero's offices are baked again (`npm run bake`) and its demo posters
redrawn; the hero stays inside its budget (about 132k triangles, 67 draws).

**Calmer style** (0.1.0-nexpatch.9). One accent, one meaning: lamp shades are dark (never the
team's colour, which lit at night turned an office into an alarm) and lamps hang from a ceiling
plate; the team's colour stays on the office's edge and, faintly, its rug. The status ring is
dashed and turns while the agent works or thinks, so only the selection is a solid ring (the
state colours still come from the brand kit). Daylight has ambient occlusion (`GTAOPass`, the app
only; never on a software renderer such as CI's SwiftShader, and dropped first after 1.5 s of
slow frames) and a lower, warmer sun; the outdoors fades into the
sky beyond the building wherever the camera is (`fitFog`). The vending machine glows instead of
shining at night. Name tags never cover each other: the nearest keeps its place, the next moves
up, at most twice, else it hides until hovered (`hud.declutter`).

**Worlds** (`server/index.mjs`, `shared/protocol.js`). One floor per world,
for us one per organization (NexPatch, Kanzlei Musterfrau). Events carry
`world` (a slug, up to 40) and `worldName` (up to 80); an invalid `world`
rejects the event, a missing one means `default`, so a setup that never sends
`world` behaves as before. New and changed endpoints: `GET /worlds`,
`GET /stream?world=`, `GET /state?world=`, `POST /reset?world=` (without
`world`: every world); `?org=` is an alias of `?world=`. At most 16 worlds; an
empty world other than `default` is dropped.

**Avatars.** `POST /avatars/<agent id>` takes a PNG, JPEG or WebP up to 64 KB
(the bytes must match the declared type), kept in memory, at most 512 (the
oldest goes). `GET /avatars/<agent id>` serves it with its type,
`X-Content-Type-Options: nosniff`, a sandboxing CSP, an ETag and private
caching. Events name the picture with `avatar` (a short hash). The page shows
it on the agent card, the name tag and as a round badge above the generated
character, which stays.

**Page.** An organization menu at the top (only with more than one world)
with agent counts and an attention dot; picking one reconnects the stream and
writes `?org=<slug>` into the address. `?kiosk` hides the menu and tools for a
wall screen or demo and shows the organization's name next to the brand.
`?server=` still works.

Details: [docs/protocol.md](docs/protocol.md).

**Bug button.** Outside the kiosk view the page loads `/capture.js`, a comment
in `public/`. A host can mount its own file there (`dist/capture.js`); NexPatch's
floor stack mounts the loader of its capture widget (infra plan 022), so a person
can report a bug from the floor. The page never loads it in `?kiosk`.

**Walking** (NexPatch plan 027, D186). When an office is laid out again (someone
joins or leaves), a character that is walking re-plans the rest of its walk from
where it stands, through the corridor and the new door (`Character.replan`), so
nobody walks through walls. `scripts/check-walk.cjs` checks it.

**Natural walking** (0.1.0-nexpatch.10). The walk is worked out in `src/world/gait.ts` (plain math, tested in
`test/gait.test.mjs`) and used by `Character.ts`, so the floor, the hero and the reels move
the same way:

- Corners are short curves (at most 0.7 m before and after the corner, on its inner side);
  each point of a route knows how fast it may be passed.
- An agent speeds up (2.8 m/s²), slows down for corners and brakes to a stop at its chair
  (3 m/s²) instead of starting and stopping at full pace. It turns toward the way ahead
  before walking off, with small steps, and its head looks into the coming turn.
- The legs follow the distance walked, and hip and knee are solved for each foot, so a foot
  on the floor stays where it is (no sliding). The knee bends, the swinging foot lifts, the
  hip rides over the planted foot and sways toward it, the shoulders turn against the hips
  and the arms swing with the opposite leg.
- For legs this short (0.56 m) walking ends at about 2 m/s, so long trips are jogged (up to
  4.2 m/s, as before): longer steps and a moment in the air between them. Arrivals aim at
  ~9 s as before but take a little longer, because speeding up, corners and braking cost
  time (18 agents in six offices: median 12 s, was 9 s).
- Sitting down and getting up bend at the hips; the chair takes the agent with a small give
  (a spring), and an agent leans forward before it stands up.

**Natural poses** (0.1.0-nexpatch.10). Each arm, the torso and the head move on their own spring
(`Character.ts`, `motion.ts` `Spring`): a pose change runs through the body (torso slower,
arms and head quicker, a little overshoot) instead of every part easing in at one pace. The
seated movements come from `src/world/fidget.ts` (plain math, tested in
`test/fidget.test.mjs`), with random numbers seeded from the agent's id, so a recording
shows the same movements every time:

- Typing comes in bursts (1.2–4 s) with pauses (0.4–2 s); the hands take turns at uneven
  intervals, and in some pauses the right hand goes to the mouse. Taps are added on top of
  the arm's spring, so they stay crisp.
- While working the eyes move over the screen in glances; idle agents look around, shift
  their weight and swivel the chair a little; thinking agents tilt the head now and then.
- Waiting agents wave, rest with the hand half up, and wave again. Talking agents move from
  one gesture to another. Breathing has its own pace per agent.

**Natural hand-overs** (0.1.0-nexpatch.10). A message is thrown and caught (`src/world/gesture.ts`, plain math,
tested in `test/gesture.test.mjs`). The sender turns to the receiver, takes the hands off the
keys, winds up (arm back, shoulders with it) and throws: the arm whips forward on a quicker
spring (`Spring.tune`), the body leans in and the arm follows through. The plane leaves the
sender's hand at the release, 0.5 s after the message (`Courier.send` with `delay`, and
`from`/`to` read at take-off). The receiver follows the plane with head and body (the head
first and further, looking up at it), raises a hand just before it arrives, pulls it in,
nods, and looks back at the sender. Not while walking; reduced motion launches at once.

**Brand** (NexPatch plans 027 and 028, D189, D191–D195; plan 061, D445). Without an
installation's brand the page is neutral (`src/brand.ts`: the name "Agent Floor", a plain
mark, greys, the device's fonts): it shows no company, NexPatch included. An installation
sets its look without a new image by mounting files into `dist/brand/`: `brand.json` (empty in
`public/brand/`; keys `name`, `language` (`en`, `de`), `accent`, `secondary`,
`tertiary`, `tokens`, `icon`, `logo`, `logoDark`, `docs`, all optional, same-origin
paths only) and the brand kit's `tokens.css` (`--np-*`), `icon.svg`, `logo.svg`,
`logo-dark.svg`. The page reads them once before the scene is built: the panels map
`--np-*` onto their variables, the 3D world takes its neutrals from the same tokens
(`refreshPalette`), the reception wall shows the full logo, idle screens the mark.

- **Dark first** in a warm dark (`#131313` / `#201f1f`, warm lamps); a person's own
  choice (T) is kept; `?kiosk` is always dark; `?theme=light|dark` for recordings.
- **One accent**: the installation's accent on the lead's shirt, the selection,
  lamps and the reception desk; status colours from the guide's semantic set
  (thinking and working one blue, told apart by motion); six muted shirt tones;
  offices neutral with a thin edge in accent, secondary or tertiary.
- **Our words** in English and German (`src/i18n.ts`, `?lang=` overrides):
  "About this floor" (what it shows and never shows, keys, a link to the
  installation's docs, the credit to Agent Floor, MIT) replaces upstream's
  "Connect your agents" sheet and GitHub button. A replay world (`*-replay`) says so.
- **Office**: door plates with the organization above the office's name, the mark on
  idle screens, a thin line along the corridor in the kit's three soft colours (`--np-glow-1..3`, also
  the posters' and the code's on screens), a branded loading screen.
- **Panels**: 2 px corners, 1 px hairlines, glows instead of drop shadows, mono
  eyebrows for labels.

**The whole token contract** (NexPatch plan 043, D300). The interface reads every value of
the brand kit's `nexpatch/1` contract and none of its own: the agent states
`--np-state-working` (thinking shares it, told apart by motion), `--np-state-needs` and
`--np-state-done`, error `--np-red`; fonts `--np-font`, `--np-font-heading`,
`--np-font-mono` (the canvases draw with the same families); `--np-radius`; the glass
panels `--np-glass`, `--np-glass-border`, `--np-glass-blur`; the ambient glows
`--np-glow-1..3`. `brand.json` adds `fonts` (the kit's `fonts.css`, D241: the fork bundles
no fonts any more), `guide` (the style guide, linked in "About this floor") and `states`
(the dark agent-state colours for the always-dark screens).

- **Fallbacks are generated**, never typed: `scripts/brand-fallback.mjs` writes
  `src/brand/fallback.css` and `fallback.ts` from app-kit's public generated tokens at the
  tag in `package.json` `nexpatch.appKit`; `npm run lint` fails when they differ from that
  tag. New state colours come as `[brand]` keys and tokens in infra, never as fork values.
- **No colour values in interface code**: `scripts/lint-colours.mjs` (in `npm run lint`
  and CI) refuses hex and `rgb()`-style values in `src/styles.css`, `src/main.ts`,
  `src/ui/`, the hero and the HTML pages. The 3D world's materials may name their own.

**Faster** (NexPatch plan 043, D299). The loop draws only while the floor is in view and
the tab is visible; daylight renders straight to the canvas with the browser's
anti-aliasing (the composer exists only for bloom at night and recordings); shaders are
compiled (`compileAsync`) before the loading screen goes; brand, tokens, fonts and logos
load under one 2.5 s deadline instead of a chain of timeouts; resolution steps need 90
slow or 600 fast frames and come at most every four seconds; the container size is read
on resize, not every frame; `PCFSoftShadowMap` (gone in three.js r18x) is `PCFShadowMap`;
a desk's chair fabric no longer gets an undefined colour (`>>>`, not `>>`).

**The hero** (NexPatch plan 043, D293–D301). A second build, `npm run build:hero` →
`dist-hero/`, for a website's hero: the world, an automatic camera (everyone in view, a
slow sway, a look at the office where work is handed over; still with reduced motion) and
the agents' speech. No toolbar, menus, sheets or bug button, no live stream, no free camera.
NexPatch's infra serves it at `/_floor/` on the hosts that turn it on (stacks/edge).

- **Embedding** (D295): `<script type="module" src="https://<host>/_floor/loader.js">` and
  `<nexpatch-floor story="showroom" lang="de">` (`src/embed/loader.ts`, under 5 KB). The tag
  reserves its box, shows `posters/<story>-<theme>.webp` at once, and loads the hero in an
  iframe only when the box is in view and the browser is idle; without WebGL2, with reduced
  motion, Save-Data or a weak device it keeps the poster. It pauses the scene out of view,
  follows the page's theme (`class`/`data-theme`, else the system), and fires
  `floor-ready`, `floor-beat` (`{ from, to, text }`) and `floor-loop`. Messages between the
  two: `src/hero/messages.ts`.
- **Stories** (D294, `src/hero/story.ts`): a JSON timeline of floor events, recorded from a
  replay world (`scripts/record-story.mjs --world <org>-replay`, which refuses any other
  world), read by a person before it is published, kept in the installation's repository
  (served at `/_floor/stories/<name>.json`). Without one the hero plays
  `stories/demo.json` (`scripts/demo-story.mjs`: the synthetic demo, made-up agents).
- **The office built ahead of time** (D298): `scripts/bake-office.mjs` lays out each of
  the generic offices in `src/hero/roster.ts` (`4`, `8`, `4-4`, `8-4`, `8-8`, `4-4-4`,
  `8-4-4`: a pod of four or eight desks per team, with a lead desk) with the app's own
  code in a headless browser (`hero/bake.html`) and writes `hero/public/office/<name>.glb`
  (geometry only, merged by material across the building, pieces that repeat often as
  instances, meshopt-compressed and quantised; every mesh names its material by key),
  `<name>-shadow.webp` (the building's shadows, rendered once from above) and
  `<name>.json`. A story takes the smallest office it fits; its teams and people are mapped
  onto the slots (`SlotMap`), so the layout is the baked one. Materials are resolved at
  load by key with the app's own factories (`world/kit.ts` `defineMaterial`,
  `materialFactory`), so the theme and the installation's tokens apply; the brand colours
  are placeholders while baking (`world/sentinel.ts`) and become the installation's at load.
  Re-bake (`npm run bake`) when the world's code changes the office, and commit the files.
- **Light** (D297, D298): no shadow map, post-processing, sky, fog, garden or night point
  lights; half the curve segments (`HERO_DETAIL`); people as one `BatchedMesh` and their
  rings as one instanced mesh (`world/crowd.ts`); desks baked, the working agents' screens
  one instanced mesh in their state's colour; soft blob shadows; floor patterns, posters
  and side screens as their average colour; door signs only. Frame rate and pixel ratio: "Sharp" below;
  paused out of view.
- **Transparent** (D301): the hero stands on the host page's own background (and declares
  no `color-scheme`, which would give the iframe an opaque backdrop). Opened on its own
  (not in a frame) it stands on the theme's page colour (`.standalone`), so a dark office
  never sits on a browser's white.
- **Its night** has no point lights or bloom: more sky light and moon instead, so it reads
  as a warm evening; nothing stands outside the building's walls (entrance canopy, steps and
  plants go with the garden). Several bubbles at once stack, the newest
  over its speaker; one that finds no room in a small frame hides.
- **Close to the people** (0.1.0-nexpatch.11). The camera frames the desks in use, not the whole
  building (`World.closeUp`), from high enough to look over the glass wall, and leans toward the
  two who hand work over (`World.leanTo`). The story opens with its first people already seated
  (the walk in takes longer than the first hand-overs) and loops without anyone leaving; who joins
  later walks in. Posters show the people (`World.still`).
- **One hand-over at a time** (0.1.0-nexpatch.11). A recorded run hands over in bursts;
  `src/hero/pace.ts` (tested in `test/pace.test.mjs`) plays the messages one after another, each
  with time to read, everything else in its relative place. The camera drifts slowly between them
  (`World.flightResponse`), planes fly slower (`Courier.slow`), bubbles fade in and out.
- **Sharp** (0.1.0-nexpatch.11). `adaptResolution` measures slow frames against the frame-rate cap:
  the hero's 30 fps cap used to count as slow and cost it its resolution on every device, down to
  0.75. Now 60 fps and pixel ratio 2 (weak devices 30 fps and 1.5), stepping down to 1 when slow.
- **Budget** (D297): `npm run check:hero` (`scripts/check-budget.mjs`, CI workflow `Hero`)
  fails above: loader 15 KB, poster 80 KB, script 250 KB gzip, office 400 KB gzip, 120 draw
  calls, 150k triangles, 8 textures, 10 shader programs (the sample story, both themes).
- **Posters** (D295): `scripts/poster.mjs --story <file> --out <dir> [--kit <brand kit>]`
  renders `<story>-light.webp` and `<story>-dark.webp` with everyone at their desk, in the
  installation's brand.
- **Brand**: `/_floor/brand.json` next to the hero names the host's brand kit at `/_brand/`
  (same keys as the app's `brand.json`).

## Security notes

- Still no authentication of its own. In our stack a Traefik forwardAuth gate
  lets only `GET`/`HEAD` in from outside; `POST` (events, reset, avatars) comes
  only from the bridge on the stack's internal network.
- The hero is static: no server of its own, no stream, no `POST`, no cookies; its HTML
  is served with a CSP whose `frame-ancestors` lists the sites that may embed it (infra).
- All new state is in memory and bounded (worlds, pictures, picture size); no
  new dependencies, no outbound calls, nothing from a CDN.
- `POST /avatars` requires an image content type, which (like JSON for
  `/events`) forces a CORS preflight, so other web pages cannot post pictures.
  SVG is not accepted. Names stay escaped in the page.
