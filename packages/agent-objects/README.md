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
| Devices | `monitor`, `laptop`, `keyboard`, `mouse` |
| Screens | `mail-screen`, `calendar-screen` |
| Tools | `letter-tray`, `briefcase`, `magnifier` |
| Worn | `hard-hat`, `headset` |

**The floor's own things** (`FLOOR_OBJECTS`, 45 of them) are built the same way but drawn by the
floor's code (`src/world/props.ts`, through `src/floor.ts`), not described here:

| Kind | Objects |
|---|---|
| Furniture | `office-chair`, `chair`, `armchair`, `sofa`, `stool`, `beanbag`, `coffee-table`, `side-table`, `round-table`, `meeting-table`, `bookshelf`, `credenza`, `file-cabinet`, `reception-desk`, `kitchen`, `kitchen-island`, `ping-pong-table` |
| Plants | `fiddle-leaf-fig`, `snake-plant`, `olive-tree`, `palm`, `small-plant`, `cactus`, `hanging-plant` |
| Lights | `desk-lamp`, `floor-lamp`, `pendant-lamp` |
| Devices | `printer`, `water-cooler`, `server-rack`, `vending-machine`, `tv` |
| Wall | `kanban-board`, `poster`, `clock` |
| Things | `mug`, `rubber-duck`, `paper-plane`, `boxes`, `trash-bin`, `coat-rack` |
| Outdoors | `tree`, `bush`, `bench`, `lamp-post` |

`CATALOGUE` lists every object. A floor thing has an empty `spec`; the reception desk's band and the
posters take `accent` and `glows` from the caller. Another floor prop becomes an object with an entry
in `FLOOR_OBJECTS` and a line in `src/floor.ts`.

An object stands on y = 0 with its front to +z. `spec.worn` names the joint of a worn
one, `spec.grip` is the point of a held one that lies in the hand.

**Screens** show our own plain programs with demo data, never a vendor's logo or
product. A new program is a drawing in `src/screens.ts`.

**A mail that plays.** With `mail: { content, at }` the mail program shows an invented mail at one
moment (`src/mail.ts`): it arrives, opens, the answer is typed, a person sends it. Each value of `at`
goes from 0 to 1 and nothing runs on a clock, so a video can draw any frame:
`monitor.redraw({ mail: { content, at: { ...MAIL_START, arrived: 1, opened: 0.4 } } })`.

**Work that plays.** With `work: { content, at }` the screen shows an agent's work (`src/work.ts`): a
document comes in, its lines are checked one after another, those that need a person (`open`) light
up, a draft is made, a person releases it. The draft is a text with values (`lines`), a `timeline` or a
`calculator`; with `next` it goes to another agent and shows that instead of the person's buttons. Same rule: `at` is a `WorkMoment`, start with `WORK_START`.
What the moving programs share (letters, buttons, the person's pointer) is in `src/paint.ts`.

**A new object** is a case in `src/objects.ts` and an entry in `OBJECTS`, or, if the floor already draws it, an entry in `FLOOR_OBJECTS`.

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
