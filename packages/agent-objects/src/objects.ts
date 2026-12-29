/**
 * The objects as data, in the way of the agent figure (agent-figure/src/figure.ts): simple
 * shapes, colours and places in metres, at the figure's scale. No Three.js here.
 *
 * An object stands on y = 0 with its front to +z. One that is worn is described in the frame
 * of the figure's joint instead (front to -z), so it can be put on the joint as it is.
 */
import { headsetParts, shade, type GroupName, type Part, type Shape } from '../../agent-figure/src/figure.ts';
import { COLOURS, type Colour } from '../../agent-figure/src/vocabulary.ts';
import type { Program } from './screens.ts';

type Vec = [number, number, number];

export interface ObjectPart extends Omit<Part, 'group'> {
  /** The moving group it belongs to (`groups`); none: the object itself. */
  group?: string;
  opacity?: number;
  metalness?: number;
}

/** A flat place that shows a program. */
export interface ScreenSpot {
  group?: string;
  at: Vec;
  w: number;
  h: number;
  program: Program;
}

export interface ObjectSpec {
  parts: ObjectPart[];
  screens: ScreenSpot[];
  /** Parts that turn together, e.g. a laptop's lid: where they turn and how far. */
  groups: Record<string, { at: Vec; rx: number }>;
  /** Worn: the joint of the figure whose frame the parts are in. */
  worn?: GroupName;
  /** Held: the point that lies in the hand. */
  grip?: Vec;
}

export const OBJECTS = {
  desk: { title: 'Desk', kind: 'furniture' },
  monitor: { title: 'Monitor', kind: 'device' },
  laptop: { title: 'Laptop', kind: 'device' },
  keyboard: { title: 'Keyboard', kind: 'device' },
  mouse: { title: 'Mouse', kind: 'device' },
  'mail-screen': { title: 'Mail screen', kind: 'screen' },
  'calendar-screen': { title: 'Calendar screen', kind: 'screen' },
  'letter-tray': { title: 'Letter tray', kind: 'tool' },
  briefcase: { title: 'Briefcase', kind: 'tool' },
  magnifier: { title: 'Magnifier', kind: 'tool' },
  'hard-hat': { title: 'Hard hat', kind: 'worn' },
  headset: { title: 'Headset', kind: 'worn' },
} as const;

export type ObjectName = keyof typeof OBJECTS;

/**
 * The floor's own furniture and things, each by itself. They are not described here: the floor's
 * code draws them (src/world/props.ts, through src/floor.ts), so a picture shows exactly what
 * stands in the office. Front to +z, on y = 0, like the others.
 */
export const FLOOR_OBJECTS = {
  'office-chair': { title: 'Office chair', kind: 'furniture' },
  chair: { title: 'Chair', kind: 'furniture' },
  armchair: { title: 'Armchair', kind: 'furniture' },
  sofa: { title: 'Sofa', kind: 'furniture' },
  stool: { title: 'Bar stool', kind: 'furniture' },
  beanbag: { title: 'Beanbag', kind: 'furniture' },
  'coffee-table': { title: 'Coffee table', kind: 'furniture' },
  'side-table': { title: 'Side table', kind: 'furniture' },
  'round-table': { title: 'Round table with chairs', kind: 'furniture' },
  'meeting-table': { title: 'Meeting table with chairs', kind: 'furniture' },
  bookshelf: { title: 'Bookshelf', kind: 'furniture' },
  credenza: { title: 'Sideboard with printer', kind: 'furniture' },
  'file-cabinet': { title: 'File cabinet', kind: 'furniture' },
  'reception-desk': { title: 'Reception desk', kind: 'furniture' },
  kitchen: { title: 'Kitchen', kind: 'furniture' },
  'kitchen-island': { title: 'Kitchen island', kind: 'furniture' },
  'ping-pong-table': { title: 'Ping-pong table', kind: 'furniture' },
  'fiddle-leaf-fig': { title: 'Fiddle-leaf fig', kind: 'plant' },
  'snake-plant': { title: 'Snake plant', kind: 'plant' },
  'olive-tree': { title: 'Olive tree', kind: 'plant' },
  palm: { title: 'Palm', kind: 'plant' },
  'small-plant': { title: 'Small plant', kind: 'plant' },
  cactus: { title: 'Cactus', kind: 'plant' },
  'hanging-plant': { title: 'Hanging plant', kind: 'plant' },
  'desk-lamp': { title: 'Desk lamp', kind: 'light' },
  'floor-lamp': { title: 'Floor lamp', kind: 'light' },
  'pendant-lamp': { title: 'Pendant lamp', kind: 'light' },
  printer: { title: 'Printer', kind: 'device' },
  'water-cooler': { title: 'Water cooler', kind: 'device' },
  'server-rack': { title: 'Server rack', kind: 'device' },
  'vending-machine': { title: 'Vending machine', kind: 'device' },
  tv: { title: 'TV on a sideboard', kind: 'device' },
  'kanban-board': { title: 'Kanban board', kind: 'wall' },
  poster: { title: 'Poster', kind: 'wall' },
  clock: { title: 'Wall clock', kind: 'wall' },
  mug: { title: 'Mug', kind: 'thing' },
  'rubber-duck': { title: 'Rubber duck', kind: 'thing' },
  'paper-plane': { title: 'Paper plane', kind: 'thing' },
  boxes: { title: 'Boxes', kind: 'thing' },
  'trash-bin': { title: 'Waste bin', kind: 'thing' },
  'coat-rack': { title: 'Coat rack', kind: 'thing' },
  tree: { title: 'Tree', kind: 'outdoor' },
  bush: { title: 'Bush', kind: 'outdoor' },
  bench: { title: 'Bench', kind: 'outdoor' },
  'lamp-post': { title: 'Lamp post', kind: 'outdoor' },
} as const;

export type FloorObjectName = keyof typeof FLOOR_OBJECTS;

/** Every object there is: the ones described here, then the floor's own. */
export const CATALOGUE = { ...OBJECTS, ...FLOOR_OBJECTS };

export type AnyObjectName = ObjectName | FloorObjectName;

export const isFloorObject = (name: string): name is FloorObjectName => Object.hasOwn(FLOOR_OBJECTS, name);

export interface ObjectOptions {
  /** The installation's accent, for the few parts that carry it. */
  accent: string;
  /** The brand kit's three soft colours (--np-glow-1..3), for the floor's posters. */
  glows?: [string, string, string];
  /** What a monitor, laptop or window shows, instead of its own program. */
  program?: Program;
  /** A signature colour by name, for the objects in TINTED; the others keep their own. */
  colour?: Colour;
}

/** The objects that come in the signature colours too. */
export const TINTED: readonly ObjectName[] = ['letter-tray', 'briefcase', 'hard-hat'];

export const DESK_TOP = 0.7625;

const WOOD = '#c9a77f';
const METAL = '#a39b95';
const DARK = '#2b2a29';
const BEZEL = '#1c1b1b';
const HOUSING = '#4d4845';
const PAPER = '#f8f6f4';
const LEATHER = '#8a5a3c';
const BRASS = '#d0a85c';
const HAT = '#f2b632';

export function describeObject(name: ObjectName, opts: ObjectOptions): ObjectSpec {
  const spec: ObjectSpec = { parts: [], screens: [], groups: {} };
  const add = (shape: Shape, colour: string, at: Vec, o: Partial<ObjectPart> = {}) => spec.parts.push({ shape, colour, at, ...o });
  const box = (w: number, h: number, d: number): Shape => ({ kind: 'box', w, h, d });
  const rbox = (w: number, h: number, d: number, r: number): Shape => ({ kind: 'rbox', w, h, d, r });
  const cyl = (rt: number, rb: number, h: number, s = 16): Shape => ({ kind: 'cyl', rt, rb, h, s });
  const metal = { roughness: 0.45 };
  const tint = (own: string) => (opts.colour ? (COLOURS[opts.colour] ?? opts.accent) : own);

  switch (name) {
    case 'desk': {
      // The floor's desk (src/world/Workstation.ts), without what stands on it.
      const [W, D, H] = [1.48, 0.7, 0.74];
      add(rbox(W, 0.045, D, 0.02), WOOD, [0, H, 0], { roughness: 0.75 });
      for (const side of [-1, 1]) {
        const x = side * (W / 2 - 0.12);
        add(box(0.07, H - 0.05, 0.09), METAL, [x, (H - 0.02) / 2, -0.04], metal);
        add(rbox(0.07, 0.035, D - 0.06, 0.012), METAL, [x, 0.0175, 0], metal);
        add(box(0.06, 0.03, D - 0.12), METAL, [x, H - 0.036, 0], metal);
      }
      add(box(W - 0.24, 0.05, 0.04), METAL, [0, H - 0.06, -0.04], metal);
      add(rbox(W - 0.2, 0.3, 0.025, 0.01), '#8a7f72', [0, H - 0.2, -D / 2 + 0.05], { roughness: 0.95 });
      add(rbox(0.36, 0.5, 0.46, 0.012), '#ebe6e1', [-0.38, 0.29, -0.04]);
      for (let i = 0; i < 3; i++) {
        add(rbox(0.33, 0.145, 0.012, 0.005), PAPER, [-0.38, 0.13 + i * 0.158, 0.192]);
        add(rbox(0.1, 0.012, 0.016, 0.005), DARK, [-0.38, 0.175 + i * 0.158, 0.203]);
      }
      for (const x of [-0.52, -0.24]) add(cyl(0.018, 0.018, 0.04), DARK, [x, 0.02, 0.12]);
      for (const x of [-0.52, -0.24]) add(cyl(0.018, 0.018, 0.04), DARK, [x, 0.02, -0.2]);
      break;
    }
    case 'monitor': {
      add(cyl(0.11, 0.115, 0.014, 28), METAL, [0, 0.007, -0.03], metal);
      add(rbox(0.045, 0.34, 0.022, 0.008), METAL, [0, 0.18, -0.055], metal);
      add(rbox(0.09, 0.09, 0.04, 0.01), METAL, [0, 0.35, -0.035], metal);
      add(rbox(0.632, 0.407, 0.022, 0.01), BEZEL, [0, 0.37, 0.006], { roughness: 0.3 });
      add(rbox(0.44, 0.27, 0.035, 0.016), HOUSING, [0, 0.36, -0.012]);
      spec.screens.push({ at: [0, 0.37, 0.0185], w: 0.608, h: 0.38, program: opts.program ?? 'mail' });
      break;
    }
    case 'laptop': {
      const [W, D] = [0.36, 0.25];
      add(rbox(W, 0.018, D, 0.008), METAL, [0, 0.009, 0], metal);
      add(rbox(W - 0.04, 0.002, 0.1, 0.001), DARK, [0, 0.0183, -0.04]);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) add(box(0.021, 0.005, 0.019), HOUSING, [-0.1375 + c * 0.025, 0.0205, -0.0755 + r * 0.0235], { cast: false });
      add(rbox(0.11, 0.002, 0.065, 0.001), shade(METAL, 0.14), [0, 0.0183, 0.065], metal);
      add({ kind: 'capsule', r: 0.007, l: W - 0.08 }, DARK, [0, 0.019, -D / 2 + 0.004], { rz: Math.PI / 2 });
      spec.groups.lid = { at: [0, 0.019, -D / 2 + 0.004], rx: -0.3 };
      add(rbox(W, 0.236, 0.011, 0.005), METAL, [0, 0.121, 0], { ...metal, group: 'lid' });
      add(rbox(W - 0.008, 0.226, 0.004, 0.002), BEZEL, [0, 0.121, 0.0045], { roughness: 0.3, group: 'lid' });
      spec.screens.push({ group: 'lid', at: [0, 0.123, 0.0072], w: 0.336, h: 0.21, program: opts.program ?? 'calendar' });
      break;
    }
    case 'keyboard': {
      // The floor's keyboard (src/world/Workstation.ts), with single keys for close views.
      add(rbox(0.46, 0.022, 0.15, 0.008), '#e9ecf1', [0, 0.011, 0]);
      for (let r = 0; r < 4; r++) for (let k = 0; k < 14; k++) add(rbox(0.026, 0.008, 0.026, 0.003), '#cfd5dd', [-0.2015 + k * 0.031, 0.025, -0.05 + r * 0.031], { cast: false });
      add(rbox(0.16, 0.008, 0.018, 0.003), '#cfd5dd', [0, 0.025, 0.0625], { cast: false });
      break;
    }
    case 'mouse':
      add(rbox(0.06, 0.025, 0.1, 0.012), '#e9ecf1', [0, 0.0125, 0]);
      add(rbox(0.008, 0.006, 0.02, 0.002), METAL, [0, 0.0255, -0.022], { cast: false });
      break;
    case 'mail-screen':
    case 'calendar-screen': {
      // A program's window by itself: the screen on a thin slab.
      add(rbox(0.96, 0.6, 0.03, 0.014), BEZEL, [0, 0.3, 0], { roughness: 0.35 });
      spec.screens.push({ at: [0, 0.3, 0.0158], w: 0.928, h: 0.58, program: opts.program ?? (name === 'mail-screen' ? 'mail' : 'calendar') });
      break;
    }
    case 'letter-tray': {
      const [W, D] = [0.27, 0.35];
      const tray = tint(DARK);
      for (const y of [0.005, 0.105]) {
        add(rbox(W, 0.01, D, 0.004), tray, [0, y, 0]);
        for (const side of [-1, 1]) add(rbox(0.01, 0.05, D, 0.004), tray, [side * (W / 2 - 0.005), y + 0.022, 0]);
        add(rbox(W, 0.05, 0.01, 0.004), tray, [0, y + 0.022, -D / 2 + 0.005]);
      }
      for (const x of [-1, 1]) for (const z of [-1, 1]) add(cyl(0.007, 0.007, 0.1, 10), METAL, [x * (W / 2 - 0.006), 0.055, z * (D / 2 - 0.03)], metal);
      const sheet = (y: number, ry: number, x = 0, z = 0.012) => add(box(0.21, 0.003, 0.297), PAPER, [x, y, z], { ry });
      [0.02, -0.03, 0.01, 0.035].forEach((ry, i) => sheet(0.0125 + i * 0.0045, ry));
      [-0.02, 0.03].forEach((ry, i) => sheet(0.1125 + i * 0.0045, ry));
      // The letter on top: a sealed envelope, its flap to the front.
      const [y, ez] = [0.125, 0.03];
      add(rbox(0.21, 0.009, 0.135, 0.003), '#efe3d3', [0, y, ez]);
      for (const side of [-1, 1]) add(rbox(0.125, 0.0025, 0.004, 0.001), shade('#efe3d3', 0.28), [side * 0.0525, y + 0.0052, ez - 0.0285], { ry: side * 0.56, cast: false });
      add(cyl(0.014, 0.015, 0.006, 20), opts.accent, [0, y + 0.006, ez + 0.004]);
      break;
    }
    case 'briefcase': {
      const [W, H, D] = [0.44, 0.3, 0.12];
      const leather = tint(LEATHER);
      add(rbox(W, H, D, 0.03), leather, [0, H / 2, 0], { roughness: 0.6 });
      add(rbox(W + 0.012, 0.15, D + 0.014, 0.03), shade(leather, 0.2), [0, H - 0.07, 0], { roughness: 0.6 });
      for (const x of [-0.12, 0.12]) {
        add(rbox(0.034, 0.16, 0.008, 0.003), shade(leather, 0.42), [x, H - 0.1, D / 2 + 0.008], { roughness: 0.6 });
        add(rbox(0.046, 0.036, 0.012, 0.005), BRASS, [x, H - 0.15, D / 2 + 0.013], { roughness: 0.35, metalness: 0.35 });
        add(rbox(0.026, 0.02, 0.03, 0.005), BRASS, [x * 0.62, H + 0.01, 0], { roughness: 0.35, metalness: 0.35 });
      }
      add({ kind: 'torus', r: 0.074, tube: 0.012, rs: 8, ts: 20, arc: Math.PI }, shade(leather, 0.42), [0, H + 0.014, 0], { sy: 0.75, roughness: 0.6 });
      spec.grip = [0, H + 0.07, 0];
      break;
    }
    case 'magnifier': {
      // Standing on its handle, the lens to the front.
      add({ kind: 'capsule', r: 0.018, l: 0.12 }, DARK, [0, 0.078, 0], { roughness: 0.5 });
      add(cyl(0.013, 0.02, 0.035), BRASS, [0, 0.166, 0], { roughness: 0.35, metalness: 0.35 });
      add({ kind: 'torus', r: 0.092, tube: 0.013, rs: 10, ts: 32 }, METAL, [0, 0.283, 0], { roughness: 0.35, metalness: 0.2 });
      add(cyl(0.09, 0.09, 0.008, 32), '#cfe6f2', [0, 0.283, 0], { rx: Math.PI / 2, roughness: 0.08, opacity: 0.34, cast: false });
      // A light in the glass, so it reads as glass from afar.
      add({ kind: 'capsule', r: 0.0055, l: 0.05 }, '#ffffff', [-0.035, 0.318, 0.006], { rz: -0.8, sz: 0.3, opacity: 0.8, cast: false });
      spec.grip = [0, 0.078, 0];
      break;
    }
    case 'hard-hat': {
      // In the head's frame: it sits on the hair, its peak over the brows.
      const [y, z, rx] = [0.11, 0.02, 0.14];
      const shell = tint(HAT);
      spec.groups.hat = { at: [0, y, z], rx };
      const hat = { group: 'hat', roughness: 0.45 };
      add({ kind: 'hemi', r: 0.295 }, shell, [0, 0, 0], { ...hat, sz: 1.08, sy: 0.93 });
      add(cyl(0.318, 0.326, 0.018, 32), shell, [0, 0.002, -0.01], { ...hat, sz: 1.1 });
      add(cyl(0.2, 0.21, 0.016, 28), shell, [0, 0, -0.215], { ...hat, sx: 1.15, sz: 0.95 });
      for (const [x, r] of [[-0.075, 0.288], [0, 0.3], [0.075, 0.288]])
        add({ kind: 'torus', r, tube: 0.016, rs: 8, ts: 28, arc: Math.PI * 0.86 }, shade(shell, x ? 0.06 : 0.1), [x, 0, 0], { ...hat, ry: Math.PI / 2, rz: 0, sx: 1.08, sy: 0.93 });
      spec.worn = 'head';
      break;
    }
    case 'headset':
      spec.parts.push(...headsetParts(opts.accent));
      // The figure's microphone arm starts beside the cup; seen alone, it needs its joint.
      add({ kind: 'capsule', r: 0.012, l: 0.074 }, BEZEL, [-0.2615, -0.06, -0.061], { roughness: 0.4, rx: 1.01 });
      spec.worn = 'head';
      break;
  }
  return spec;
}
