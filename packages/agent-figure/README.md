# @nexpatch/agent-figure

One agent figure for the agent floor, Studio's videos and the agents' portraits
(NexPatch infra plan 050, D353, D355, D359). It is built from a **look** and from
nothing else, so an agent looks the same everywhere.

```ts
import { lookFor, buildFigure } from '@nexpatch/agent-figure';

const look = lookFor({ id: 'otto', role: 'Senior DevOps Engineer', look: manifestEntry.look });
const { root, head, armR } = buildFigure(look, { accent: '#ff571a', detail: 2 });
scene.add(root);
```

| File | What it holds |
|---|---|
| `src/vocabulary.ts` | The names a `looks.toml` may use (skin, hair, hair_style, glasses, outfit, colour, trousers, prop, pose) and the values they stand for; `parseLook` keeps only known names; `lookFromHash` is the look of an agent nobody chose one for |
| `src/figure.ts` | `describeFigure(look, opts)`: the figure as data (shapes, colours, joints), no Three.js |
| `src/three.ts` | `buildFigure(look, opts)`: the figure in plain Three.js, feet at y = 0, facing -z |

The floor builds the same `describeFigure` output through its batching kit
(`src/world/Character.ts`), so floor and video cannot drift apart.

**Arms.** By default each arm is one piece, as the floor animates and batches it.
`arms: 'jointed'` adds the joints `foreL`/`foreR` (elbow) and `handL`/`handR`
(wrist, with a thumb) for close views such as Studio's videos. At rest both look
the same. `UPPER_ARM`, `FOREARM` and `HAND` are the lengths a renderer needs to
place a hand.

**Looks are names, never colours.** A new name is added here first, then used in
`looks.toml`. Simona signs off looks (D360).

**Pinning.** `npm run build:figure` in the agent-floor repository writes
`dist/agent-figure.js` (ES module, `three` left external). NexPatch/studio-templates
pins that file with its version and SHA-256, as it pins the brand files.

**Portraits.** `npm run portraits` draws each agent's face from a manifest
(`agents.json`): head and shoulders in a pastel disc of its colour, 512x512 PNG,
transparent outside, as AgenticOS's faces want it (D359). It needs Chrome.

```bash
npm run portraits -- --manifest ../site-nexpatch/site/agents/agents.json \
  --out ../site-nexpatch/site/agenticos --sheet faces.png
```

`--only otto,iris` draws some of them; `--sheet` puts all faces with their names,
also at 56, 32 and 24 px, into one picture for the sign-off (D360). Run it again
in the pull request that changes a look.
