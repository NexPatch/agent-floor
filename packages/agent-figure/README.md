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

**Looks are names, never colours.** A new name is added here first, then used in
`looks.toml`. Simona signs off looks (D360).

**Pinning.** `npm run build:figure` in the agent-floor repository writes
`dist/agent-figure.js` (ES module, `three` left external). NexPatch/studio-templates
pins that file with its version and SHA-256, as it pins the brand files.
