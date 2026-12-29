/** An object in plain Three.js, for videos and single pictures. */
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three';
import { shapeGeometry } from '../../agent-figure/src/three.ts';
import { buildFloorObject } from './floor.ts';
import { describeObject, isFloorObject, type AnyObjectName, type ObjectOptions, type ObjectSpec } from './objects.ts';
import { drawScreen, SCREEN_H, SCREEN_W, type ScreenOptions } from './screens.ts';

export interface BuildOptions extends ObjectOptions, Omit<ScreenOptions, 'accent'> {
  /** Multiplies the segment counts (default 2). */
  detail?: number;
}

export interface BuiltObject {
  /** The object by itself. A worn one keeps its joint's frame: `figure.head.add(root)`. */
  root: Group;
  /** Empty for the floor's own things (FLOOR_OBJECTS): the floor's code draws them. */
  spec: ObjectSpec;
  /** Draw the screens again, e.g. at the next moment of a mail. Objects without a screen ignore it. */
  redraw(change: Partial<BuildOptions>): void;
  dispose(): void;
}

export function buildObject(name: AnyObjectName, opts: BuildOptions): BuiltObject {
  if (isFloorObject(name)) return { ...buildFloorObject(name, opts), spec: { parts: [], screens: [], groups: {} }, redraw: () => {} };
  const spec = describeObject(name, opts);
  const root = new Group();
  root.name = name;
  const groups: Record<string, Group> = {};
  for (const [key, g] of Object.entries(spec.groups)) {
    const group = (groups[key] = new Group());
    group.position.set(...g.at);
    group.rotation.x = g.rx;
    root.add(group);
  }
  const parent = (key?: string) => (key ? groups[key] : root);
  const trash: { dispose(): void }[] = [];
  const mats = new Map<string, MeshStandardMaterial>();
  const shapes = new Map<string, BufferGeometry>();
  for (const p of spec.parts) {
    const [roughness, metalness, opacity] = [p.roughness ?? 0.85, p.metalness ?? 0, p.opacity ?? 1];
    const key = `${p.colour}|${roughness}|${metalness}|${opacity}`;
    let m = mats.get(key);
    if (!m) {
      m = new MeshStandardMaterial({ color: p.colour, roughness, metalness, opacity, transparent: opacity < 1, depthWrite: opacity === 1 });
      mats.set(key, m);
      trash.push(m);
    }
    const shape = JSON.stringify(p.shape);
    let geometry = shapes.get(shape);
    if (!geometry) {
      geometry = shapeGeometry(p.shape, opts.detail ?? 2);
      shapes.set(shape, geometry);
      trash.push(geometry);
    }
    const mesh = new Mesh(geometry, m);
    mesh.position.set(...p.at);
    mesh.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    mesh.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    mesh.castShadow = p.cast ?? true;
    mesh.receiveShadow = opacity === 1;
    parent(p.group).add(mesh);
  }
  const screens: ((o: BuildOptions) => void)[] = [];
  for (const s of spec.screens) {
    const canvas = document.createElement('canvas');
    canvas.width = SCREEN_W;
    canvas.height = SCREEN_H;
    const context = canvas.getContext('2d')!;
    drawScreen(context, s.program, opts);
    const map = new CanvasTexture(canvas);
    screens.push((o) => {
      drawScreen(context, s.program, o);
      map.needsUpdate = true;
    });
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 16;
    const material = new MeshBasicMaterial({ map, toneMapped: false });
    const geometry = new PlaneGeometry(s.w, s.h);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...s.at);
    parent(s.group).add(mesh);
    trash.push(map, material, geometry);
  }
  return { root, spec, redraw: (change) => screens.forEach((draw) => draw({ ...opts, ...change })), dispose: () => trash.forEach((t) => t.dispose()) };
}
