/**
 * Pictures of the objects: one by itself on nothing, or the overview of all of them with a
 * scene that shows them in use. Driven by scripts/objects.mjs.
 */
import {
  ACESFilmicToneMapping, Box3, CircleGeometry, DirectionalLight, Group, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera, Scene,
  ShadowMaterial, SRGBColorSpace, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { buildFigure, lookFor } from '../../agent-figure/src/index.ts';
import { buildObject, CATALOGUE, DESK_TOP, type AnyObjectName, type BuildOptions, type ObjectName } from '../src/index.ts';

type Theme = 'light' | 'dark';

const OVER = 2; // drawn larger and scaled down, for smooth edges
const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });

interface Shot { yaw: number; tilt: number; fill?: number }

/** The content on a soft shadow, as large as fits, everything else transparent. */
function shoot(content: Object3D, w: number, h: number, { yaw, tilt, fill = 0.84 }: Shot, accent: string): HTMLCanvasElement {
  const scene = new Scene();
  scene.add(content, new HemisphereLight('#ffffff', '#d8cec6', 2.1));
  const box = new Box3().setFromObject(content);
  const centre = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3()).length();
  const light = (colour: string, power: number, x: number, y: number, z: number) => {
    const l = new DirectionalLight(colour, power);
    l.position.set(x, y, z).multiplyScalar(size).add(centre);
    l.target.position.copy(centre);
    scene.add(l, l.target);
    return l;
  };
  const key = light('#fff6ee', 2.6, -0.8, 2.6, 1.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.01, far: size * 6 });
  key.shadow.radius = 5;
  key.shadow.normalBias = size * 0.004;
  light(accent, 0.45, 1.2, 0.8, -1.4);
  light('#ffffff', 0.7, 1.4, 0.6, 1);
  const ground = new Mesh(new CircleGeometry(size * 4, 48), new ShadowMaterial({ opacity: 0.26 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = box.min.y - 0.001;
  ground.receiveShadow = true;
  scene.add(ground);

  const camera = new PerspectiveCamera(24, w / h, 0.01, 100);
  // What must be in the picture: the objects' own points, not their boxes, so round things fill it too.
  const points: Vector3[] = [];
  content.updateMatrixWorld(true);
  content.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const at = o.geometry.getAttribute('position');
    const step = Math.max(1, Math.floor(at.count / 150));
    for (let i = 0; i < at.count; i += step) points.push(new Vector3().fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld));
  });
  const v = new Vector3();
  const place = (d: number) => {
    camera.position.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)).multiplyScalar(d).add(centre);
    camera.lookAt(centre);
    camera.updateMatrixWorld();
    const out = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const p of points) {
      v.copy(p).project(camera);
      out.x0 = Math.min(out.x0, v.x);
      out.x1 = Math.max(out.x1, v.x);
      out.y0 = Math.min(out.y0, v.y);
      out.y1 = Math.max(out.y1, v.y);
    }
    return out;
  };
  let [near, far] = [size * 0.6, size * 20];
  for (let i = 0; i < 18; i++) {
    const mid = (near + far) / 2;
    const b = place(mid);
    if (b.x1 - b.x0 > 2 * fill || b.y1 - b.y0 > 2 * fill) near = mid;
    else far = mid;
  }
  const b = place(far);
  const [W, H] = [w * OVER, h * OVER];
  camera.setViewOffset(W, H, ((b.x0 + b.x1) / 4) * W, (-(b.y0 + b.y1) / 4) * H, W, H);
  renderer.setSize(W, H, false);
  renderer.render(scene, camera);
  const out = canvas(w, h);
  const g = out.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(renderer.domElement, 0, 0, w, h);
  return out;
}

const SHOTS: Partial<Record<AnyObjectName, Shot>> = {
  desk: { yaw: -0.5, tilt: 0.36 },
  laptop: { yaw: -0.5, tilt: 0.42 },
  'mail-screen': { yaw: -0.24, tilt: 0.08 },
  'calendar-screen': { yaw: 0.24, tilt: 0.08 },
  'letter-tray': { yaw: -0.6, tilt: 0.62 },
  'hard-hat': { yaw: -0.6, tilt: 0.3, fill: 0.76 },
  headset: { yaw: -0.55, tilt: 0.16, fill: 0.76 },
  magnifier: { yaw: -0.35, tilt: 0.1, fill: 0.8 },
  'kanban-board': { yaw: -0.3, tilt: 0.1 },
  poster: { yaw: -0.3, tilt: 0.1, fill: 0.76 },
  clock: { yaw: -0.3, tilt: 0.1, fill: 0.76 },
  'paper-plane': { yaw: -0.9, tilt: 0.5, fill: 0.76 },
  'rubber-duck': { yaw: -0.5, tilt: 0.24, fill: 0.76 },
  mug: { yaw: -0.5, tilt: 0.3, fill: 0.76 },
};

/** An object as it stands alone: a worn one turned to the front. */
function alone(name: AnyObjectName, opts: BuildOptions): Group {
  const { root, spec } = buildObject(name, { ...opts, detail: 3 });
  const out = new Group();
  out.add(root);
  if (spec.worn) root.rotation.y = Math.PI;
  if (name === 'magnifier') root.rotation.z = -0.5;
  return out;
}

const single = (name: AnyObjectName, opts: BuildOptions, w: number, h = w) =>
  shoot(alone(name, opts), w, h, SHOTS[name] ?? { yaw: -0.5, tilt: 0.24 }, opts.accent);

/** The objects in use: a desk with its things, and an agent that wears and holds some. */
function scene(opts: BuildOptions): Group {
  const out = new Group();
  const put = (name: ObjectName, x: number, y: number, z: number, ry = 0) => {
    const { root } = buildObject(name, { ...opts, detail: 3 });
    root.position.set(x, y, z);
    root.rotation.y = ry;
    out.add(root);
    return root;
  };
  put('desk', 0, 0, 0);
  put('monitor', -0.08, DESK_TOP, -0.14);
  put('laptop', 0.48, DESK_TOP, 0.04, -0.35);
  put('letter-tray', -0.56, DESK_TOP, 0.02, 0.15);

  const stand = (slug: string, look: object, x: number, z: number, ry: number) => {
    const f = buildFigure(lookFor({ id: slug, look }), { accent: opts.accent, detail: 3, arms: 'jointed' });
    f.root.position.set(x, 0, z);
    f.root.rotation.y = Math.PI + ry;
    out.add(f.root);
    return f;
  };
  /** Put an object into a hand: its grip where the palm is. */
  const hold = (hand: Group, name: ObjectName, turn: [number, number, number]) => {
    const { root, spec } = buildObject(name, { ...opts, detail: 3 });
    const held = new Group();
    root.position.set(...spec.grip!).negate();
    held.add(root);
    held.rotation.set(...turn);
    held.position.set(0, -0.03, -0.03);
    hand.add(held);
  };
  const base = { skin: 'tan', hair: 'dark-brown', hair_style: 'short', glasses: false, outfit: 'shirt', colour: 'navy', trousers: 'charcoal' };
  const a = stand('one', base, 1.28, 0.2, -0.2);
  a.head.add(buildObject('hard-hat', { ...opts, detail: 3 }).root);
  a.armR.rotation.x = 0.55;
  a.foreR!.rotation.x = 1.25;
  // The forearm points forward and up; the handle stands upright again, the lens to the front.
  hold(a.handR!, 'magnifier', [-1.8, Math.PI, 0]);
  const b = stand('two', { ...base, skin: 'light', hair: 'auburn', hair_style: 'bun', outfit: 'blazer', colour: 'slate', prop: 'headset' }, -1.32, 0.2, 0.25);
  hold(b.handL!, 'briefcase', [0, Math.PI / 2, 0]);
  return out;
}

/** Every object with its name, and below them the scene. */
function sheet(opts: BuildOptions, theme: Theme): HTMLCanvasElement {
  const names = Object.keys(CATALOGUE) as AnyObjectName[];
  const [cols, cell, gap, pad] = [5, 420, 24, 48];
  const label = 64;
  const W = pad * 2 + cols * cell + (cols - 1) * gap;
  const rows = Math.ceil(names.length / cols);
  const sceneH = 960;
  const out = canvas(W, pad * 2 + rows * (cell + label + gap) + sceneH);
  const g = out.getContext('2d')!;
  const c = theme === 'dark' ? { page: '#131313', card: '#2b2a29', text: '#e5e2e1' } : { page: '#ffffff', card: '#f3efec', text: '#131313' };
  const card = (x: number, y: number, w: number, h: number) => {
    g.fillStyle = c.card;
    g.beginPath();
    g.roundRect(x, y, w, h, 20);
    g.fill();
  };
  g.fillStyle = c.page;
  g.fillRect(0, 0, out.width, out.height);
  g.textAlign = 'center';
  names.forEach((name, i) => {
    const x = pad + (i % cols) * (cell + gap);
    const y = pad + Math.floor(i / cols) * (cell + label + gap);
    card(x, y, cell, cell);
    g.drawImage(single(name, opts, cell), x, y);
    g.fillStyle = c.text;
    g.font = `600 28px ${opts.font ?? 'system-ui, sans-serif'}`;
    g.fillText(CATALOGUE[name].title, x + cell / 2, y + cell + 42);
  });
  const y = pad + rows * (cell + label + gap);
  card(pad, y, W - 2 * pad, sceneH);
  g.drawImage(shoot(scene(opts), W - 2 * pad, sceneH, { yaw: -0.16, tilt: 0.2, fill: 0.9 }, opts.accent), pad, y);
  return out;
}

Object.assign(window, {
  __objects: {
    names: Object.keys(CATALOGUE),
    font: async (url: string) => {
      document.fonts.add(await new FontFace('ObjectFont', `url(${url})`, { weight: '100 900' }).load());
    },
    single: (name: AnyObjectName, opts: BuildOptions, size: number) => single(name, opts, size).toDataURL('image/png'),
    sheet: (opts: BuildOptions, theme: Theme) => sheet(opts, theme).toDataURL('image/png'),
  },
});
