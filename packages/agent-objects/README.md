# @nexpatch/agent-objects

The things around the agents, each on its own: furniture, screens, tools and what an
agent wears. Built like the figure (`packages/agent-figure`): simple shapes as data,
at the figure's scale, in metres.

```ts
import { buildObject } from '@nexpatch/agent-objects';

const monitor = buildObject('monitor', { accent: '#ff571a', program: 'mail', language: 'de' });
scene.add(monitor.root);

const hat = buildObject('hard-hat', { accent: '#ff571a' });
figure.head.add(hat.root); // worn: already in the head's frame
```

| Kind | Objects |
|---|---|
| Furniture | `desk` |
| Devices | `monitor`, `laptop` |
| Screens | `mail-screen`, `calendar-screen` |
| Tools | `letter-tray`, `briefcase`, `magnifier` |
| Worn | `hard-hat`, `headset` |

An object stands on y = 0 with its front to +z. `spec.worn` names the joint of a worn
one, `spec.grip` is the point of a held one that lies in the hand.

**Screens** show our own plain programs with demo data, never a vendor's logo or
product. A new program is a drawing in `src/screens.ts`.

**A new object** is a case in `src/objects.ts` and an entry in `OBJECTS`.

**Pictures.** They need Chrome.

```bash
npm run objects -- --sheet objects.png [--theme dark]   # the overview, for the sign-off
npm run objects -- --out pictures --only desk,laptop    # one PNG each, transparent around it
```

**Colours.** `letter-tray`, `briefcase` and `hard-hat` also come in the figure's
signature colours, by name (`colour: 'navy'`).

**Pinning.** `npm run build:objects` writes `dist/agent-objects.js` (ES module, `three`
left external). NexPatch/studio-templates pins it for the template `object`.

**Not joined up yet.** The floor still draws its own desk (`src/world/Workstation.ts`).
