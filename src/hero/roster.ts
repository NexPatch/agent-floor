/**
 * The hero's offices (NexPatch plan 043, D298): built ahead of time in a few generic sizes,
 * so the office does not depend on any one story and an installation's own stories fit.
 *
 * An office is named by its teams' pods: "8-4" is two offices, one with a lead desk and eight
 * seats, one with a lead desk and four (the floor grows a pod four seats at a time). A story
 * takes the smallest office it fits; its teams and people are mapped onto the office's slots
 * in order of arrival (the lead onto the lead desk), so the layout is the baked one. Names,
 * tasks and everything shown stay the story's.
 */
import type { Agent, Effect, Team, WorldState } from '../../shared/protocol';
import type { Roster } from './story';

/** The hero's geometry detail, for its office bake and its people alike (D297). */
export const HERO_DETAIL = 0.5;

/** The offices baked by scripts/bake-office.mjs (keep in step with OFFICES there). */
export const OFFICES = ['4', '8', '4-4', '8-4', '8-8', '4-4-4', '8-4-4'];

const HUES = [212, 152, 28, 340, 262, 188, 96, 8];

export function podsOf(name: string) {
  return name.split('-').map(Number);
}

/** The smallest office the roster fits, or null (then the hero builds the office itself). */
export function officeFor(roster: Roster): string | null {
  const need = roster.teams.map((t) => t.members.length);
  let best: string | null = null;
  let bestSeats = Infinity;
  for (const name of OFFICES) {
    const pods = podsOf(name);
    if (pods.length !== need.length) continue;
    if (!need.every((n, i) => n <= pods[i])) continue;
    const seats = pods.reduce((a, b) => a + b, 0);
    if (seats < bestSeats) {
      best = name;
      bestSeats = seats;
    }
  }
  return best;
}

export const slotTeam = (i: number) => `slot-${i}`;
export const slotLead = (i: number) => `slot-${i}-lead`;
export const slotSeat = (i: number, j: number) => `slot-${i}-${j}`;

/** The office's own roster: every slot taken, so the layout is the full one. */
export function officeState(name: string): WorldState {
  const teams: Record<string, Team> = {};
  const agents: Record<string, Agent> = {};
  let t0 = 1;
  podsOf(name).forEach((pod, i) => {
    const team = slotTeam(i);
    teams[team] = { id: team, name: team, hue: HUES[i % HUES.length], order: i, createdAt: t0 };
    const add = (id: string, role: string, parent?: string) => {
      agents[id] = { id, name: id, role, team, source: 'custom', parent, status: 'idle', joinedAt: t0++, lastSeen: 0, history: [] };
    };
    add(slotLead(i), 'Lead');
    for (let j = 0; j < pod; j++) add(slotSeat(i, j), 'Member', slotLead(i));
  });
  return { teams, agents, seq: 0, updatedAt: 0 };
}

/** Maps a story's teams and people onto an office's slots, and its state and effects with them. */
export class SlotMap {
  private teams = new Map<string, number>();
  private agents = new Map<string, string>();

  constructor(roster: Roster) {
    roster.teams.forEach((t, i) => {
      this.teams.set(t.id, i);
      if (t.lead) this.agents.set(t.lead, slotLead(i));
      t.members.forEach((id, j) => this.agents.set(id, slotSeat(i, j)));
    });
  }

  agent(id: string) {
    return this.agents.get(id) ?? null;
  }

  /** The story's state in the office's ids; anyone without a slot is left out. */
  state(s: WorldState): WorldState {
    const teams: Record<string, Team> = {};
    for (const [id, team] of Object.entries(s.teams)) {
      const i = this.teams.get(id);
      if (i === undefined) continue;
      teams[slotTeam(i)] = { ...team, id: slotTeam(i), hue: HUES[i % HUES.length], order: i };
    }
    const agents: Record<string, Agent> = {};
    for (const a of Object.values(s.agents)) {
      const id = this.agents.get(a.id);
      const i = this.teams.get(a.team);
      if (!id || i === undefined) continue;
      agents[id] = { ...a, id, team: slotTeam(i), parent: a.parent ? (this.agents.get(a.parent) ?? undefined) : undefined, avatar: undefined };
    }
    return { ...s, teams, agents };
  }

  effect(e: Effect): Effect | null {
    if (e.kind === 'reset') return e;
    if (e.kind === 'message') {
      const from = this.agents.get(e.from);
      const to = this.agents.get(e.to);
      return from && to ? { ...e, from, to } : null;
    }
    const agent = this.agents.get(e.agent);
    return agent ? { ...e, agent } : null;
  }
}
