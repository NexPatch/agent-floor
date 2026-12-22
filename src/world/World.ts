import {
  ACESFilmicToneMapping,
  Frustum,
  Matrix4,
  CanvasTexture,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  MOUSE,
  PCFShadowMap,
  PointLight,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  Object3D,
  InstancedMesh,
  MeshBasicMaterial,
  Color,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import type { Agent, Effect, WorldState } from '../../shared/protocol';
import { RELEASE } from './gesture';
import { Character, findAgentId, PICK_LAYER, RING_GEOMETRY } from './Character';
import { Crowd } from './crowd';
import { Courier } from './Courier';
import { computeLayout, SeatBook, type BuildingLayout, type RoomLayout } from './layout';
import { Building } from './Building';
import { setNightGlow } from './props';
import { applyThemeToMaterials } from './materials';
import { prefersReducedMotion } from './motion';
import { avatarUrl } from '../core/server';
import { REC } from './quality';
import { PALETTES, refreshPalette, STATUS_COLORS, teamAccent, type ThemeName } from './palette';
import { BRAND } from '../brand';
import { TeamRoom } from './TeamRoom';
import { screenSpot, setDeskLamps, Workstation } from './Workstation';
import { blobShadows, screenGlow } from './blobs';

interface Seated {
  character: Character;
  /** Null in the hero: its desks are part of the office built ahead of time. */
  desk: Workstation | null;
  team: string;
  leaving: boolean;
}

export interface Anchor {
  id: string;
  x: number;
  y: number;
  depth: number;
  visible: boolean;
}

/**
 * How the world is drawn. The app takes the defaults; the hero (NexPatch plan 043) asks for
 * a light scene: D298 (no shadow map, no post-processing, the office built ahead of time),
 * D297 (frame and resolution caps), D301 (a transparent canvas).
 */
export interface WorldOptions {
  /** No sky, fog or ground, a transparent canvas, no shadow map or composer, no camera input. */
  hero?: boolean;
  /** Frames per second at most (0: as many as the display gives). */
  maxFps?: number;
  /** Upper bound for the device pixel ratio (default 1.75). */
  pixelRatioCap?: number;
  /** Lay the building out once from this roster and never again (the office's roster). */
  pinned?: WorldState | null;
  /** The shell and furniture built ahead of time (office/*.glb); nothing is generated. */
  office?: Object3D | null;
  /** False while baking the office: no characters. */
  characters?: boolean;
  /**
   * Desks: 'agents' (the app: one per agent, made when it arrives), 'seats' (the bake: one at
   * every seat of the roster) or 'none' (the hero: built ahead of time, screens drawn as one
   * instanced mesh).
   */
  desks?: 'agents' | 'seats' | 'none';
}

export interface WorldCallbacks {
  onPick(agentId: string | null, teamId: string | null): void;
  onHover(agentId: string | null): void;
  onMessage(from: string, to: string, text: string): void;
}

function findTeamId(o: Object3D | null): string | undefined {
  while (o) {
    if (o.userData.teamId) return o.userData.teamId as string;
    o = o.parent;
  }
  return undefined;
}

export class World {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(34, 1, 0.1, 400);
  private controls: OrbitControls;
  /** Post-processing only while bloom runs (dark theme) or for recordings (plan 043, D299). */
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  /** Ambient occlusion: soft shade where things meet, in the app (not the hero), day and night. */
  private ao: GTAOPass | null = null;
  /**
   * Off for good once the device proves too slow for it (adaptResolution), and from the start
   * on a software renderer (SwiftShader, llvmpipe: no GPU, as in CI's design check).
   */
  private aoAllowed = true;
  /** Seconds of slow frames while the occlusion is on. */
  private aoSlow = 0;
  private bloomStrength = 0.2;
  private hemi = new HemisphereLight();
  private sun = new DirectionalLight();
  private ground: Mesh;
  private groundMat: MeshStandardMaterial;
  private courier = new Courier();
  private rooms = new Map<string, TeamRoom>();
  private agents = new Map<string, Seated>();
  private plan: BuildingLayout | null = null;
  private building = new Building();

  /** The building's outer footprint in world units (the office bake frames its shadows by it). */
  bounds() {
    const p = this.plan;
    return p ? { x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1 } : null;
  }

  /** The building's outline, the thing the camera frames. */
  private footprint() {
    const p = this.plan;
    if (!p) return { cx: 0, cz: 0, w: 30, d: 20 };
    return { cx: (p.x0 + p.x1) / 2, cz: (p.z0 + p.z1) / 2, w: p.x1 - p.x0, d: p.z1 - p.z0 };
  }

  private get layout(): Map<string, RoomLayout> {
    return this.plan?.rooms ?? new Map();
  }
  private book = new SeatBook();
  private state: WorldState | null = null;
  private theme: ThemeName = 'light';
  private reduced = prefersReducedMotion();
  private raycaster = new Raycaster();
  private pointer = new Vector2();
  private pointerDirty = false;
  private downAt = new Vector2();
  private hovered: string | null = null;
  private selected: string | null = null;
  private last = performance.now();
  private elapsed = 0;
  private instantNext = true;
  private flight: { target: Vector3; position: Vector3; follow: string | null } | null = null;
  /** Camera flight velocities. Kept across re-targets so a new flight continues the motion. */
  private flightVel = { target: new Vector3(), position: new Vector3() };
  private following: string | null = null;
  private userDriving = false;
  private hasFramed = false;
  private portrait = false;
  /** Keep re-framing as teams arrive until the user takes the camera. */
  private autoFrame = true;
  private framedKey = '';

  private readonly hero: boolean;
  private readonly pixelCap: number;
  private readonly frameGap: number;
  private blobs: InstancedMesh | null = null;
  private screens: InstancedMesh | null = null;
  /** The hero's people as instances (D298). */
  private crowd: Crowd | null = null;
  private bakedDesks = false;

  constructor(private container: HTMLElement, private cb: WorldCallbacks, private opts: WorldOptions = {}) {
    this.hero = Boolean(opts.hero);
    this.pixelCap = opts.pixelRatioCap ?? 1.75;
    this.pixelRatio = this.lockResolution ? Math.min(devicePixelRatio, 4) : Math.min(devicePixelRatio, this.pixelCap);
    this.frameGap = opts.maxFps ? 1000 / opts.maxFps : 0;
    // The browser's own anti-aliasing for direct rendering; the composer's target has its own MSAA.
    this.renderer = new WebGLRenderer({ antialias: true, alpha: this.hero, powerPreference: this.hero ? 'default' : 'high-performance' });
    this.renderer.setPixelRatio(this.pixelRatio);
    if (this.hero) this.renderer.setClearColor(0x000000, 0);
    // The hero's shadows are baked into its office (D298); people get soft blobs.
    this.renderer.shadowMap.enabled = !this.hero;
    // PCFSoftShadowMap is gone from three.js r18x (it fell back with a warning).
    this.renderer.shadowMap.type = PCFShadowMap;
    // The building barely moves; refresh shadows a few times a second, not every frame.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = SRGBColorSpace;
    // Count draws across every post-processing pass, not just the last one.
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) this.aoAllowed = false;

    // Lights: soft sky fill plus one sun for shadows.
    this.scene.add(this.hemi);
    this.sun.position.set(14, 24, 10);
    this.sun.castShadow = !this.hero;
    this.sun.shadow.mapSize.setScalar(REC ? 8192 : 4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun, this.sun.target);
    // The hero's night is its lamps' own glow: six point lights in every shader cost compile
    // time and fill rate a hero cannot spend (D297).
    for (let i = 0; i < (this.hero ? 0 : 6); i++) {
      const l = new PointLight('#ffe8d2', 0, 14, 1.6);
      l.position.set(0, -50, 0);
      this.nightLights.push(l);
      this.scene.add(l);
    }

    // Endless studio floor that fades into the sky.
    this.groundMat = new MeshStandardMaterial({ roughness: 0.95, map: floorTexture() });
    this.ground = new Mesh(new PlaneGeometry(600, 600), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.3;
    this.ground.receiveShadow = true;
    this.scene.add(this.courier.root, this.building.root);
    // The hero stands on the host page's own background (D301): no ground to end at an edge.
    if (!this.hero) this.scene.add(this.ground);
    if (opts.office) this.scene.add(opts.office);
    if (this.hero) {
      this.blobs = blobShadows(64);
      this.crowd = new Crowd(RING_GEOMETRY);
      this.scene.add(this.blobs, this.crowd.batch, this.crowd.rings);
    }
    if (opts.desks === 'none') {
      this.screens = screenGlow(64);
      this.scene.add(this.screens);
    }

    this.camera.position.set(18, 20, 24);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 110;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = 1.32;
    // Map-like: drag to pan, right-drag to orbit, scroll to zoom.
    this.controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
    this.controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };
    // The hero's camera is the story's (src/hero/director.ts); the page around it scrolls.
    if (this.hero) this.controls.enabled = false;
    this.controls.addEventListener('start', () => {
      // The user grabbed the camera: hand control over immediately.
      this.userDriving = true;
      this.flight = null;
      this.flightVel.target.set(0, 0, 0);
      this.flightVel.position.set(0, 0, 0);
      this.following = null;
      this.autoFrame = false;
    });
    this.controls.addEventListener('end', () => (this.userDriving = false));

    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => (this.reduced = e.matches));
    // Draw only while someone can see it (plan 043, D299): not when scrolled away or hidden.
    new IntersectionObserver((entries) => {
      this.inView = entries.some((e) => e.isIntersecting);
      this.wake();
    }).observe(container);
    document.addEventListener('visibilitychange', () => this.wake());
    this.setTheme('light');
    this.wake();
  }

  /** The composer, made the first time bloom or a recording needs it. */
  private post() {
    if (this.composer) return this.composer;
    const size = new Vector2();
    this.renderer.getDrawingBufferSize(size);
    // At 4K-and-up the supersampling already smooths edges; 8x MSAA there costs too much memory.
    const megapixels = (size.x * size.y) / 1e6;
    const samples = REC && megapixels < 9 ? Math.min(8, this.renderer.capabilities.maxSamples) : 4;
    const rt = new WebGLRenderTarget(size.x || 1, size.y || 1, { type: HalfFloatType, samples });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (!this.hero) {
      this.ao = new GTAOPass(this.scene, this.camera, this.size.w, this.size.h);
      this.ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.5, thickness: 1, scale: 1, samples: 12 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.ao.blendIntensity = 0.85;
      this.composer.addPass(this.ao);
    }
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), this.bloomStrength, 0.55, 1.02);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.setSize(this.size.w, this.size.h);
    this.bloom.setSize(this.size.w, this.size.h);
    return this.composer;
  }

  /** Compile every shader the scene needs before it is shown (plan 043, D299). */
  async prepare() {
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      /* compiling on first use still works */
    }
  }

  private inView = true;
  private running = false;
  private shouldRun() {
    return this.inView && document.visibilityState !== 'hidden';
  }
  private wake() {
    if (this.running || !this.shouldRun()) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- theme

  setTheme(theme: ThemeName) {
    this.theme = theme;
    refreshPalette(theme);
    const p = PALETTES[theme];
    this.scene.background = this.hero ? null : skyTexture(p.skyHorizon, p.sky);
    this.scene.fog = this.hero ? null : new Fog(p.sky, 80, 260);
    if (this.blobs) (this.blobs.material as MeshBasicMaterial).opacity = theme === 'dark' ? 0.5 : 0.28;
    this.groundMat.color.set(p.floor);
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.sun.color.set(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    // The hero's night has no point lights or bloom (D297): more sky and moon instead, so the
    // building reads as a warm evening, not a black block (plan 043).
    if (this.hero && theme === 'dark') {
      this.hemi.intensity = p.hemiIntensity * 2.1;
      this.hemi.groundColor.set(p.wallTrim);
      this.sun.intensity = p.sunIntensity * 2.4;
    }
    this.bloomStrength = p.bloom;
    if (this.bloom) this.bloom.strength = p.bloom;
    // Bloom only matters at night: in daylight the scene renders straight to the canvas.
    applyThemeToMaterials(theme);
    setDeskLamps(p.lampIntensity);
    setNightGlow(theme === 'dark');
    this.building.setTheme(theme);
    for (const r of this.rooms.values()) r.setTheme(theme);
    this.refreshRooms();
    this.shadowDirty = true;
    this.placeNightLights();
  }

  // ---------------------------------------------------------------- sync

  /** Reconcile the scene with world state. Cheap enough to call on every event. */
  private screenBudget = 0;
  private frustum = new Frustum();
  private projView = new Matrix4();
  /** ?rec (scripted recordings): fixed resolution, no adaptive drops. */
  private lockResolution = new URLSearchParams(location.search).has('rec');
  private pixelRatio = 1;
  private slowFrames = 0;
  private fastFrames = 0;
  private frameNo = 0;
  private shadowDirty = true;
  /** A fixed pool of night lights that follows the camera: constant shader cost, no recompiles. */
  private nightLights: PointLight[] = [];

  private isNear(o: Object3D) {
    const p = o.getWorldPosition(this.tmpV);
    return p.distanceToSquared(this.camera.position) < 26 * 26 && this.frustum.containsPoint(p);
  }
  private tmpV = new Vector3();

  /**
   * Fraction of the viewport (in NDC, 1 = edge) that framing may use. Recordings
   * for Reels shrink it so content stays clear of the platform's overlays.
   */
  safeArea = { x: 1, y: 1 };

  /** A slow sway of the camera around what it looks at (the hero, plan 043): radians either side. */
  sway = { amplitude: 0, period: 48 };
  /** Frame the people at their desks instead of the whole building (the hero's camera). */
  closeUp = false;
  /** How long a camera flight takes to settle, about, in seconds. */
  flightResponse = FLIGHT_RESPONSE;
  /** The sway fades in after a flight instead of starting at speed. */
  private swayIn = 0;

  readonly perf = { frameMs: 0, fps: 0, syncMs: 0, worstSyncMs: 0, calls: 0, triangles: 0, agents: 0 };

  sync(state: WorldState) {
    const t0 = performance.now();
    this.syncInner(state);
    const ms = performance.now() - t0;
    this.perf.syncMs = ms;
    this.perf.worstSyncMs = Math.max(this.perf.worstSyncMs * 0.995, ms);
  }

  private syncInner(state: WorldState) {
    this.state = state;
    const instant = this.instantNext;
    this.instantNext = false;
    // A pinned roster (the hero's office) lays the building out once.
    const pinned = this.opts.pinned;
    if (!pinned || !this.plan) this.plan = computeLayout(pinned || state, this.book);
    this.building.update(this.plan, { shell: !this.opts.office });

    // Rooms
    for (const [id, room] of this.layout) {
      let r = this.rooms.get(id);
      if (!r) {
        r = new TeamRoom(room.team, this.theme);
        this.rooms.set(id, r);
        this.scene.add(r.root);
      }
      r.layout(room);
    }

    // The bake: a desk at every seat, nobody at them.
    if (this.opts.desks === 'seats' && !this.bakedDesks) {
      this.bakedDesks = true;
      for (const agent of Object.values((pinned || state).agents)) {
        const room = this.layout.get(agent.team);
        const seat = room?.seats.get(agent.id);
        if (!room || !seat) continue;
        const desk = new Workstation(agent);
        this.rooms.get(agent.team)!.floor.add(desk.root);
        desk.setSeat(seat, true);
      }
    }

    // Agents (none while the office is baked)
    for (const agent of this.opts.characters === false ? [] : Object.values(state.agents)) {
      const room = this.layout.get(agent.team);
      const seat = room?.seats.get(agent.id);
      if (!room || !seat) continue;
      let s = this.agents.get(agent.id);
      if (s && s.team !== agent.team) {
        this.dropAgent(agent.id);
        s = undefined;
      }
      if (!s) {
        const character = new Character(agent);
        const desk = (this.opts.desks ?? 'agents') === 'agents' ? new Workstation(agent) : null;
        const roomObj = this.rooms.get(agent.team)!;
        roomObj.floor.add(character.root);
        if (desk) {
          roomObj.floor.add(desk.root);
          desk.setSeat(seat, true);
        }
        if (instant || this.reduced) character.setSeat(seat, true);
        else character.arrive(room.entry, seat);
        character.routeKey = routeKey(room, seat);
        this.crowd?.add(agent.id, character);
        s = { character, desk, team: agent.team, leaving: false };
        this.agents.set(agent.id, s);
      } else {
        s.desk?.setSeat(seat);
        const key = routeKey(room, seat);
        if (key !== s.character.routeKey) {
          // A new layout while walking: plan the rest of the way around the new walls (plan 027, D186).
          s.character.replan(room.entry, seat, room.d);
          s.character.routeKey = key;
        }
        s.character.setSeat(seat);
      }
      s.character.setStatus(agent.status);
      s.character.setAvatar(agent.avatar ? avatarUrl(agent.id, agent.avatar) : '');
      if (agent.status === 'offline' && !s.leaving) this.depart(agent.id);
    }

    // Departures: anyone no longer in state walks out.
    for (const id of this.agents.keys()) if (!state.agents[id]) this.depart(id);
    // Someone already on the way out whose office changed shape re-plans the way to the door.
    for (const s of this.agents.values()) {
      if (!s.leaving) continue;
      const room = this.layout.get(s.team);
      const seat = s.character.currentSeat;
      if (!room || !seat) continue;
      const key = routeKey(room, seat);
      if (key !== s.character.routeKey) {
        s.character.replan(room.entry, seat, room.d);
        s.character.routeKey = key;
      }
    }

    this.refreshRooms();
    this.shadowDirty = true;

    this.fitShadows();
    if (!this.hasFramed && Object.keys(state.agents).length) {
      this.hasFramed = true;
      this.frameAll(true);
    } else if (this.autoFrame && !this.selected) {
      if (this.frameKey(this.footprint()) !== this.framedKey) this.frameAll();
    }
  }

  /** Redraw door signs and whiteboards (cheap: each room skips when nothing changed). */
  /** The organization on screen, written on every office's door plate (plan 028, D195). */
  private worldName = '';
  setWorldName(name: string) {
    if (name === this.worldName) return;
    this.worldName = name;
    this.refreshRooms();
  }

  private refreshRooms() {
    if (!this.state) return;
    const byTeam = new Map<string, Agent[]>();
    for (const a of Object.values(this.state.agents)) {
      if (!byTeam.has(a.team)) byTeam.set(a.team, []);
      byTeam.get(a.team)!.push(a);
    }
    for (const r of this.rooms.values()) {
      const team = this.state.teams[r.id];
      if (team) r.refresh(team, byTeam.get(r.id) || [], this.theme === 'dark', this.worldName);
    }
  }

  private depart(id: string) {
    const s = this.agents.get(id);
    if (!s || s.leaving) return;
    s.leaving = true;
    const room = this.layout.get(s.team);
    // Walk back out the way they came: through the office door, down the corridor, out the front.
    const exit: [number, number][] = room ? [...room.entry].reverse() : [[0, 6]];
    if (this.reduced) return this.dropAgent(id);
    const wasWalking = s.character.leave(exit, () => this.dropAgent(id));
    const seat = s.character.currentSeat;
    if (wasWalking && room && seat) {
      s.character.replan(room.entry, seat, room.d);
      s.character.routeKey = routeKey(room, seat);
    }
  }

  private dropAgent(id: string) {
    const s = this.agents.get(id);
    if (!s) return;
    this.crowd?.remove(id);
    s.character.dispose();
    s.desk?.dispose();
    this.agents.delete(id);
    if (this.selected === id) this.cb.onPick(null, null);
    // Remove empty rooms once everyone has walked out.
    const team = s.team;
    if (![...this.agents.values()].some((a) => a.team === team) && !this.layout.has(team)) {
      this.rooms.get(team)?.dispose();
      this.rooms.delete(team);
    }
  }

  /** Everyone at their seat at once, nobody on the way (the hero's posters). */
  settle() {
    for (const [id, s] of [...this.agents]) {
      if (s.leaving) {
        this.dropAgent(id);
        continue;
      }
      const seat = this.layout.get(s.team)?.seats.get(id);
      if (seat) s.character.setSeat(seat, true);
    }
    this.courier.clear();
  }

  /** Draw one still picture of the hero as it stands: poses settled, people and shadows placed. */
  still() {
    for (const [, s] of this.agents) for (let i = 0; i < 90; i++) s.character.update(1 / 60, this.elapsed + i / 60, this.reduced);
    if (this.blobs) this.placeBlobs();
    if (this.screens) this.placeScreens();
    this.scene.updateMatrixWorld();
    this.crowd?.update();
    this.renderer.render(this.scene, this.camera);
  }

  reset() {
    for (const id of [...this.agents.keys()]) this.dropAgent(id);
    for (const r of this.rooms.values()) r.dispose();
    this.rooms.clear();
    this.courier.clear();
    this.book = new SeatBook();
    this.instantNext = true;
    this.hasFramed = false;
    this.autoFrame = true;
  }

  handleEffect(effect: Effect) {
    if (effect.kind === 'reset') return this.reset();
    if (effect.kind !== 'message') return;
    const from = this.agents.get(effect.from);
    const to = this.agents.get(effect.to);
    if (!from || !to) return;
    // The sender turns and throws (world/gesture.ts); the plane leaves its hand at the release.
    // The receiver watches it come, catches it, nods and looks back at the sender.
    from.character.throwTo(to.character.headWorld());
    this.cb.onMessage(effect.from, effect.to, effect.text);
    const team = this.state?.teams[from.team];
    const color = team ? teamAccent(team.hue).getStyle() : BRAND.accent;
    this.courier.send(
      () => from.character.handWorld(),
      () => to.character.headWorld().add(new Vector3(0, 0.35, 0)),
      color,
      this.reduced,
      () => {
        to.character.lookAtWorld(from.character.headWorld(), 1.8);
        this.courier.ripple(to.character.root.getWorldPosition(new Vector3()), color);
      },
      { delay: RELEASE, onLaunch: (plane, seconds) => to.character.expect(() => plane.position, seconds) },
    );
  }

  // ---------------------------------------------------------------- selection & camera

  setSelected(id: string | null) {
    if (this.selected) this.agents.get(this.selected)?.character.setSelected(false);
    this.selected = id;
    if (id) {
      this.agents.get(id)?.character.setSelected(true);
      this.focusAgent(id);
    }
  }

  focusAgent(id: string) {
    const s = this.agents.get(id);
    if (!s) return;
    // Someone chose what to look at: stop re-framing on their behalf.
    this.autoFrame = false;
    const p = s.character.root.getWorldPosition(new Vector3());
    const target = p.clone().add(new Vector3(0, 0.9, 0));
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    // Keep the viewing angle the user chose, just come closer.
    if (dir.y < 0.35) dir.y = 0.35;
    dir.normalize();
    this.flyTo(target, target.clone().add(dir.multiplyScalar(9)), id);
  }

  /** Look at a team's office. */
  focusTeam(id: string) {
    const r = this.rooms.get(id);
    if (!r) return;
    this.autoFrame = false;
    const { w, d } = r.size;
    const c = r.center;
    const target = new Vector3(c.x, 0.6, c.z);
    const dir = new Vector3(0.55, 0.85, 1).normalize();
    const dist = this.fitDistance([{ x: c.x, z: c.z, w, d }], target, dir, 0.92);
    const position = target.clone().add(dir.multiplyScalar(dist));
    this.flyTo(target, position, null);
  }

  /**
   * Fit a set of floor rectangles (floor to head height) into the viewport.
   * Binary-searches the distance along `dir`, then nudges the target in screen
   * space so the content is centred, and repeats. Mutates `target`.
   */
  private fitDistance(rects: { x: number; z: number; w: number; d: number }[], target: Vector3, dir: Vector3, margin: number) {
    const probe = this.camera.clone();
    const corners: Vector3[] = [];
    for (const r of rects)
      for (const x of [r.x - r.w / 2, r.x + r.w / 2])
        for (const z of [r.z - r.d / 2, r.z + r.d / 2]) for (const y of [0, 2.2]) corners.push(new Vector3(x, y, z));
    const v = new Vector3();
    const extent = (dist: number) => {
      probe.position.copy(target).addScaledVector(dir, dist);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of corners) {
        v.copy(p).project(probe);
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
      }
      return { minX, maxX, minY, maxY };
    };
    // Vertical budget is smaller: the top bar and team dock take space.
    const fits = (dist: number) => {
      const e = extent(dist);
      const sx = margin * this.safeArea.x;
      const sy = this.safeArea.y;
      return e.minX >= -sx && e.maxX <= sx && e.minY >= Math.max(-margin + 0.16, -sy) && e.maxY <= Math.min(margin - 0.14, sy);
    };
    let dist = 30;
    for (let pass = 0; pass < 3; pass++) {
      let lo = 3;
      let hi = 200;
      for (let i = 0; i < 22; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) hi = mid;
        else lo = mid;
      }
      dist = hi;
      const e = extent(dist);
      const cx = (e.minX + e.maxX) / 2;
      const cy = (e.minY + e.maxY) / 2 - 0.01;
      const halfH = dist * Math.tan(((probe.fov / 2) * Math.PI) / 180);
      const halfW = halfH * probe.aspect;
      const right = new Vector3().setFromMatrixColumn(probe.matrixWorld, 0);
      const up = new Vector3().setFromMatrixColumn(probe.matrixWorld, 1);
      target.addScaledVector(right, cx * halfW).addScaledVector(up, cy * halfH);
      target.y = Math.max(0, target.y);
    }
    return dist;
  }

  /** Where these people's desks are on the floor (their seats, so also while they walk). */
  private seatRects(ids: Iterable<string>) {
    const rects: { x: number; z: number; w: number; d: number }[] = [];
    for (const id of ids) {
      const s = this.agents.get(id);
      const seat = s && !s.leaving ? this.layout.get(s.team)?.seats.get(id) : null;
      const room = s && this.rooms.get(s.team);
      if (!seat || !room) continue;
      room.floor.updateWorldMatrix(true, false);
      const p = room.floor.localToWorld(new Vector3(seat.x, 0, seat.z));
      rects.push({ x: p.x, z: p.z, w: 1.8, d: 1.8 });
    }
    return rects;
  }

  /** A view of some desks, from high enough to look over the office's glass wall. */
  private deskView(rects: { x: number; z: number; w: number; d: number }[]) {
    const x0 = Math.min(...rects.map((r) => r.x)), x1 = Math.max(...rects.map((r) => r.x));
    const z0 = Math.min(...rects.map((r) => r.z)), z1 = Math.max(...rects.map((r) => r.z));
    const target = new Vector3((x0 + x1) / 2, 0.8, (z0 + z1) / 2);
    const dir = new Vector3(this.portrait ? 0.25 : 0.45, 1.05, 1).normalize();
    const dist = this.fitDistance(rects, target, dir, 0.97);
    return { target, position: target.clone().add(dir.multiplyScalar(Math.max(dist, 6))) };
  }

  /** Lean from the current framing toward two people handing work over (`amount` 0–1). */
  leanTo(ids: string[], amount: number) {
    const rects = this.seatRects(ids);
    if (!rects.length) return;
    this.autoFrame = false;
    const home = this.wholeView();
    const near = this.deskView(rects);
    this.flyTo(home.target.lerp(near.target, amount), home.position.lerp(near.position, amount), null);
  }

  /** Where the camera stands to see everything (frameAll), without moving it. */
  private wholeView() {
    if (this.closeUp) {
      const rects = this.seatRects(this.agents.keys());
      if (rects.length) return this.deskView(rects);
    }
    const b = this.footprint();
    const target = new Vector3(b.cx, 0.4, b.cz);
    // Portrait: look more head-on so the stacked rooms run up the screen.
    const dir = (this.portrait ? new Vector3(0.15, 1.5, 1) : new Vector3(0.55, 0.95, 1)).normalize();
    const dist = this.fitDistance([{ x: b.cx, z: b.cz, w: b.w, d: b.d }], target, dir, 0.97);
    return { target, position: target.clone().add(dir.multiplyScalar(Math.max(dist, 12))) };
  }

  /** What the framing depends on: the building, and in a close-up who is there. */
  private frameKey(b: { w: number; d: number }) {
    const people = this.closeUp ? [...this.agents].filter(([, s]) => !s.leaving).map(([id]) => id).sort().join() : '';
    return `${b.w.toFixed(1)}x${b.d.toFixed(1)}${people}`;
  }

  frameAll(instant = false) {
    const b = this.footprint();
    this.framedKey = this.frameKey(b);
    this.autoFrame = true;
    const { target, position } = this.wholeView();
    if (instant) {
      this.controls.target.copy(target);
      this.camera.position.copy(position);
      this.flight = null;
    } else this.flyTo(target, position, null);
  }

  private flyTo(target: Vector3, position: Vector3, follow: string | null) {
    if (this.reduced) {
      this.controls.target.copy(target);
      this.camera.position.copy(position);
      this.following = follow;
      return;
    }
    this.flight = { target, position, follow };
  }

  /**
   * The outdoors fades into the sky just beyond the building, wherever the camera is, so the
   * overview shows the office and not a field of lawn; the building itself stays clear.
   */
  private fitFog() {
    const fog = this.scene.fog as Fog | null;
    if (!fog) return;
    const b = this.footprint();
    const reach = Math.hypot(b.w, b.d) / 2;
    const d = this.camera.position.distanceTo(this.controls.target);
    fog.near = d + reach * 0.25;
    fog.far = d + reach * 1.15 + 8;
  }

  private updateCamera(dt: number) {
    if (this.flight) {
      const { target, position } = this.flight;
      const t = this.controls.target;
      const c = this.camera.position;
      // Critically damped springs: start from the current velocity (zero when at
      // rest), accelerate smoothly, settle without overshoot. Interruptible.
      springStep(t, this.flightVel.target, target, this.flightResponse, dt);
      springStep(c, this.flightVel.position, position, this.flightResponse, dt);
      this.swayIn = 0;
      if (t.distanceTo(target) < 0.01 && c.distanceTo(position) < 0.02 && this.flightVel.position.length() < 0.05) {
        this.following = this.flight.follow;
        this.flight = null;
        this.flightVel.target.set(0, 0, 0);
        this.flightVel.position.set(0, 0, 0);
      }
    } else if (this.sway.amplitude && !this.following && !this.reduced) {
      // d/dt of A·sin(ωt): rotate the view about the target's vertical by this frame's share.
      const w = (2 * Math.PI) / this.sway.period;
      this.swayIn = Math.min(1, this.swayIn + dt / 3);
      const da = this.swayIn * this.sway.amplitude * w * Math.cos(w * this.elapsed) * dt;
      const off = this.camera.position.clone().sub(this.controls.target);
      off.applyAxisAngle(UP, da);
      this.camera.position.copy(this.controls.target).add(off);
    } else if (this.following && !this.userDriving) {
      // Keep a selected agent centred as it moves (walking in, standing up).
      const s = this.agents.get(this.following);
      if (s) {
        const p = s.character.root.getWorldPosition(new Vector3()).add(new Vector3(0, 0.9, 0));
        const delta = p.sub(this.controls.target).multiplyScalar(1 - Math.exp(-5 * dt));
        this.controls.target.add(delta);
        this.camera.position.add(delta);
      }
    }
    this.controls.update();
  }

  private fitShadows() {
    const b = this.footprint();
    const half = Math.max(b.w, b.d) / 2 + 9;
    const cam = this.sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 1;
    cam.far = 120;
    cam.updateProjectionMatrix();
    this.sun.target.position.set(b.cx, 0, b.cz);
    // Low and from the side: longer shadows that sit things on the floor.
    this.sun.position.set(b.cx + 22, 19, b.cz + 11);
  }

  // ---------------------------------------------------------------- pointer

  private bindPointer() {
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.pointerDirty = true;
    });
    el.addEventListener('pointerleave', () => this.setHover(null));
    el.addEventListener('pointerdown', (e) => this.downAt.set(e.clientX, e.clientY));
    el.addEventListener('pointerup', (e) => {
      // A click, not the end of a drag.
      if (this.downAt.distanceTo(new Vector2(e.clientX, e.clientY)) > 6) return;
      const hit = this.pick(e);
      this.cb.onPick(hit.agent, hit.team);
    });
    el.addEventListener('dblclick', (e) => {
      const hit = this.pick(e);
      if (!hit.agent && !hit.team) this.frameAll();
    });
  }

  private pick(e: { clientX: number; clientY: number }) {
    const el = this.renderer.domElement;
    const r = el.getBoundingClientRect();
    const p = new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    return this.raycast(p);
  }

  private raycast(p: Vector2): { agent: string | null; team: string | null } {
    this.raycaster.setFromCamera(p, this.camera);
    // Only hit boxes live on the pick layer: one box per agent, one slab per office.
    this.raycaster.layers.set(PICK_LAYER);
    const roots = [...this.rooms.values()].map((r) => r.root);
    const hits = this.raycaster.intersectObjects(roots, true);
    for (const h of hits) {
      const agent = findAgentId(h.object);
      if (agent) return { agent, team: this.agents.get(agent)?.team ?? null };
      const team = findTeamId(h.object);
      if (team) return { agent: null, team };
    }
    return { agent: null, team: null };
  }

  private setHover(id: string | null) {
    if (id === this.hovered) return;
    if (this.hovered) this.agents.get(this.hovered)?.character.setHovered(false);
    this.hovered = id;
    if (id) this.agents.get(id)?.character.setHovered(true);
    this.renderer.domElement.style.cursor = id ? 'pointer' : '';
    this.cb.onHover(id);
  }

  // ---------------------------------------------------------------- frame

  /** Screen positions above each head, for the HTML name tags. */
  anchors(): Anchor[] {
    const out: Anchor[] = [];
    const { w, h } = this.size;
    const v = new Vector3();
    for (const [id, s] of this.agents) {
      s.character.headWorld(v);
      v.y += 0.62;
      const depth = v.distanceTo(this.camera.position);
      v.project(this.camera);
      out.push({
        id,
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        depth,
        visible: v.z < 1 && s.character.root.visible && !s.leaving,
      });
    }
    return out;
  }

  agentIds() {
    return [...this.agents.keys()];
  }

  onFrame?: () => void;

  private lastDraw = 0;
  private loop = () => {
    if (!this.shouldRun()) {
      this.running = false;
      return;
    }
    requestAnimationFrame(this.loop);
    const now = performance.now();
    // A frame-rate cap (the hero); a millisecond of slack for display jitter.
    if (this.frameGap && now - this.lastDraw < this.frameGap - 1) return;
    this.lastDraw = now;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.elapsed += dt;
    const dark = this.theme === 'dark';

    if (this.pointerDirty) {
      this.pointerDirty = false;
      this.setHover(this.raycast(this.pointer).agent);
    }

    this.screenBudget = 10;
    this.frustum.setFromProjectionMatrix(this.projView.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    for (const [id, s] of this.agents) {
      s.character.update(dt, this.elapsed, this.reduced);
      const agent = this.state?.agents[id];
      if (agent) {
        // Monitors are canvas textures: only redraw the ones you can actually read.
        const near = this.screenBudget > 0 && this.isNear(s.character.root);
        if (near) this.screenBudget--;
        s.desk?.update(dt, this.elapsed, agent, dark, s.character.isSeated(), s.character.root.rotation.y, near);
      }
    }
    this.building.tick(dt, this.camera);
    this.courier.update(dt);
    this.updateCamera(dt);
    this.fitFog();
    this.frameNo++;
    // Recordings refresh shadows every frame so moving shadows never step.
    if (this.shadowDirty || this.lockResolution || this.frameNo % 4 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
    }
    if (!this.lockResolution) this.adaptResolution(dt);
    if (this.frameNo % 30 === 0) this.placeNightLights();
    const r0 = performance.now();
    this.renderer.info.reset();
    if (this.blobs) this.placeBlobs();
    if (this.screens) this.placeScreens();
    if (this.crowd) {
      this.scene.updateMatrixWorld();
      this.crowd.update();
    }
    if ((!this.hero && (dark || this.aoAllowed)) || this.lockResolution) {
      const post = this.post();
      this.bloom!.enabled = dark;
      if (this.ao) this.ao.enabled = this.aoAllowed;
      post.render();
    }
    else this.renderer.render(this.scene, this.camera);
    this.onFrame?.();
    const p = this.perf;
    p.frameMs = p.frameMs * 0.9 + (performance.now() - r0) * 0.1;
    p.fps = p.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
    p.calls = this.renderer.info.render.calls;
    p.triangles = this.renderer.info.render.triangles;
    p.agents = this.agents.size;
  };

  /** One soft shadow under every visible person (the hero has no shadow map, D298). */
  private blobMatrix = new Matrix4();
  private placeBlobs() {
    const blobs = this.blobs!;
    let n = 0;
    for (const s of this.agents.values()) {
      if (n >= blobs.instanceMatrix.count) break;
      const root = s.character.root;
      if (!root.visible) continue;
      root.getWorldPosition(this.tmpV);
      this.blobMatrix.makeTranslation(this.tmpV.x, 0.012, this.tmpV.z);
      blobs.setMatrixAt(n++, this.blobMatrix);
    }
    blobs.count = n;
    blobs.instanceMatrix.needsUpdate = true;
  }

  /** The hero's live screens (desks built ahead of time): one quad per working agent's monitor. */
  private screenColor = new Color();
  private placeScreens() {
    const screens = this.screens!;
    const local = new Matrix4();
    let n = 0;
    for (const [id, s] of this.agents) {
      const agent = this.state?.agents[id];
      const room = this.rooms.get(s.team);
      const seat = room && this.layout.get(s.team)?.seats.get(id);
      if (!agent || !room || !seat || n >= screens.instanceMatrix.count) continue;
      const spot = screenSpot(id);
      // Seat frame (as Workstation.setSeat), then the monitor's place on the desk.
      local.makeRotationY(seat.yaw).setPosition(seat.x, 0, seat.z);
      this.blobMatrix.makeTranslation(spot.x, spot.y, spot.z).premultiply(local).premultiply(room.floor.matrixWorld);
      screens.setMatrixAt(n, this.blobMatrix);
      const on = s.character.isSeated() && agent.status !== 'offline';
      this.screenColor.set(on ? STATUS_COLORS[agent.status] : '#000000').lerp(this.tmpColor.set('#ffffff'), on ? 0.25 : 0);
      screens.setColorAt(n++, this.screenColor);
    }
    screens.count = n;
    screens.instanceMatrix.needsUpdate = true;
    if (screens.instanceColor) screens.instanceColor.needsUpdate = true;
  }
  private tmpColor = new Color();

  private placeNightLights() {
    const night = this.theme === 'dark';
    const spots = night
      ? [...[...this.rooms.values()].map((r) => r.center.clone().setY(2.9)), ...this.building.lightSpots()]
      : [];
    const t = this.controls.target;
    spots.sort((a, b) => a.distanceToSquared(t) - b.distanceToSquared(t));
    this.nightLights.forEach((l, i) => {
      const spot = spots[i];
      l.intensity = spot ? 10 : 0;
      if (spot) l.position.copy(spot);
    });
  }

  /**
   * Dynamic resolution: render fewer pixels when frames run long, more when there is headroom.
   * Each step resizes the render targets, so steps are rare (plan 043, D299): down after 90
   * slow frames, up after 600 fast ones, never twice within four seconds.
   */
  private lastStep = 0;
  private adaptResolution(dt: number) {
    // Slow and fast are measured against the frame-rate cap: a capped 30 fps is not a slow device
    // (it used to cost the hero its resolution, step by step, on every machine).
    const gap = this.frameGap / 1000;
    const slow = Math.max(1 / 40, gap * 1.5);
    const fast = Math.max(1 / 55, gap * 1.15);
    if (dt > slow) this.slowFrames++;
    if (this.aoAllowed && dt > slow) this.aoSlow += Math.min(dt, 0.5);
    else if (dt < fast) this.fastFrames++;
    const cap = Math.min(devicePixelRatio, this.pixelCap);
    let next = this.pixelRatio;
    const now = performance.now();
    if (now - this.lastStep < 4000) return;
    // Too slow: the ambient occlusion goes first (and stays off) after 1.5 s of slow frames
    // (time, not frames: a very slow device must not wait minutes), then the resolution steps.
    if (this.aoSlow > 1.5 && this.aoAllowed) {
      this.aoAllowed = false;
      this.slowFrames = 0;
      this.fastFrames = 0;
      this.lastStep = now;
      return;
    }
    if (this.slowFrames > 90) next = Math.max(this.hero ? Math.min(1, cap) : 0.75, this.pixelRatio - 0.25);
    else if (this.fastFrames > 600 && this.pixelRatio < cap) next = Math.min(cap, this.pixelRatio + 0.25);
    if (this.slowFrames > 90 || this.fastFrames > 600) {
      this.slowFrames = 0;
      this.fastFrames = 0;
      this.lastStep = now;
    }
    if (next !== this.pixelRatio) {
      this.pixelRatio = next;
      this.renderer.setPixelRatio(next);
      this.resize();
    }
  }

  /** The container's size, measured on resize only: reading it every frame forces a layout. */
  private size = { w: 1, h: 1 };
  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.size = { w, h };
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const portrait = w / h < 0.8;
    if (portrait !== this.portrait) {
      this.portrait = portrait;
      if (this.state && this.autoFrame) this.frameAll();
    }
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.ao?.setSize(w, h);
    this.bloom?.setSize(w, h);
  }
}

const UP = new Vector3(0, 1, 0);

/** Seconds a camera flight takes to (almost) arrive. */
const FLIGHT_RESPONSE = 1.1;

/** One critically damped spring step per axis (Apple's response/damping model, damping = 1). */
function springStep(x: Vector3, v: Vector3, goal: Vector3, response: number, dt: number) {
  const k = Math.pow((2 * Math.PI) / response, 2);
  const c = (4 * Math.PI) / response;
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = Math.min(dt, 0.1) / steps;
  for (let i = 0; i < steps; i++) {
    v.x += (-k * (x.x - goal.x) - c * v.x) * h;
    v.y += (-k * (x.y - goal.y) - c * v.y) * h;
    v.z += (-k * (x.z - goal.z) - c * v.z) * h;
    x.x += v.x * h;
    x.y += v.y * h;
    x.z += v.z * h;
  }
}

function skyTexture(horizon: string, top: string) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top);
  g.addColorStop(0.75, horizon);
  g.addColorStop(1, horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Very low-contrast concrete tiles so the floor has scale without visual noise. */
function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = 236 + Math.floor(Math.random() * 16);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(150, 150);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** What a walk depends on: the office's size and door, and the seat's position. */
function routeKey(room: RoomLayout, seat: { x: number; z: number }) {
  return `${room.w.toFixed(2)}|${room.doorX.toFixed(2)}|${room.entry.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(';')}|${seat.x.toFixed(2)},${seat.z.toFixed(2)}`;
}
