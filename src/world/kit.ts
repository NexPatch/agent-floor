import { BufferAttribute, BufferGeometry, Color, Euler, Group, Material, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Piece {
  geometry: BufferGeometry;
  material: Material;
  matrix: Matrix4;
  cast: boolean;
}

export interface PlaceOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  /** Casts shadows (default: true unless the piece is tiny). */
  cast?: boolean;
}

/**
 * Plain-coloured materials are baked into vertex colours and share this one
 * material, so a room full of differently coloured things is a single draw.
 */
export const bakedMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });

// ---------------------------------------------------------------- material keys (plan 043, D298)
//
// The hero loads its office built ahead of time as geometry only (office/*.glb); each mesh
// names its material by key, and the page resolves the key with the same factories the app
// uses, so the theme and the installation's brand still apply at run time. Every material
// that can end up in the office therefore has a key: shared ones are defined once, factories
// (clay colours, posters, a room's carpet) are found by prefix.

const byKey = new Map<string, Material>();
const factories: [prefix: string, make: (rest: string) => Material | null][] = [];

/** Give a material its key and make it resolvable. Returns the material. */
export function defineMaterial<T extends Material>(key: string, m: T): T {
  m.userData.key = key;
  byKey.set(key, m);
  return m;
}

/** Resolve keys `<prefix>…` with `make(rest)` (for materials made from parameters). */
export function materialFactory(prefix: string, make: (rest: string) => Material | null) {
  factories.push([prefix, make]);
}

export function materialKey(m: Material): string {
  const k = m.userData.key;
  if (typeof k !== 'string' || !k) throw new Error(`material without a key (${m.type} ${m.name || m.uuid})`);
  return k;
}

export function resolveMaterial(key: string): Material | null {
  const m = byKey.get(key);
  if (m) return m;
  for (const [prefix, make] of factories) if (key.startsWith(prefix)) return make(key.slice(prefix.length));
  return null;
}

defineMaterial('baked', bakedMat);
/** Plain colours of instanced pieces: the colour per instance, not per vertex (office bake). */
export const bakedInstancedMat = defineMaterial('baked-instanced', new MeshStandardMaterial({ roughness: 0.82, metalness: 0 }));

/** One placed piece of a Kit, kept for the office bake (Kit.collect). */
export interface BakePiece {
  geometry: BufferGeometry;
  material: Material;
  matrix: Matrix4;
  cast: boolean;
  /** The group whose world matrix the piece's matrix is relative to. */
  group: Group;
}

const tmpQ = new Quaternion();
const tmpE = new Euler();
const tmpS = new Vector3();
const tmpP = new Vector3();
const tmpC = new Color();

/** Pieces smaller than this (bounding radius, metres) do not cast shadows. */
const TINY = 0.09;

/**
 * Static batching. Furniture is described as many small pieces with a transform
 * stack, then merged on `build()`: one mesh for all plain colours, plus one per
 * textured or themed material. A furnished room becomes a handful of draw calls.
 */
export class Kit {
  /** While true, every build() keeps its pieces for the office bake (scripts/bake-office.mjs). */
  static collect: BakePiece[] | null = null;
  private pieces: Piece[] = [];
  private stack: Matrix4[] = [new Matrix4()];

  private get top() {
    return this.stack[this.stack.length - 1];
  }

  /** Enter a local frame: translate, then rotate around Y. */
  push(x = 0, y = 0, z = 0, ry = 0) {
    const m = new Matrix4().compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(0, ry, 0)), tmpS.set(1, 1, 1));
    this.stack.push(this.top.clone().multiply(m));
    return this;
  }

  pop() {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  add(geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0, o: PlaceOpts = {}) {
    const local = new Matrix4().compose(
      tmpP.set(x, y, z),
      tmpQ.setFromEuler(tmpE.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)),
      tmpS.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1),
    );
    let cast = o.cast ?? true;
    if (cast && o.cast === undefined) {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const scale = Math.max(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
      if (geometry.boundingSphere!.radius * scale < TINY) cast = false;
    }
    this.pieces.push({ geometry, material, matrix: this.top.clone().multiply(local), cast });
    return this;
  }

  /** Merge everything into a Group of meshes. */
  build(): Group {
    const group = new Group();
    const buckets = new Map<string, { material: Material; cast: boolean; geos: BufferGeometry[] }>();
    for (const p of this.pieces) {
      const bake = Boolean(p.material.userData.bake);
      const material = bake ? bakedMat : p.material;
      const key = `${material.uuid}|${p.cast}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { material, cast: p.cast, geos: [] }));
      const g = (p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone()).applyMatrix4(p.matrix);
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.uv) continue;
      if (bake) {
        tmpC.copy((p.material as MeshStandardMaterial).color);
        const n = g.attributes.position.count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          colors[i * 3] = tmpC.r;
          colors[i * 3 + 1] = tmpC.g;
          colors[i * 3 + 2] = tmpC.b;
        }
        g.setAttribute('color', new BufferAttribute(colors, 3));
      }
      b.geos.push(g);
    }
    for (const b of buckets.values()) {
      const merged = mergeGeometries(b.geos, false);
      for (const g of b.geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new Mesh(merged, b.material);
      if (typeof b.material.userData.key === 'string') mesh.userData.mat = b.material.userData.key;
      mesh.castShadow = b.cast;
      mesh.receiveShadow = true;
      mesh.userData.kit = true;
      if (b.material.transparent) mesh.renderOrder = 2;
      group.add(mesh);
    }
    if (Kit.collect) for (const p of this.pieces) Kit.collect.push({ ...p, group });
    this.pieces = [];
    return group;
  }
}

/** Dispose the merged geometries a Kit produced (materials are shared). */
export function disposeKit(group: Group) {
  group.traverse((o) => {
    if (o instanceof Mesh && o.userData.kit) o.geometry.dispose();
  });
  group.removeFromParent();
}
