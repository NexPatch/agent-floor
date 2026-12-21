import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, RingGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import { Kit } from './kit';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Agent, Status } from '../../shared/protocol';
import { clay, G } from './materials';
import { seg } from './quality';
import { STATUS_COLORS, statusColors } from './palette';
import { describeFigure, HAIR_STYLES, lookFor, type GroupName, type Shape } from '../../packages/agent-figure/src/index.ts';
import { BRAND } from '../brand';
import type { Seat } from './layout';
import { makeCanvas } from './text';
import { Spring, damp, dampAngle } from './motion';
import { Bouts, Glance, Typist, random, seedOf } from './fidget';
import { THROW_END, catchPose, nod, throwPose } from './gesture';
import { allowedSpeed, gaitFor, legs, nextSpeed, roundRoute, routeLength, type Waypoint } from './gait';

const SEAT_H = 0.5;
const STAND_H = 0.78;
/** Walking pace (m/s); long trips are faster, up to a jog at MAX_PACE (see paceFor, gait.ts gaitFor). */
const WALK_SPEED = 1.3;
const MAX_PACE = 4.2;

type Mode = 'walking' | 'seated' | 'leaving' | 'gone';

// ---------------------------------------------------------------- badges
// Shared canvas textures for the floating attention badges.
const badgeCache = new Map<string, SpriteMaterial>();
function badge(kind: 'waiting' | 'error' | 'done' | 'thinking') {
  let m = badgeCache.get(kind);
  if (m) return m;
  const { ctx, texture } = makeCanvas(128, 128);
  // Saturated tones under a white glyph, on either theme.
  const color = statusColors('light')[kind];
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = kind === 'thinking' ? '#ffffff' : color;
  ctx.beginPath();
  ctx.arc(64, 60, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'done') {
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(42, 62);
    ctx.lineTo(58, 78);
    ctx.lineTo(88, 46);
    ctx.stroke();
  } else if (kind === 'thinking') {
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(40 + i * 24, 60, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillRect(58, 30, 12, 38);
    ctx.beginPath();
    ctx.arc(64, 84, 7.5, 0, Math.PI * 2);
    ctx.fill();
  }
  m = new SpriteMaterial({ map: texture, depthWrite: false, transparent: true });
  badgeCache.set(kind, m);
  return m;
}

/**
 * The status ring: twelve dashes, so it never reads as the solid selection ring (one accent,
 * one meaning); it turns while the agent works or thinks, which tells those apart from waiting.
 */
const ringGeo = (() => {
  const dashes = 12;
  const parts = [];
  for (let i = 0; i < dashes; i++) parts.push(new RingGeometry(0.44, 0.54, 4, 1, (i / dashes) * Math.PI * 2, (Math.PI * 2) / dashes - 0.16));
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
})();
export const RING_GEOMETRY = ringGeo;
const selectGeo = new TorusGeometry(0.66, 0.035, 6, 48);
const torusGeo = new Map<string, TorusGeometry>();

/** The floor's (cached, quality-scaled) geometry for a shape of the figure package. */
function figureGeo(s: Shape): BufferGeometry {
  switch (s.kind) {
    case 'box':
      return G.box(s.w, s.h, s.d);
    case 'rbox':
      return G.rbox(s.w, s.h, s.d, s.r);
    case 'sphere':
      return G.sphere(s.r, s.ws, s.hs);
    case 'hemi':
      return G.hemi(s.r);
    case 'capsule':
      return G.capsule(s.r, s.l, s.s);
    case 'cyl':
      return G.cyl(s.rt, s.rb, s.h, s.s);
    case 'torus': {
      const key = `${s.r},${s.tube},${s.rs},${s.ts},${s.arc ?? ''}`;
      let g = torusGeo.get(key);
      if (!g) torusGeo.set(key, (g = new TorusGeometry(s.r, s.tube, seg(s.rs, 3), seg(s.ts, 6), s.arc)));
      return g;
    }
  }
}
const hitGeo = new BoxGeometry(0.7, 1.7, 0.7);
const hitMat = new MeshBasicMaterial({ visible: false });
/** Raycasts for picking only look at this layer. */
export const PICK_LAYER = 1;


/**
 * One agent. A small clay figure that walks in from the door, sits at its desk,
 * types, thinks, waves when it needs you, celebrates when done, and walks out.
 */
export class Character {
  readonly root = new Group();
  readonly id: string;
  private body = new Group();
  private torso = new Group();
  private head = new Group();
  private armL = new Group();
  private armR = new Group();
  private legL = new Group();
  private legR = new Group();
  private shinL = new Group();
  private shinR = new Group();
  private eyes = new Group();
  private hitbox: Mesh;
  private badge = new Sprite(badge('thinking'));
  private badgeKind: string | null = null;
  private badgeScale = new Spring(0, { response: 0.35, damping: 0.62 });
  private statusRing: Mesh;
  /**
   * The status ring for the hero's crowd (world/crowd.ts): where it lies (an anchor in the
   * scene), whether it shows and its colour. The ring mesh itself is not in the scene there.
   */
  get ring() {
    return { anchor: this.ringAnchor ?? this.statusRing, shown: this.statusRing.visible, color: this.statusMat.color };
  }
  private ringAnchor: Object3D | null = null;
  /** Floating attention badges; off in the hero, where the ring and the screen show state. */
  static badges = true;
  /**
   * The hero (plan 043, D297): nobody selects or picks anyone, so no selection ring, badge or
   * hit box in the scene, and the status ring only as an anchor: shaders the hero would
   * compile for nothing.
   */
  static lean = false;
  private statusMat: MeshBasicMaterial;
  private selectRing: Mesh;
  private selectScale = new Spring(0, { response: 0.3, damping: 0.7 });
  private fade = new Spring(1, { response: 0.4, damping: 1 });
  private hop = new Spring(0, { response: 0.28, damping: 0.45 });
  private shake = 0;
  private hoverLift = new Spring(0, { response: 0.25, damping: 0.8 });
  /** The agent's own picture as a round billboard above the head (optional). */
  private avatar: Sprite | null = null;
  private avatarSrc = '';

  mode: Mode = 'seated';
  /** The walk ahead, corners rounded (world/gait.ts). */
  private path: Waypoint[] = [];
  /** Waypoints of the building route still ahead (the rest are the seat path). */
  private entryLeft = 0;
  /** The geometry the current walk was planned on, to notice a new layout. */
  routeKey = '';
  /** The pace this walk aims for, and the speed right now (it speeds up and slows down). */
  private cruise = WALK_SPEED;
  private speed = 0;
  /** Seconds left of leaning forward before standing up. */
  private riseDelay = 0;
  /** Where the head looks while walking: a little into the coming turn. */
  private lookAhead = 0;
  private seat: Seat | null = null;
  get currentSeat(): Seat | null {
    return this.seat;
  }
  private status: Status = 'idle';
  /** 1 seated, 0 standing; a spring, so sitting down settles with a small give. */
  private sit = new Spring(1, { response: 0.55, damping: 0.78 });
  private get sitAmount() {
    return this.sit.value;
  }
  /** Strides walked (two steps each): the legs follow it (world/gait.ts legs). */
  private walkPhase = 0;
  /** How much of a stride shows (0 standing, 1 walking). */
  private gaitAmount = 0;
  private blinkAt = 0;
  private lookTarget: Vector3 | null = null;
  private lookUntil = 0;
  private gestureUntil = 0;
  /** Hand-overs (world/gesture.ts): when this agent began a throw, and when a plane lands with it. */
  private throwStart = -Infinity;
  private landAt = -Infinity;
  /** Where an incoming plane is, while it flies: the head and body follow it. */
  private track: (() => Vector3) | null = null;
  private phase: number;

  // ---- seated movements (world/fidget.ts), each agent with its own random numbers
  private rand: () => number;
  private typist: Typist;
  /** Where the eyes go on the screen while working, and where the head turns when idle. */
  private gazeX: Glance;
  private gazeY: Glance;
  private lookX: Glance;
  private lookY: Glance;
  /** Weight shifts and a slow swivel of the chair while idle; the head's tilt while thinking. */
  private shift: Glance;
  private swivel: Glance;
  private tilt: Glance;
  /** Talking: one gesture, then another. Waiting: a wave, a rest, another wave. */
  private gesture: Glance;
  private wave: Bouts;
  private breathRate: number;

  // ---- joint springs: each part at its own pace, so a pose change runs through the body
  // (the torso leads, arms and head follow) and settles with a little give instead of stopping
  // dead. Taps and the head shake are added on top, so they stay crisp.
  private armLx = new Spring(0, { response: 0.26, damping: 0.72 });
  private armLz = new Spring(0, { response: 0.3, damping: 0.8 });
  private armRx = new Spring(0, { response: 0.26, damping: 0.72 });
  private armRz = new Spring(0, { response: 0.3, damping: 0.8 });
  private torsoX = new Spring(0, { response: 0.45, damping: 0.82 });
  private torsoZ = new Spring(0, { response: 0.7, damping: 0.9 });
  private headX = new Spring(0, { response: 0.24, damping: 0.85 });
  private headY = new Spring(0, { response: 0.24, damping: 0.85 });
  private headZ = new Spring(0, { response: 0.3, damping: 0.85 });
  private onGone?: () => void;

  constructor(agent: Agent) {
    this.id = agent.id;
    // The figure from @nexpatch/agent-figure (plan 050, D355): the agent's chosen look where
    // it names a part (looks.toml, carried by its events), a hash of its id for the rest.
    const look = lookFor(agent);
    this.phase = (HAIR_STYLES.indexOf(look.hair_style) + 1) * 1.7;
    const rand = (this.rand = random(seedOf(agent.id)));
    this.typist = new Typist(rand);
    this.gazeX = new Glance(rand, -0.16, -0.05, [0.9, 2.6], 0.03);
    this.gazeY = new Glance(rand, -0.14, 0.14, [0.7, 2.4], 0.07);
    this.lookX = new Glance(rand, -0.08, 0.1, [2, 5], 0.05);
    this.lookY = new Glance(rand, -0.55, 0.55, [1.5, 4.5], 0.25);
    this.shift = new Glance(rand, -0.05, 0.05, [2.5, 6], 0.03);
    this.swivel = new Glance(rand, -0.2, 0.2, [3, 8], 0.1);
    this.tilt = new Glance(rand, 0.1, 0.3, [1.5, 3.5], 0.08);
    this.gesture = new Glance(rand, 0.8, 1.45, [0.25, 0.7], 0.2);
    this.wave = new Bouts(rand, [1, 1.6], [1, 2.2]);
    this.breathRate = 1.4 + rand() * 0.5;
    const spec = describeFigure(look, { accent: BRAND.accent, lead: agent.role.toLowerCase() === 'lead' });

    // Every moving part is batched into a single mesh (colours baked into
    // vertices), so a character costs ~9 draws instead of ~35.
    const groups: Record<GroupName | 'body', Group> = {
      body: this.body, torso: this.torso, head: this.head, eyes: this.eyes, armL: this.armL, armR: this.armR,
      legL: this.legL, legR: this.legR, shinL: this.shinL, shinR: this.shinR,
    };
    for (const [name, joint] of Object.entries(spec.joints) as [GroupName, (typeof spec.joints)[GroupName]][]) {
      const k = new Kit();
      for (const p of spec.parts) {
        if (p.group !== name) continue;
        k.add(figureGeo(p.shape), clay(p.colour, p.roughness === undefined ? {} : { roughness: p.roughness }), ...p.at, {
          rx: p.rx, ry: p.ry, rz: p.rz, sx: p.sx, sy: p.sy, sz: p.sz, cast: p.cast,
        });
      }
      groups[name].add(k.build());
      groups[name].position.set(...joint.at);
      groups[joint.parent].add(groups[name]);
    }

    this.root.add(this.body);

    // Status ring on the floor (semantic: colour = status).
    this.statusMat = new MeshBasicMaterial({ color: STATUS_COLORS.idle, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    this.statusRing = new Mesh(ringGeo, this.statusMat);
    this.statusRing.rotation.x = -Math.PI / 2;
    this.statusRing.position.y = 0.075;
    if (Character.lean) {
      this.ringAnchor = new Object3D();
      this.ringAnchor.rotation.x = -Math.PI / 2;
      this.ringAnchor.position.y = 0.075;
      this.root.add(this.ringAnchor);
    } else this.root.add(this.statusRing);

    this.selectRing = new Mesh(selectGeo, new MeshBasicMaterial({ color: BRAND.accent, toneMapped: false }));
    this.selectRing.rotation.x = -Math.PI / 2;
    this.selectRing.position.y = 0.08;
    this.selectRing.scale.setScalar(0.001);
    this.selectRing.visible = false;
    if (!Character.lean) this.root.add(this.selectRing);

    this.badge.position.y = 1.85;
    this.badge.scale.setScalar(0.001);
    this.badge.visible = false;
    this.badge.renderOrder = 10;
    if (!Character.lean) this.root.add(this.badge);

    // An invisible hit box for picking, so hover tests one box, not every triangle.
    this.hitbox = new Mesh(hitGeo, hitMat);
    this.hitbox.position.y = 0.85;
    this.hitbox.layers.set(PICK_LAYER);
    if (!Character.lean) this.root.add(this.hitbox);

    this.root.traverse((o) => {
      o.userData.agentId = agent.id;
    });
  }

  // ---------------------------------------------------------------- commands

  setSeat(seat: Seat, instant = false) {
    this.seat = seat;
    if (instant) {
      this.mode = 'seated';
      this.sit.value = this.sit.target = 1;
      this.root.position.set(seat.x, 0, seat.z);
      this.root.rotation.y = seat.yaw;
    }
  }

  /** Spawn at the building entrance and walk the whole way to the seat. */
  arrive(entry: [number, number][], seat: Seat) {
    this.seat = seat;
    const [start, ...rest] = entry;
    this.root.position.set(start[0], 0, start[1]);
    this.mode = 'walking';
    this.sit.value = this.sit.target = 0;
    this.sit.velocity = 0;
    this.speed = 0;
    this.fade.value = 0;
    this.fade.target = 1;
    this.setPath([...rest, ...seat.path]);
    this.entryLeft = rest.length;
    // Come in already facing the way in.
    const first = this.path[0];
    if (first) this.root.rotation.y = Math.atan2(-(first.x - start[0]), -(first.z - start[1]));
  }

  /**
   * The office was laid out again while this character walks (someone joined or left: desks,
   * door and office width move). Plan the rest of the walk from where it stands, so it never
   * cuts through the new walls or desks: outside the office it gets back onto the corridor's
   * centre line and walks to the new door; inside it takes the free lane along the corridor
   * wall. `entry` and `seat` are in this room's local coordinates, like the character.
   */
  replan(entry: [number, number][], seat: Seat, roomDepth: number) {
    if (this.mode !== 'walking' && this.mode !== 'leaving') return;
    const p = this.root.position;
    const here: [number, number] = [p.x, p.z];
    const doorOut = entry[entry.length - 1];
    const doorLine = entry[entry.length - 2];
    const front = seat.path[0][1];
    const inside = p.z < roomDepth / 2 - 0.05;
    let route: [number, number][];
    if (this.mode === 'walking') {
      this.seat = seat;
      if (inside) route = [[here[0], front], ...seat.path];
      else if (this.entryLeft >= 2) route = entry.slice(entry.length - this.entryLeft).concat(seat.path);
      else route = [[here[0], doorLine[1]], doorLine, doorOut, ...seat.path];
      this.entryLeft = inside ? 0 : Math.max(this.entryLeft, 2);
    } else {
      const exit = [...entry].reverse();
      if (inside) route = [[here[0], front], [doorOut[0], front], ...exit];
      else route = [[here[0], doorLine[1]], ...exit.slice(2)];
    }
    this.setPath(route);
  }

  /** Walk this route from where the agent stands, its corners rounded. */
  private setPath(route: [number, number][]) {
    this.path = roundRoute(this.root.position, route);
    this.cruise = this.paceFor(this.path);
  }

  /**
   * Long trips are taken briskly, so arrivals take about 9 s as before: above ~2 m/s the agent
   * jogs (gait.ts gaitFor) instead of sliding its feet. Speeding up, corners and slowing down at
   * the end cost time, so the pace aims a little under 9 s.
   */
  private paceFor(path: Waypoint[]) {
    return Math.min(MAX_PACE, Math.max(WALK_SPEED, routeLength(this.root.position, path) / 7));
  }

  /** Stand up and walk out along `exit` (office door, corridor, front door). */
  leave(exit: [number, number][], onGone: () => void): boolean {
    if (this.mode === 'leaving' || this.mode === 'gone') return false;
    // Still on the way in: the seat path behind it is not where it stands (World re-plans).
    const wasWalking = this.mode === 'walking';
    this.mode = 'leaving';
    this.onGone = onGone;
    const back = this.seat ? [...this.seat.path].reverse().slice(1) : [];
    // From the chair: lean forward first, then stand up.
    if (!wasWalking && this.sitAmount > 0.5) this.riseDelay = 0.28;
    this.setPath([...back, ...exit]);
    this.entryLeft = 0;
    return wasWalking;
  }

  /** Turn to face a world-space point for a moment (talking / listening). */
  /** Throw a paper plane toward a world-space point (world/gesture.ts throwPose). */
  throwTo(point: Vector3) {
    this.lookAtWorld(point, THROW_END + 0.6);
    this.throwStart = performance.now() / 1000;
  }

  /** A plane is on its way: follow it (`track` gives where it is) and catch it in `seconds`. */
  expect(track: () => Vector3, seconds: number) {
    this.track = track;
    this.landAt = performance.now() / 1000 + seconds;
  }

  /** Where the right hand is, in world space: the plane leaves from here. */
  handWorld(out = new Vector3()) {
    return this.armR.localToWorld(out.set(0, -0.33, 0));
  }

  lookAtWorld(point: Vector3, seconds = 2.4, gesture = false) {
    this.lookTarget = point.clone();
    this.lookUntil = performance.now() / 1000 + seconds;
    if (gesture) this.gestureUntil = this.lookUntil;
  }

  setStatus(status: Status) {
    if (status === this.status) return;
    const prev = this.status;
    this.status = status;
    this.statusMat.color.set(STATUS_COLORS[status]);
    if (status === 'done' && prev !== 'done') this.hop.velocity = 5.5;
    if (status === 'error' && prev !== 'error') this.shake = 1;
    const kind = status === 'waiting' || status === 'error' || status === 'done' || status === 'thinking' ? status : null;
    if (kind !== this.badgeKind) {
      this.badgeKind = kind;
      if (kind) {
        this.badge.material = badge(kind);
        this.badgeScale.value = 0;
        this.badgeScale.target = kind === 'thinking' ? 0.34 : 0.44;
      } else this.badgeScale.target = 0;
    }
  }

  setSelected(on: boolean) {
    this.selectScale.target = on ? 1 : 0;
  }

  setHovered(on: boolean) {
    this.hoverLift.target = on ? 1 : 0;
  }

  headWorld(out = new Vector3()) {
    return this.head.getWorldPosition(out);
  }

  // ---------------------------------------------------------------- frame

  update(dt: number, t: number, reduced: boolean) {
    if (this.mode === 'gone') return;
    const now = performance.now() / 1000;

    // ---- locomotion (world/gait.ts): speed up, slow for corners, stop at the end
    let moving = false;
    let moved = 0;
    let turned = 0;
    if ((this.mode === 'walking' || this.mode === 'leaving') && this.sitAmount < 0.05) {
      const pos = this.root.position;
      const next = this.path[0];
      if (next) {
        // Turn toward the way ahead before walking off (from the chair it is behind).
        const want = Math.atan2(-(next.x - pos.x), -(next.z - pos.z));
        const err = Math.abs(angleTo(this.root.rotation.y, want));
        const facing = Math.min(1, Math.max(0, (Math.cos(err) - 0.2) / 0.8));
        this.speed = nextSpeed(this.speed, allowedSpeed(pos, this.path, this.cruise) * facing, dt);
        let step = this.speed * dt;
        // Walk the step along the route, past as many of its points as it reaches.
        while (step > 0 && this.path.length) {
          const p = this.path[0];
          const dx = p.x - pos.x;
          const dz = p.z - pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= step || dist < 0.005) {
            pos.x = p.x;
            pos.z = p.z;
            step -= dist;
            moved += dist;
            this.path.shift();
            this.entryLeft = Math.max(0, this.entryLeft - p.passes);
          } else {
            pos.x += (dx / dist) * step;
            pos.z += (dz / dist) * step;
            moved += step;
            step = 0;
          }
        }
        moving = moved > 1e-4;
        // Face the way it goes (forward is -Z); the rounded route turns it gently.
        const before = this.root.rotation.y;
        const ahead = this.path[0] ?? next;
        const away = Math.hypot(ahead.x - pos.x, ahead.z - pos.z) > 1e-3;
        const dir = away ? Math.atan2(-(ahead.x - pos.x), -(ahead.z - pos.z)) : before;
        this.root.rotation.y = dampAngle(before, dir, 9, dt);
        turned = Math.abs(angleTo(before, this.root.rotation.y));
        // The head looks a little further: into the next turn.
        const far = this.path[Math.min(this.path.length - 1, 6)] ?? next;
        const look =
          Math.hypot(far.x - pos.x, far.z - pos.z) > 0.05 ? angleTo(this.root.rotation.y, Math.atan2(-(far.x - pos.x), -(far.z - pos.z))) : 0;
        this.lookAhead = damp(this.lookAhead, Math.max(-0.5, Math.min(0.5, look)), 5, dt);
      }
      if (!this.path.length) {
        this.speed = 0;
        if (this.mode === 'walking') this.mode = 'seated';
        else {
          this.fade.target = 0;
          if (this.fade.value < 0.03) {
            this.mode = 'gone';
            this.onGone?.();
            return;
          }
        }
      }
    } else this.lookAhead = damp(this.lookAhead, 0, 5, dt);

    // Standing up / sitting down
    let wantSit = this.mode === 'seated' ? 1 : 0;
    if (this.riseDelay > 0) {
      this.riseDelay -= dt;
      wantSit = 1;
    }
    if (this.mode === 'seated' && this.seat) {
      // Slide onto the chair and turn to the desk.
      const pos = this.root.position;
      pos.x = damp(pos.x, this.seat.x, 10, dt);
      pos.z = damp(pos.z, this.seat.z, 10, dt);
    }
    this.sit.target = wantSit;
    this.sit.update(dt);

    // ---- facing
    let yawTarget: number | null = null;
    // Idle in the chair: a slow swivel now and then.
    const lazy = this.status === 'idle' || this.status === 'done';
    if (this.mode === 'seated' && this.seat) yawTarget = this.seat.yaw + (lazy ? this.swivel.value * (reduced ? 0.25 : 1) : 0);
    // Something to look at: a plane coming in, or someone (talking, a hand-over). The head turns
    // first and further, the body follows (headTurn below).
    const watching = this.track && now < this.landAt + 0.1 ? this.track() : null;
    if (!watching && this.track && now >= this.landAt + 0.1) this.track = null;
    const sight = watching ?? (this.lookTarget && now < this.lookUntil ? this.lookTarget : null);
    let headTurn = 0;
    let headUp = 0;
    if (sight && this.mode === 'seated') {
      const p = this.root.parent ? this.root.parent.worldToLocal(sight.clone()) : sight;
      const dx = p.x - this.root.position.x, dz = p.z - this.root.position.z;
      yawTarget = Math.atan2(-dx, -dz);
      headTurn = Math.max(-0.6, Math.min(0.6, angleTo(this.root.rotation.y, yawTarget) * 0.6));
      // Up at a plane in the air; level at a head across the room.
      headUp = Math.max(-0.3, Math.min(0.45, Math.atan2(p.y - 1.4, Math.hypot(dx, dz)) * 0.7));
    }
    if (yawTarget !== null) this.root.rotation.y = dampAngle(this.root.rotation.y, yawTarget, 6, dt);

    // ---- posture
    // Seated 1, standing 0; a little past 1 while settling into the chair.
    const s = Math.min(1.06, Math.max(0, this.sitAmount));
    const base = STAND_H + (SEAT_H - STAND_H) * s;
    this.hop.update(dt);
    const hop = Math.max(0, this.hop.value) * 0.25;
    this.body.position.y = base + hop;

    const st = this.status;
    const working = st === 'working' && this.mode === 'seated';
    const thinking = st === 'thinking' && this.mode === 'seated';
    const waiting = st === 'waiting';
    const idle = (st === 'idle' || st === 'done' || st === 'offline') && this.mode === 'seated';
    const talking = now < this.gestureUntil;
    const k = reduced ? 0.25 : 1;

    // Legs (world/gait.ts legs): the stride follows the distance walked, so a foot on the floor
    // stays where it is. Starting and stopping blend the stride in and out; turning on the spot
    // makes small steps.
    const { step: stride, duty } = gaitFor(this.speed);
    const shuffle = !moving && turned > 0.002 && s < 0.05 ? 1 : 0;
    this.walkPhase += moved / (2 * stride) + turned * 0.35 * shuffle;
    const amount = moving ? Math.min(1, this.speed / 0.7) : 0;
    this.gaitAmount = damp(this.gaitAmount, Math.max(amount, shuffle * 0.45), moving ? 30 : 8, dt);
    const a = this.gaitAmount;
    const g = legs(this.walkPhase, stride, duty);
    this.legL.rotation.x = s * (Math.PI / 2) + g.l.thigh * a;
    this.legR.rotation.x = s * (Math.PI / 2) + g.r.thigh * a;
    this.shinL.rotation.x = -s * (Math.PI / 2) - g.l.knee * a;
    this.shinR.rotation.x = -s * (Math.PI / 2) - g.r.knee * a;
    // The hip rides over the foot on the floor, and sways a little toward it.
    this.body.position.y -= g.drop * a;
    this.body.rotation.z = damp(this.body.rotation.z, Math.sin(this.walkPhase * Math.PI * 2) * 0.045 * a, 12, dt);
    const swingL = g.l.thigh * a;
    const swingR = g.r.thigh * a;
    const jog = g.run * a;

    // Seated movements (world/fidget.ts): typing in bursts, glances, looking around, waves.
    const r = reduced ? 0.25 : 1;
    this.typist.update(dt);
    const gx = this.gazeX.update(dt), gy = this.gazeY.update(dt);
    const lkx = this.lookX.update(dt), lky = this.lookY.update(dt);
    const shift = this.shift.update(dt);
    this.swivel.update(dt);
    const tilt = this.tilt.update(dt);
    const gesture = this.gesture.update(dt);
    const waving = this.wave.update(dt);
    let tapL = 0, tapR = 0;

    // Arms
    let lx = 0, rx = 0, lz = 0, rz = 0;
    if (a > 0.05) {
      // Each arm swings with the opposite leg; the arm springs let it trail a little.
      // Jogging: bigger swings, carried further forward.
      lx = swingR * (0.95 + 0.4 * jog) + 0.06 + 0.3 * jog;
      rx = swingL * (0.95 + 0.4 * jog) + 0.06 + 0.3 * jog;
      lz = 0.07;
      rz = -0.07;
    } else if (s > 0.05 && s < 0.95) {
      // Sitting down or getting up: hands forward, toward the desk and the chair.
      lx = rx = 0.55 * Math.sin(Math.PI * s);
    } else if (working) {
      if (this.typist.typing) {
        // Hands on the keys; each tap lifts a hand a little.
        lx = rx = 1.22;
        tapL = this.typist.l * 0.1 * r;
        tapR = this.typist.r * 0.1 * r;
      } else {
        // A pause: hands hover back, or the right hand goes to the mouse.
        lx = rx = 1.08;
      }
      lz = 0.25;
      rz = this.typist.mouse ? -0.5 : -0.25;
    } else if (thinking) {
      // Chin on the right hand, the left arm across.
      lx = 0.9;
      lz = 0.25;
      rx = 2.35;
      rz = -0.62;
    } else if (waiting) {
      // A wave, a rest with the hand half up, another wave.
      if (waving) {
        rz = 2.7 + Math.sin(this.wave.t * 12) * 0.28 * r;
        rx = 0.1;
      } else {
        rz = 0.9;
        rx = 0.35;
      }
      lx = 0.4;
    } else if (talking) {
      // One gesture, then another, not a metronome.
      rx = 1.1 + (gesture - 1.1) * r;
      rz = -0.2 - (gesture - 0.8) * 0.25 * r;
      lx = 0.5;
    } else if (idle) {
      lx = 0.45 + shift;
      rx = 0.45 - shift;
      lz = 0.12;
      rz = -0.12;
    }
    const to = (j: Spring, v: number) => {
      j.target = v;
      return j.update(dt);
    };
    // Hand-overs (world/gesture.ts): a throw, or a catch, takes over the right arm and adds to
    // the torso. Not while walking: the legs and arms are busy.
    const hand = a > 0.05 ? null : (throwPose(now - this.throwStart) ?? catchPose(this.landAt - now));
    if (hand) {
      rx = hand.rx;
      rz = hand.rz;
      tapR = 0;
    }
    if (hand?.snap) this.armRx.tune(0.11, 0.7);
    else this.armRx.tune(0.26, 0.72);
    this.armL.rotation.x = to(this.armLx, lx) + tapL;
    this.armR.rotation.x = to(this.armRx, rx) + tapR;
    this.armL.rotation.z = to(this.armLz, lz);
    this.armR.rotation.z = to(this.armRz, rz);

    // Torso lean: forward when typing (a little less in a pause), back when idle.
    const breathe = Math.sin(t * this.breathRate + this.phase) * 0.012 * k;
    let lean = working ? (this.typist.typing ? 0.16 : 0.1) : idle ? -0.14 : thinking ? 0.04 : 0;
    // Walking: a slight lean into the walk, more when faster. Sitting down and getting up: the
    // hips bend, most halfway. Before getting up: lean forward first.
    lean += a * (0.05 + 0.03 * Math.min(this.speed, 2)) + 0.1 * jog;
    lean += 0.42 * Math.sin(Math.PI * Math.min(1, s));
    if (hand) lean += hand.lean;
    if (this.riseDelay > 0) lean = Math.max(lean, 0.3);
    this.torso.rotation.x = to(this.torsoX, -lean);
    // Idle: the weight moves from one side to the other now and then.
    this.torso.rotation.z = to(this.torsoZ, idle ? shift * r : 0);
    // Shoulders turn against the hips.
    this.torso.rotation.y = damp(this.torso.rotation.y, (swingR - swingL) * 0.14 + (hand ? hand.twist : 0), 12, dt);
    this.torso.scale.y = 1 + breathe;

    // Head: reading the screen while working, a tilt while thinking, looking around when idle,
    // a shake on error. Glances jump and hold; the head's springs make them quick and soft.
    let hx = 0, hz = 0, hy = 0;
    if (working) {
      hx = gx;
      hy = gy * (this.typist.typing ? 1 : 1.8) * r;
    }
    if (thinking) {
      hz = tilt;
      hx = 0.18;
      hy = lky * 0.6 * r;
    }
    if (idle) {
      hx = lkx * r;
      hy = lky * r;
    }
    hy += this.lookAhead;
    // Looking at something: the head leads the body's turn and looks up at a plane; after a
    // catch, a nod.
    if (headTurn || headUp) {
      hy = hy * 0.3 + headTurn;
      hx = hx * 0.3 + headUp;
    }
    hx -= nod(now - this.landAt) * r;
    let shake = 0;
    if (this.shake > 0) {
      shake = Math.sin(this.shake * 30) * 0.35 * this.shake;
      this.shake = Math.max(0, this.shake - dt * 1.4);
    }
    this.head.rotation.x = to(this.headX, hx);
    this.head.rotation.z = to(this.headZ, hz);
    this.head.rotation.y = to(this.headY, hy) + shake;

    // Blink
    if (t > this.blinkAt) this.blinkAt = t + 2 + this.rand() * 4;
    const blinking = this.blinkAt - t < 0.12;
    this.eyes.scale.y = blinking ? 0.15 : 1;

    // Badge bobs above the head.
    this.badgeScale.update(dt);
    const bs = Math.max(0.001, this.badgeScale.value);
    this.badge.scale.setScalar(bs);
    this.badge.visible = Character.badges && bs > 0.01;
    const lift = (1 - s) * 0.14 + hop;
    // With a picture above the head, the status badge floats above the picture.
    this.badge.position.y = 2.02 + lift + (this.avatar ? 0.4 : 0) + Math.sin(t * 3 + this.phase) * 0.04 * k;
    if (this.avatar) this.avatar.position.y = 1.98 + lift;

    // Rings
    this.selectScale.update(dt);
    const sel = Math.max(0.001, this.selectScale.value);
    this.selectRing.visible = sel > 0.01;
    this.selectRing.scale.setScalar(sel * (1 + Math.sin(t * 3) * 0.03 * k));
    this.statusRing.visible = this.mode !== 'leaving';
    const spin = st === 'working' ? 0.9 : st === 'thinking' ? 0.35 : 0;
    if (spin) (this.ringAnchor ?? this.statusRing).rotation.z += spin * k * dt;
    this.statusMat.opacity = (0.35 + (st === 'working' || st === 'waiting' ? Math.sin(t * 4) * 0.15 * k + 0.15 : 0)) * this.fade.value;

    // Hover: a small lift so the cursor clearly lands on someone.
    this.hoverLift.update(dt);
    this.body.position.y += this.hoverLift.value * 0.05;

    // Fade in / out on arrival and departure.
    this.fade.update(dt);
    const f = Math.min(1, Math.max(0, this.fade.value));
    this.root.scale.setScalar(0.6 + 0.4 * f);
    this.root.visible = f > 0.02;
  }

  /**
   * Show the agent's picture above its head; an empty `src` removes it. The
   * generated figure stays: the picture is a badge, not a new face.
   */
  setAvatar(src: string) {
    if (src === this.avatarSrc) return;
    this.avatarSrc = src;
    this.dropAvatar();
    if (!src) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.onload = () => {
      if (this.avatarSrc !== src || this.mode === 'gone') return;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h || w > 2048 || h > 2048) return;
      const { ctx, texture } = makeCanvas(128, 128);
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(64, 62, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.save();
      ctx.beginPath();
      ctx.arc(64, 62, 50, 0, Math.PI * 2);
      ctx.clip();
      const side = Math.min(w, h);
      ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 14, 12, 100, 100);
      ctx.restore();
      const sprite = new Sprite(new SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
      sprite.scale.setScalar(0.42);
      sprite.position.y = 2;
      sprite.renderOrder = 9;
      this.avatar = sprite;
      this.root.add(sprite);
    };
    img.src = src;
  }

  private dropAvatar() {
    if (!this.avatar) return;
    this.avatar.material.map?.dispose();
    this.avatar.material.dispose();
    this.avatar.removeFromParent();
    this.avatar = null;
  }

  isSeated() {
    return this.mode === 'seated' && this.sitAmount > 0.6;
  }

  dispose() {
    this.avatarSrc = '';
    this.dropAvatar();
    this.statusMat.dispose();
    (this.selectRing.material as Material).dispose();
    this.root.removeFromParent();
  }
}

export function findAgentId(o: Object3D | null): string | undefined {
  while (o) {
    if (o.userData.agentId) return o.userData.agentId as string;
    o = o.parent;
  }
  return undefined;
}

/** The shortest signed turn from angle `a` to angle `b`. */
function angleTo(a: number, b: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
