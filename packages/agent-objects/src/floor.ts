/**
 * The floor's own things, each by itself (FLOOR_OBJECTS): drawn by the floor's code
 * (src/world/props.ts) into a Kit of their own, so a picture shows exactly what stands in the
 * office and a change to the floor changes the picture too. Plain Three.js, like three.ts.
 */
import { Box3, Group, type Object3D } from 'three';
import { BRAND } from '../../../src/brand.ts';
import { paperPlane } from '../../../src/world/Courier.ts';
import { disposeKit, Kit } from '../../../src/world/kit.ts';
import { clay } from '../../../src/world/materials.ts';
import * as P from '../../../src/world/props.ts';
import { setDetail } from '../../../src/world/quality.ts';
import type { FloorObjectName, ObjectOptions } from './objects.ts';

/** Each object at the origin, its front to +z. One that is not drawn into the Kit is returned. */
const DRAW: Record<FloorObjectName, (k: Kit) => Object3D | void> = {
  // The floor turns the chair to its desk (-z); alone it faces the camera.
  'office-chair': (k) => P.officeChair(k.push(0, 0, 0, Math.PI), clay('#3b3735')),
  chair: (k) => P.chair(k, 0, 0, 0),
  armchair: (k) => P.armchair(k, 0, 0, 0),
  sofa: (k) => P.sofa(k, 0, 0, 0),
  stool: (k) => P.stool(k, 0, 0),
  beanbag: (k) => P.beanbag(k, 0, 0),
  'coffee-table': (k) => P.coffeeTable(k, 0, 0, 0),
  'side-table': (k) => P.sideTable(k, 0, 0),
  'round-table': (k) => P.roundTable(k, 0, 0, 3),
  'meeting-table': (k) => P.meetingTable(k, 0, 0, 0),
  bookshelf: (k) => P.bookshelf(k, 0, 0, 0),
  credenza: (k) => P.credenza(k, 0, 0, 0),
  'file-cabinet': (k) => P.fileCabinet(k, 0, 0, 0),
  'reception-desk': (k) => P.receptionDesk(k, 0, 0, 0),
  kitchen: (k) => P.kitchenRun(k, 0, 0, 0),
  'kitchen-island': (k) => P.island(k, 0, 0, 0),
  'ping-pong-table': (k) => P.pingPong(k, 0, 0, 0),
  'fiddle-leaf-fig': (k) => P.plantTall(k, 0, 0, 0),
  'snake-plant': (k) => P.plantTall(k, 0, 0, 1),
  'olive-tree': (k) => P.plantTall(k, 0, 0, 2),
  palm: (k) => P.plantTall(k, 0, 0, 3),
  'small-plant': (k) => P.plantSmall(k, 0, 0, 0, false),
  cactus: (k) => P.plantSmall(k, 0, 0, 0, true),
  'hanging-plant': (k) => P.hangingPlant(k, 0, 2.6, 0),
  'desk-lamp': (k) => P.deskLamp(k, 0, 0, 0, 1),
  'floor-lamp': (k) => P.floorLamp(k, 0, 0),
  'pendant-lamp': (k) => P.pendant(k, 0, 0),
  printer: (k) => P.printer(k, 0, 0, 0),
  'water-cooler': (k) => P.waterCooler(k, 0, 0, 0),
  'server-rack': (k) => P.serverRack(k, 0, 0, 0),
  'vending-machine': (k) => P.vendingMachine(k, 0, 0, 0),
  tv: (k) => P.tv(k, 0, 0, 0),
  'kanban-board': (k) => P.kanban(k, 0, 0, 0, 0),
  poster: (k) => P.poster(k, 0, 0, 0, 0, 0),
  clock: (k) => P.clock(k, 0, 0, 0, 0),
  // Its handle to the front right, where the camera sees it.
  mug: (k) => P.mug(k.push(0, 0, 0, -Math.PI / 4), 0, 0, 0, '#e07a5f'),
  'rubber-duck': (k) => P.rubberDuck(k.push(0, 0, 0, -Math.PI / 2), 0, 0, 0),
  'paper-plane': () => {
    const plane = paperPlane();
    plane.rotation.x = -0.12; // its nose a little up, as if just thrown
    return plane;
  },
  boxes: (k) => P.boxes(k, 0, 0, 0),
  'trash-bin': (k) => P.trashBin(k, 0, 0),
  'coat-rack': (k) => P.coatRack(k, 0, 0),
  tree: (k) => P.tree(k, 0, 0),
  bush: (k) => P.bush(k, 0, 0),
  bench: (k) => P.bench(k, 0, 0, 0),
  'lamp-post': (k) => P.lampPost(k, 0, 0),
};

/** The same seed for a name every time: the floor's chance (fabrics, books, leaves) is fixed. */
function seed(name: string) {
  let h = 7;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 2147483646;
  return h;
}

export interface FloorBuildOptions extends ObjectOptions {
  /** Multiplies the segment counts; only the first object built sets it. */
  detail?: number;
}

/** One of the floor's things by itself, on y = 0. */
export function buildFloorObject(name: FloorObjectName, opts: FloorBuildOptions): { root: Group; dispose(): void } {
  // The few parts in the brand's colours (the reception desk's band, the posters) take the caller's.
  BRAND.accent = opts.accent;
  if (opts.glows) BRAND.glows = [...opts.glows];
  setDetail(opts.detail ?? 2);
  P.reseed(seed(name));
  const k = new Kit();
  const own = DRAW[name](k);
  const drawn = own ?? k.build();
  const root = new Group();
  root.name = name;
  root.add(drawn);
  drawn.position.y -= new Box3().setFromObject(root).min.y;
  return { root, dispose: () => (own ? root.clear() : disposeKit(drawn as Group)) };
}
