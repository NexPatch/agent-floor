/**
 * The office bake (NexPatch plan 043, D298), run by scripts/bake-office.mjs in a headless
 * browser: lays out one of the hero's offices from its own roster, builds the shell and
 * furniture with the app's code, and hands back
 *
 *   - <name>.glb: geometry only, merged by material across the whole building, pieces that
 *     repeat (chairs, trees, lamps, plants) as instances; every mesh names its material by
 *     key (userData.mat → glTF extras), so the hero resolves it with the app's factories;
 *   - <name>-shadow.webp: the building's shadows on the floor, rendered once from above;
 *   - <name>.json: where the shadow lies, and counts for the budget check (D297).
 *
 * Brand colours are placeholders while baking (world/sentinel.ts): the hero puts the
 * installation's in at load, so one office fits every installation (D296).
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  ShadowMaterial,
  WebGLRenderer,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import '../brand/fallback.css';
import { loadBrand } from '../brand';
import { bakedInstancedMat, bakedMat, Kit, materialKey, type BakePiece } from '../world/kit';
import { setBaking } from '../world/sentinel';
import { setDetail } from '../world/quality';
import { TeamRoom } from '../world/TeamRoom';
import { World } from '../world/World';
import { HERO_DETAIL, officeState } from './roster';
import { Building } from '../world/Building';

/**
 * A piece becomes an instance only where that saves real data: it repeats often and its
 * copies add up to many triangles. Everything else merges into its material's one mesh,
 * which costs no extra draw call (D297).
 */
const INSTANCE_MIN = 8;
const INSTANCE_TRIANGLES = 2500;
/** Shadow texture resolution, pixels per metre. */
const SHADOW_PPM = 20;

interface BakeResult {
  glb: string;
  shadow: string | null;
  meta: Record<string, unknown>;
}

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Only what the office shader reads; the same set on every piece of a merged mesh. */
function clean(g: BufferGeometry, textured: boolean) {
  const keep = textured ? ['position', 'normal', 'uv'] : ['position', 'normal'];
  for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
  return g;
}
const textured = (m: Material) => Boolean((m as MeshStandardMaterial).map);

function batch(pieces: BakePiece[]) {
  const out = new Group();
  out.name = 'office';
  const world = new Matrix4();
  const c = new Color();
  // Same geometry and material: candidates for instancing.
  const groups = new Map<string, BakePiece[]>();
  for (const p of pieces) {
    const k = `${p.geometry.uuid}|${materialKey(p.material)}`;
    let list = groups.get(k);
    if (!list) groups.set(k, (list = []));
    list.push(p);
  }
  const merged = new Map<string, { key: string; baked: boolean; geos: BufferGeometry[] }>();
  let instances = 0;
  for (const list of groups.values()) {
    const p0 = list[0];
    const bake = Boolean(p0.material.userData.bake);
    const tris = (p0.geometry.index ? p0.geometry.index.count : p0.geometry.attributes.position.count) / 3;
    // Plain colours only: their instances share one material (colour per instance). A material
    // that is instanced in one place and merged in another would need two shaders (D297).
    if (bake && list.length >= INSTANCE_MIN && tris * list.length >= INSTANCE_TRIANGLES && p0.geometry.attributes.uv) {
      // One instanced mesh; plain colours per instance.
      const geo = clean(p0.geometry.clone(), textured(p0.material));
      const key = 'baked-instanced';
      const mesh = new InstancedMesh(geo, new MeshBasicMaterial({ name: key }), list.length);
      list.forEach((p, i) => {
        world.multiplyMatrices(p.group.matrixWorld, p.matrix);
        mesh.setMatrixAt(i, world);
        mesh.setColorAt(i, c.copy((p.material as MeshStandardMaterial).color));
      });
      if (mesh.instanceColor) mesh.instanceColor = new InstancedBufferAttribute(mesh.instanceColor.array, 3);
      mesh.userData.mat = key;
      out.add(mesh);
      instances += list.length;
      continue;
    }
    for (const p of list) {
      const key = bake ? 'baked' : materialKey(p.material);
      let m = merged.get(key);
      if (!m) merged.set(key, (m = { key, baked: bake, geos: [] }));
      world.multiplyMatrices(p.group.matrixWorld, p.matrix);
      if (!p.geometry.attributes.uv) continue;
      const g = clean(p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone(), textured(p.material)).applyMatrix4(world);
      if (bake) {
        c.copy((p.material as MeshStandardMaterial).color);
        const n = g.attributes.position.count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new BufferAttribute(colors, 3));
      }
      m.geos.push(g);
    }
  }
  for (const m of merged.values()) {
    const g = mergeGeometries(m.geos, false);
    if (!g) continue;
    const mesh = new Mesh(g, new MeshBasicMaterial({ name: m.key }));
    mesh.userData.mat = m.key;
    out.add(mesh);
  }
  let triangles = 0;
  let draws = 0;
  out.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    draws++;
    const per = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    triangles += o instanceof InstancedMesh ? per * o.count : per;
  });
  return { root: out, triangles, draws, instances, pieces: pieces.length };
}

/** The building's shadows on the floor, as seen from straight above, in alpha. */
function bakeShadow(world: World, bounds: { x0: number; x1: number; z0: number; z1: number }) {
  const margin = 6;
  const x = bounds.x0 - margin;
  const z = bounds.z0 - margin;
  const w = bounds.x1 - bounds.x0 + margin * 2;
  const d = bounds.z1 - bounds.z0 + margin * 2;
  const pw = Math.round(w * SHADOW_PPM);
  const ph = Math.round(d * SHADOW_PPM);
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(pw, ph, false);
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = world.scene;
  // The same sun as the app's (World.fitShadows).
  const cx = x + w / 2;
  const cz = z + d / 2;
  const sun = new DirectionalLight(0xffffff, 1);
  sun.position.set(cx + 16, 28, cz + 12);
  sun.target.position.set(cx, 0, cz);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(8192);
  const half = Math.max(w, d) / 2 + 4;
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 140 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const catcher = new Mesh(new PlaneGeometry(w, d), new ShadowMaterial({ opacity: 1, color: 0x000000 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.set(cx, 0.03, cz);
  catcher.receiveShadow = true;
  scene.add(catcher);
  const cam = new OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.1, 100);
  cam.position.set(cx, 50, cz);
  cam.up.set(0, 0, -1);
  cam.lookAt(cx, 0, cz);
  // three.js draws into the shadow map only what the camera's layers see, so the casters stay
  // visible but write neither colour nor depth: the picture is the catcher's shadow alone.
  const muted: { m: Material; c: boolean; d: boolean }[] = [];
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || o === catcher) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (muted.some((x) => x.m === m)) continue;
      muted.push({ m, c: m.colorWrite, d: m.depthWrite });
      m.colorWrite = false;
      m.depthWrite = false;
    }
  });
  const background = scene.background;
  scene.background = null;
  renderer.render(scene, cam);
  scene.background = background;
  for (const { m, c, d } of muted) {
    m.colorWrite = c;
    m.depthWrite = d;
  }
  // Soft edges, as the app's shadow map gives them.
  const soft = document.createElement('canvas');
  soft.width = pw;
  soft.height = ph;
  const ctx = soft.getContext('2d')!;
  ctx.filter = `blur(${Math.round(SHADOW_PPM * 0.12)}px)`;
  ctx.drawImage(renderer.domElement, 0, 0);
  const url = soft.toDataURL('image/webp', 0.85);
  scene.remove(sun, sun.target, catcher);
  renderer.dispose();
  return { data: url.split(',')[1], rect: { x, z, w, d } };
}

async function bake(name: string): Promise<BakeResult> {
  await loadBrand(1500);
  setDetail(HERO_DETAIL);
  setBaking(true);
  TeamRoom.builtDecor = false;
  Building.outdoors = false;
  Kit.collect = [];
  const stage = document.getElementById('stage')!;
  const state = officeState(name);
  const world = new World(stage, { onPick() {}, onHover() {}, onMessage() {} }, { hero: true, pinned: state, characters: false, desks: 'seats' });
  world.setTheme('light');
  world.sync(state);
  world.scene.updateMatrixWorld(true);
  // Only what is still in the scene (a section built twice keeps its last build).
  const inScene = (o: Group) => {
    let x: Object3D | null = o;
    while (x && x !== world.scene) x = x.parent;
    return x === world.scene;
  };
  const pieces = Kit.collect.filter((p) => inScene(p.group));
  Kit.collect = null;
  const bounds = world.bounds()!;
  const shadow = bakeShadow(world, bounds);
  const { root, triangles, draws, instances } = batch(pieces);
  const glb = (await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer;
  return {
    glb: toBase64(glb),
    shadow: shadow.data,
    meta: { name, shadow: shadow.rect, triangles: Math.round(triangles), draws, instances, pieces: pieces.length, bytes: glb.byteLength, bakedMat: bakedMat.uuid !== bakedInstancedMat.uuid },
  };
}

Object.assign(window, { __bake: bake });
document.documentElement.dataset.ready = '1';
