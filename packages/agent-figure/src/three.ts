/**
 * The figure in plain Three.js, for videos (HyperFrames pages, plan 048) and portraits
 * (plan 050, D359). The agent floor builds the same FigureSpec through its own batching kit.
 */
import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { describeFigure, type FigureOptions, type ArmJoint, type GroupName, type Shape } from './figure.ts';
import type { Look } from './vocabulary.ts';

/** Three.js geometry for a shape; `detail` multiplies the segment counts (videos: 2). */
export function shapeGeometry(s: Shape, detail = 1): BufferGeometry {
  const n = (v: number, min: number) => Math.max(min, Math.round(v * detail));
  switch (s.kind) {
    case 'box':
      return new BoxGeometry(s.w, s.h, s.d);
    case 'rbox':
      return new RoundedBoxGeometry(s.w, s.h, s.d, n(2, 2), s.r);
    case 'sphere':
      return new SphereGeometry(s.r, n(s.ws ?? 16, 6), n(s.hs ?? 12, 4));
    case 'hemi':
      return new SphereGeometry(s.r, n(18, 6), n(8, 3), 0, Math.PI * 2, 0, Math.PI / 2);
    case 'capsule':
      return new CapsuleGeometry(s.r, s.l, n(s.s ? 5 : 3, 2), n(s.s ?? 10, 5));
    case 'cyl':
      return new CylinderGeometry(s.rt, s.rb, s.h, n(s.s ?? 14, 5));
    case 'torus':
      return new TorusGeometry(s.r, s.tube, n(s.rs, 3), n(s.ts, 6), s.arc);
  }
}

/** The body's height above the feet when standing. */
export const FEET = 0.52;

export type Figure = { root: Group; body: Group } & Record<GroupName, Group> & Partial<Record<ArmJoint, Group>>;

/** A figure for a look, standing, its feet at y = 0 and facing -z. */
export function buildFigure(look: Look, opts: FigureOptions & { detail?: number }): Figure {
  const spec = describeFigure(look, opts);
  const root = new Group();
  const body = new Group();
  body.position.y = FEET; // standing, the shoes reach 0.52 below the body
  root.add(body);
  const groups = { root, body } as Figure;
  const joints = Object.entries(spec.joints) as [GroupName, { parent: GroupName | 'body'; at: [number, number, number] }][];
  for (const [name] of joints) groups[name] = new Group();
  for (const [name, j] of joints) {
    groups[name].position.set(...j.at);
    groups[j.parent].add(groups[name]);
  }
  const mats = new Map<string, MeshStandardMaterial>();
  for (const p of spec.parts) {
    const key = `${p.colour}|${p.roughness ?? 0.85}`;
    let m = mats.get(key);
    if (!m) mats.set(key, (m = new MeshStandardMaterial({ color: p.colour, roughness: p.roughness ?? 0.85, metalness: 0 })));
    const mesh = new Mesh(shapeGeometry(p.shape, opts.detail ?? 1), m);
    mesh.position.set(...p.at);
    mesh.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    mesh.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    mesh.castShadow = p.cast ?? true;
    groups[p.group]!.add(mesh);
  }
  return groups;
}
