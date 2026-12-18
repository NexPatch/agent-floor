export type Status = 'idle' | 'thinking' | 'working' | 'waiting' | 'done' | 'error' | 'offline';
export type EventType = 'join' | 'status' | 'tool' | 'message' | 'task' | 'leave' | 'reset';

/** What clients POST to /events. Only `type` and `agent` are required. */
export interface InboundEvent {
  type: EventType;
  agent: string | { id: string; name?: string; role?: string; source?: string; look?: Look };
  name?: string;
  role?: string;
  source?: string;
  team?: string | { id?: string; name: string };
  parent?: string;
  status?: Status;
  activity?: string;
  tool?: string;
  text?: string;
  task?: string;
  to?: string | string[];
  subagent?: { key?: string; type?: string };
  /** The world (organization) this event belongs to: [a-z0-9-], up to 40. Defaults to `default`. */
  world?: string;
  /** Display name of the world, up to 80 characters. */
  worldName?: string;
  /** Short hash of the image posted to /avatars/<agent id>: [A-Za-z0-9], up to 64. */
  avatar?: string;
  /** How the agent's figure looks (names from @nexpatch/agent-figure); absent: from a hash of its id. */
  look?: Look;
  ts?: number;
}

/** An agent's look in names (NexPatch plan 050, D353). Unknown names fall back to the hash look. */
export interface Look {
  skin?: string;
  hair?: string;
  hair_style?: string;
  glasses?: boolean;
  outfit?: string;
  colour?: string;
  trousers?: string;
  prop?: string;
  pose?: string;
}

export interface FloorEvent {
  type: EventType;
  ts: number;
  world: string;
  worldName?: string;
  agent: string;
  name?: string;
  role?: string;
  source?: string;
  parent?: string;
  team?: string;
  teamName?: string;
  status?: Status;
  activity?: string;
  tool?: string;
  text?: string;
  task?: string;
  avatar?: string;
  look?: Look;
  to?: string[];
}

export interface HistoryEntry {
  ts: number;
  kind: 'join' | 'status' | 'tool' | 'message' | 'task' | 'leave';
  text: string;
  tool?: string;
  status?: Status;
  to?: string[];
}

export interface Agent {
  id: string;
  name: string;
  role: string;
  team: string;
  source: string;
  parent?: string;
  status: Status;
  activity?: string;
  tool?: string;
  joinedAt: number;
  lastSeen: number;
  history: HistoryEntry[];
  boundKey?: string;
  avatar?: string;
  look?: Look;
}

export interface Team {
  id: string;
  name: string;
  hue: number;
  order: number;
  task?: string;
  createdAt: number;
}

export interface WorldState {
  teams: Record<string, Team>;
  agents: Record<string, Agent>;
  seq: number;
  updatedAt: number;
}

export type Effect =
  | { kind: 'reset' }
  | { kind: 'arrive'; agent: string }
  | { kind: 'leave'; agent: string }
  | { kind: 'message'; from: string; to: string; text: string };

/** One world as listed by GET /worlds and the stream's `worlds` frames. */
export interface WorldSummary {
  id: string;
  name: string;
  agents: number;
  /** Someone is waiting or failed. */
  attention: boolean;
}

export const PROTOCOL_VERSION: number;
export const DEFAULT_WORLD: string;
export function worldId(value: unknown): string | null;
export const STATUSES: Status[];
export const EVENT_TYPES: EventType[];
export function createState(): WorldState;
export function slug(value: unknown): string;
export function normalizeEvent(raw: unknown, now?: number): FloorEvent | null;
export function applyEvent(state: WorldState, ev: FloorEvent | null): { state: WorldState; effects: Effect[] };
export function sweep(state: WorldState, now?: number, opts?: { offlineMs?: number; doneHelperMs?: number; staleMs?: number }): string[];

/** The valid shape of a look from an inbound event, or undefined. */
export function lookOf(raw: unknown): Look | undefined;
