/**
 * The hero's office, built ahead of time (NexPatch plan 043, D298): office/<name>.glb holds
 * the shell and the furniture as geometry only, merged by material across the whole
 * building, repeated pieces as instances; office/<name>-shadow.webp the building's shadows on
 * the floor. Nothing of it is generated here.
 *
 * Every mesh names its material by key (world/kit.ts); the key is resolved with the app's own
 * factories, so the theme and the installation's brand apply as in the app. Brand placeholder
 * colours (world/sentinel.ts) in vertex and instance colours become the installation's.
 */
import { BufferAttribute, Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, type InterleavedBufferAttribute, type Material, type MeshStandardMaterial, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { BRAND } from '../brand';
import { resolveMaterial } from '../world/kit';
import { SENTINELS } from '../world/sentinel';

export interface OfficeMeta {
  /** The office's name ("8-4"). */
  name: string;
  /** Where the shadow texture lies: x0, z0, width, depth (world units). */
  shadow: { x: number; z: number; w: number; d: number } | null;
}

export interface Office {
  root: Group;
  meta: OfficeMeta;
  /**
   * Resolve the materials. After the World made its rooms: a room's carpet is the room's own
   * material. Returns the keys nobody could resolve (their meshes stay hidden).
   */
  bind(): string[];
  /** Shadows darker at night than by day. */
  setTheme(dark: boolean): void;
}

function replaceSentinels(attr: BufferAttribute | InterleavedBufferAttribute) {
  // Quantised colours (bytes, normalised) read and write through getX/setXYZ.
  const pairs = (['accent', 'secondary', 'tertiary'] as const).map((k) => [new Color(SENTINELS[k]), new Color(BRAND[k])] as const);
  let changed = false;
  for (let i = 0; i < attr.count; i++) {
    const r = attr.getX(i);
    const g = attr.getY(i);
    const b = attr.getZ(i);
    for (const [s, c] of pairs) {
      if (Math.abs(r - s.r) < 0.02 && Math.abs(g - s.g) < 0.02 && Math.abs(b - s.b) < 0.02) {
        attr.setXYZ(i, c.r, c.g, c.b);
        changed = true;
        break;
      }
    }
  }
  if (changed) attr.needsUpdate = true;
}

/**
 * Textures the hero keeps: the installation's logo and the room signs it writes on. Every
 * other texture (floor patterns, posters, the clock, side screens) becomes its average
 * colour: a handful of textures for the whole scene (D297).
 */
const KEEP_MAPS = /^(tex:logo|room:[^:]+:sign)$/;
/** Left out of the hero: the desks' additive light pools (a shader of their own, D297). */
const DROP = /^desk:pool$/;
const plain = new WeakSet<Material>();

function averageColour(image: CanvasImageSource & { width: number; height: number }) {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
}

function plainColour(key: string, m: Material) {
  const mat = m as MeshStandardMaterial;
  if (!mat.map || KEEP_MAPS.test(key) || plain.has(m)) return;
  try {
    const avg = averageColour(mat.map.image as HTMLCanvasElement);
    // The pattern's tone, once; colours the theme sets again later stay the theme's.
    mat.color.multiply(avg);
  } catch {
    /* an image we cannot read: keep the map */
    return;
  }
  mat.map = null;
  mat.needsUpdate = true;
  plain.add(m);
}

export async function loadOffice(base: string, name: string): Promise<Office | null> {
  try {
    const [gltf, meta] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}/${name}.glb`),
      fetch(`${base}/${name}.json`).then((r) => (r.ok ? (r.json() as Promise<OfficeMeta>) : null)),
    ]);
    if (!meta) return null;
    const root = new Group();
    root.name = `office ${name}`;
    gltf.scene.traverse((o: Object3D) => {
      if (o instanceof Mesh) o.visible = false;
    });
    root.add(gltf.scene);
    const bind = () => {
      const missing = new Set<string>();
      const dropped: Object3D[] = [];
      gltf.scene.traverse((o: Object3D) => {
        if (!(o instanceof Mesh)) return;
        const key = o.userData.mat as string | undefined;
        if (key && DROP.test(key)) {
          dropped.push(o);
          return;
        }
        const m = key ? resolveMaterial(key) : null;
        if (!m) {
          missing.add(key || '(none)');
          return;
        }
        plainColour(key!, m);
        o.material = m;
        o.visible = true;
        o.castShadow = false;
        o.receiveShadow = false;
        const color = o.geometry.getAttribute('color');
        if (color) replaceSentinels(color);
        if (o instanceof InstancedMesh && o.instanceColor) replaceSentinels(o.instanceColor);
        if (m.transparent) o.renderOrder = 2;
      });
      for (const o of dropped) o.removeFromParent();
      if (missing.size) console.warn('[hero] office materials nobody could resolve:', [...missing].join(', '));
      return [...missing];
    };

    let shadowMat: MeshBasicMaterial | null = null;
    if (meta.shadow) {
      const tex = await new TextureLoader().loadAsync(`${base}/${name}-shadow.webp`).catch(() => null);
      if (tex) {
        tex.colorSpace = SRGBColorSpace;
        // Not tone-mapped: the same shader as the signs and the corridor line (D297).
        shadowMat = new MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false });
        // Just above the carpet and rug: without an offset the two flicker in stripes close up.
        shadowMat.polygonOffset = true;
        shadowMat.polygonOffsetFactor = -2;
        shadowMat.polygonOffsetUnits = -8;
        const { x, z, w, d } = meta.shadow;
        const plane = new Mesh(new PlaneGeometry(w, d), shadowMat);
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(x + w / 2, 0.02, z + d / 2);
        plane.renderOrder = 1;
        root.add(plane);
      }
    }
    return {
      root,
      meta,
      bind,
      setTheme(dark) {
        if (shadowMat) shadowMat.opacity = dark ? 0.6 : 0.42;
      },
    };
  } catch (e) {
    console.warn('[hero] office not loaded:', e);
    return null;
  }
}
