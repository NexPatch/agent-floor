/**
 * An agent's face from its figure (NexPatch infra plan 050, D359): head and shoulders in a
 * pastel disc, everything outside the disc transparent, as AgenticOS's faces want it
 * (infra stacks/agenticos/README.md, "Agent faces"). Driven by scripts/portraits.mjs.
 */
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  WebGLRenderer,
} from 'three';
import { buildFigure, lookColours, lookFor } from '../src/index.ts';

export interface PortraitAgent {
  slug: string;
  name: string;
  role?: string;
  look?: unknown;
}

const SIZE = 512;
/** Drawn larger and scaled down, for smooth edges at every size a face is shown in. */
const OVER = 4;

const canvas = (w: number, h = w) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE * OVER, SIZE * OVER, false);
renderer.outputColorSpace = SRGBColorSpace;

/** The disc: the agent's signature colour, mixed far into white. */
function pastel(hex: string) {
  const c = new Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, SRGBColorSpace);
  return `#${c.setHSL(hsl.h, Math.min(0.75, 0.3 + hsl.s * 0.5), 0.86, SRGBColorSpace).getHexString(SRGBColorSpace)}`;
}

function portrait(agent: PortraitAgent, accent: string): HTMLCanvasElement {
  const look = lookFor({ id: agent.slug, role: agent.role, look: agent.look });
  const figure = buildFigure(look, { accent, detail: 10, arms: 'jointed' });
  // The figure faces -z; a slight turn gives the face depth and keeps both eyes.
  figure.root.rotation.y = 0.26;
  figure.head.rotation.x = 0.12; // looks up to the camera

  // The rims lie half inside the face, unseen from afar; this close they would look broken.
  figure.head.traverse((o) => {
    if (o instanceof Mesh && o.position.z < -0.23 && (o.geometry instanceof TorusGeometry || o.geometry instanceof BoxGeometry)) o.position.z -= 0.022;
  });

  const scene = new Scene();
  scene.add(figure.root, new HemisphereLight('#ffffff', '#e6ddd6', 2.6));
  const key = new DirectionalLight('#fff6ee', 2.2);
  key.position.set(-1.4, 2.4, -3.4);
  const rim = new DirectionalLight('#ffffff', 0.9);
  rim.position.set(2.4, 2, 1.5);
  scene.add(key, rim);

  const camera = new PerspectiveCamera(17.2, 1, 0.1, 20);
  camera.position.set(0, 1.85, -2.95); // from a little above, so a bun shows
  camera.lookAt(0, 1.285, 0);
  renderer.render(scene, camera);

  const big = canvas(SIZE * OVER);
  const g = big.getContext('2d')!;
  const r = big.width / 2;
  g.beginPath();
  g.arc(r, r, r - OVER, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = pastel(lookColours(look, accent).outfit);
  g.fillRect(0, 0, big.width, big.height);
  g.drawImage(renderer.domElement, 0, 0);
  return scaled(big, SIZE);
}

/** Scaled down in halves, so no pixel is skipped. */
function scaled(from: HTMLCanvasElement, size: number): HTMLCanvasElement {
  let c = from;
  while (c.width > size) {
    const half = canvas(Math.max(size, Math.floor(c.width / 2)));
    const g = half.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, half.width, half.height);
    c = half;
  }
  return c;
}

/** Every face with its name, large and at the console's small sizes, on light and dark. */
function sheet(agents: PortraitAgent[], accent: string): HTMLCanvasElement {
  const cols = Math.min(5, agents.length);
  const [w, h] = [300, 330];
  const out = canvas(cols * w, Math.ceil(agents.length / cols) * h);
  const g = out.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, out.width, out.height);
  agents.forEach((agent, i) => {
    const [x, y] = [(i % cols) * w, Math.floor(i / cols) * h];
    const face = portrait(agent, accent);
    g.drawImage(scaled(face, 200), x + 50, y + 12);
    g.fillStyle = '#131313';
    g.textAlign = 'center';
    g.font = '600 19px system-ui, sans-serif';
    g.fillText(agent.name, x + w / 2, y + 238);
    g.fillRect(x + w / 2, y + 256, w / 2, 62);
    let dx = 12;
    for (const s of [56, 32, 24]) {
      g.drawImage(scaled(face, s), x + dx, y + 287 - s / 2);
      g.drawImage(scaled(face, s), x + w / 2 + dx, y + 287 - s / 2);
      dx += s + 9;
    }
  });
  return out;
}

Object.assign(window, {
  __portraits: {
    face: (agent: PortraitAgent, accent: string) => portrait(agent, accent).toDataURL('image/png'),
    sheet: (agents: PortraitAgent[], accent: string) => sheet(agents, accent).toDataURL('image/png'),
  },
});
