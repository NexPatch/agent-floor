import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  RingGeometry,
  Vector3,
} from 'three';

// A folded paper plane, nose pointing +Z.
const planeGeo = (() => {
  const g = new BufferGeometry();
  const v = [
    // left wing
    0, 0, 0.22, -0.16, 0.02, -0.14, 0, 0, -0.08,
    // right wing
    0, 0, 0.22, 0, 0, -0.08, 0.16, 0.02, -0.14,
    // keel
    0, 0, 0.22, 0, -0.06, -0.1, 0, 0, -0.08,
  ];
  g.setAttribute('position', new Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
})();
const planeMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, side: DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.25 });
/**
 * The hero's plane (plan 043, D297): both faces in the geometry and a one-sided material,
 * so it shares the office's shader instead of compiling its own.
 */
const planeGeoBothFaces = (() => {
  const g = planeGeo.clone();
  const p = g.getAttribute('position').array as Float32Array;
  const back: number[] = [];
  for (let i = 0; i < p.length; i += 9) back.push(p[i], p[i + 1], p[i + 2], p[i + 6], p[i + 7], p[i + 8], p[i + 3], p[i + 4], p[i + 5]);
  g.setAttribute('position', new Float32BufferAttribute([...p, ...back], 3));
  g.computeVertexNormals();
  return g;
})();
const planeMatLean = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.25 });
const rippleGeo = new RingGeometry(0.5, 0.56, 48);

/** The paper plane by itself, nose to +Z, for @nexpatch/agent-objects. Its geometry and material are shared. */
export function paperPlane(): Mesh {
  const mesh = new Mesh(planeGeo, planeMat);
  mesh.castShadow = true;
  return mesh;
}

const SEGMENTS = 48;

interface Flight {
  /** Seconds until the plane leaves the hand (the sender's throw, world/gesture.ts RELEASE). */
  wait: number;
  from: () => Vector3;
  to: () => Vector3;
  onLaunch?: (plane: Mesh, seconds: number) => void;
  curve: QuadraticBezierCurve3;
  plane: Mesh;
  trail: Line;
  trailMat: LineBasicMaterial;
  t: number;
  duration: number;
  landed: boolean;
  fade: number;
  onLand: () => void;
}

interface Ripple {
  mesh: Mesh;
  mat: MeshBasicMaterial;
  t: number;
}

/** Flies paper planes between agents along arcs, with a fading trail. */
export class Courier {
  /** The hero: planes only, no trail lines or landing ripples (fewer shaders, D297). */
  static lean = false;
  /** Flight time against the floor's own (the hero flies slower, to be followed). */
  static slow = 1;
  readonly root = new Group();
  private flights: Flight[] = [];
  private ripples: Ripple[] = [];

  /**
   * Fly a plane from `from` to `to` (points, or functions read at take-off). With `delay` it waits
   * that long first, hidden: the sender's throw reaches its release. `onLaunch` gets the plane and
   * its flight time when it leaves, so the receiver can watch it come.
   */
  send(
    from: Vector3 | (() => Vector3),
    to: Vector3 | (() => Vector3),
    color: string,
    reduced: boolean,
    onLand: () => void,
    opts: { delay?: number; onLaunch?: (plane: Mesh, seconds: number) => void } = {},
  ) {
    const at = (p: Vector3 | (() => Vector3)) => (typeof p === 'function' ? p : () => p.clone());
    const trailGeo = new BufferGeometry();
    const trailMat = new LineBasicMaterial({ color, transparent: true, opacity: 0.85, toneMapped: false });
    const trail = new Line(trailGeo, trailMat);
    const plane = Courier.lean ? new Mesh(planeGeoBothFaces, planeMatLean) : new Mesh(planeGeo, planeMat);
    plane.scale.setScalar(1.6);
    plane.castShadow = true;
    plane.visible = false;
    if (Courier.lean) this.root.add(plane);
    else this.root.add(trail, plane);
    const flight: Flight = {
      wait: reduced ? 0 : (opts.delay ?? 0),
      from: at(from),
      to: at(to),
      onLaunch: opts.onLaunch,
      curve: new QuadraticBezierCurve3(),
      plane,
      trail,
      trailMat,
      t: 0,
      duration: 0,
      landed: false,
      fade: 1,
      onLand,
    };
    this.flights.push(flight);
    if (flight.wait <= 0) this.launch(flight, reduced);
  }

  /** The plane leaves the hand: its arc from here to there. */
  private launch(f: Flight, reduced = false) {
    const from = f.from();
    const to = f.to();
    const dist = from.distanceTo(to);
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 0.8 + dist * 0.28;
    f.curve = new QuadraticBezierCurve3(from, mid, to);
    f.trail.geometry.setFromPoints(f.curve.getPoints(SEGMENTS));
    f.trail.geometry.setDrawRange(0, 0);
    f.plane.position.copy(from);
    f.plane.visible = true;
    // Longer trips take a bit longer, but never drag.
    f.duration = reduced ? 0.01 : Math.min(2.2, 0.9 + dist * 0.06) * Courier.slow;
    f.wait = 0;
    f.onLaunch?.(f.plane, f.duration);
  }

  ripple(at: Vector3, color: string) {
    if (Courier.lean) return;
    const mat = new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    const mesh = new Mesh(rippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, 0.09, at.z);
    this.root.add(mesh);
    this.ripples.push({ mesh, mat, t: 0 });
  }

  update(dt: number) {
    const tangent = new Vector3();
    for (const f of this.flights) {
      if (f.wait > 0) {
        f.wait -= dt;
        if (f.wait <= 0) this.launch(f);
        continue;
      }
      if (!f.landed) {
        f.t = Math.min(1, f.t + dt / f.duration);
        // Ease in-out so the plane launches and lands softly.
        const e = f.t < 0.5 ? 2 * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 2) / 2;
        f.curve.getPoint(e, f.plane.position);
        f.curve.getTangent(Math.min(0.999, e), tangent);
        f.plane.lookAt(f.plane.position.clone().add(tangent));
        f.plane.rotateZ(Math.sin(f.t * Math.PI * 3) * 0.3);
        f.trail.geometry.setDrawRange(0, Math.ceil(e * SEGMENTS) + 1);
        if (f.t >= 1) {
          f.landed = true;
          f.plane.visible = false;
          f.onLand();
        }
      } else {
        f.fade -= dt * 1.6;
        f.trailMat.opacity = Math.max(0, f.fade) * 0.85;
      }
    }
    this.flights = this.flights.filter((f) => {
      if (f.landed && f.fade <= 0) {
        f.trail.geometry.dispose();
        f.trailMat.dispose();
        f.trail.removeFromParent();
        f.plane.removeFromParent();
        return false;
      }
      return true;
    });

    for (const r of this.ripples) {
      r.t += dt;
      const s = 1 + r.t * 2.2;
      r.mesh.scale.setScalar(s);
      r.mat.opacity = Math.max(0, 0.9 - r.t * 1.4);
    }
    this.ripples = this.ripples.filter((r) => {
      if (r.mat.opacity <= 0) {
        r.mat.dispose();
        r.mesh.removeFromParent();
        return false;
      }
      return true;
    });
  }

  clear() {
    for (const f of this.flights) {
      f.trail.geometry.dispose();
      f.trailMat.dispose();
    }
    for (const r of this.ripples) r.mat.dispose();
    this.flights = [];
    this.ripples = [];
    this.root.clear();
  }
}
