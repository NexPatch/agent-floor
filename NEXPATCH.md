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

## What we changed (package version `0.1.0-nexpatch.3`)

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

**Brand** (NexPatch plans 027 and 028, D189, D191–D195). The page wears NexPatch's
look by default (`src/brand.ts`: name, NX mark, UI orange `#ff571a`, Space Grotesk /
Inter / JetBrains Mono, after nexpatch.ai/design.md). An installation replaces it
without a new image by mounting files into `dist/brand/`: `brand.json` (empty in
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
  idle screens, a thin gradient line along the corridor, a branded loading screen.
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

## Security notes

- Still no authentication of its own. In our stack a Traefik forwardAuth gate
  lets only `GET`/`HEAD` in from outside; `POST` (events, reset, avatars) comes
  only from the bridge on the stack's internal network.
- All new state is in memory and bounded (worlds, pictures, picture size); no
  new dependencies, no outbound calls, nothing from a CDN.
- `POST /avatars` requires an image content type, which (like JSON for
  `/events`) forces a CORS preflight, so other web pages cannot post pictures.
  SVG is not accepted. Names stay escaped in the page.
