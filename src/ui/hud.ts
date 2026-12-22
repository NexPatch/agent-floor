import { BRAND, brandTitle, markHtml } from '../brand';
import { t } from '../i18n';
import type { Agent, WorldState, WorldSummary } from '../../shared/protocol';
import type { ConnectionMode } from '../core/store';
import type { Anchor } from '../world/World';
import { sourceLabel, STATUS_COLORS, statusLabel, teamAccent } from '../world/palette';
import { lookColours, lookFor } from '../../packages/agent-figure/src/index.ts';
import { icon } from './icons';
import { REPO_URL } from '../config';
import { avatarUrl } from '../core/server';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function ago(ts: number) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 5) return 'now';
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.round(m / 60)}h`;
}

interface Tag {
  root: HTMLDivElement;
  /** Last values written to the DOM, so unchanged frames cost nothing. */
  last: { t: string; o: string; z: string; near: boolean; sel: boolean };
  /** Its size on screen at scale 1, measured now and then (declutter). */
  size: { w: number; h: number; at: number };
  name: HTMLElement;
  role: HTMLElement;
  dot: HTMLElement;
  activity: HTMLElement;
  avatar: HTMLImageElement;
  key: string;
}

interface Bubble {
  root: HTMLDivElement;
  until: number;
}

export interface HudActions {
  select(id: string | null): void;
  focusTeam(id: string): void;
  frameAll(): void;
  toggleTheme(): void;
  startDemo(): void;
  switchWorld(id: string): void;
}

export class Hud {
  private root = el('div', 'hud');
  private tagsLayer = el('div', 'tags');
  private bubblesLayer = el('div', 'bubbles');
  private tags = new Map<string, Tag>();
  private bubbles = new Map<string, Bubble>();
  private modePill = el('div', 'mode');
  private demoNote = el('div', 'demo-note glass');
  private replayNote = el('div', 'replay-note glass');
  private teamsDock = el('nav', 'teams glass');
  private worldsMenu = el('nav', 'worlds glass');
  private worldLabel = el('span', 'world-name');
  private worldsKey = '';
  private card = el('aside', 'card glass');
  private sheet = el('div', 'sheet-wrap');
  private empty = el('div', 'empty glass');
  private themeBtn: HTMLButtonElement;
  private teamsKey = '';
  private cardKey = '';
  private state: WorldState | null = null;
  private selected: string | null = null;
  private hovered: string | null = null;
  private mode: ConnectionMode = 'connecting';

  constructor(container: HTMLElement, private actions: HudActions) {
    this.root.append(this.tagsLayer, this.bubblesLayer);

    // Top bar
    const top = el('header', 'topbar');
    const brand = el('div', 'brand glass');
    brand.innerHTML = `<span class="mark" aria-hidden="true">${markHtml()}</span><span class="brand-name">${esc(BRAND.name)}</span>${BRAND.name === BRAND.product ? '' : `<span class="brand-product">${esc(BRAND.product)}</span>`}`;
    brand.append(this.worldLabel, this.modePill);
    this.worldsMenu.setAttribute('aria-label', t('orgs.label'));
    const tools = el('div', 'tools glass');
    const btn = (name: Parameters<typeof icon>[0], label: string, fn: () => void) => {
      const b = el('button', 'icon-btn', icon(name)) as HTMLButtonElement;
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.title = label;
      b.addEventListener('click', fn);
      tools.append(b);
      return b;
    };
    btn('cornersOut', t('tools.frame'), () => actions.frameAll());
    this.themeBtn = btn('moon', t('tools.theme'), () => actions.toggleTheme());
    // Our own words instead of upstream's setup sheet and GitHub link (plan 028, D194).
    btn('info', t('tools.about'), () => this.openSheet());
    top.append(brand, this.worldsMenu, tools);

    // Under the top bar: the demo's note, or the replay's (a recorded run, sped up).
    this.demoNote.innerHTML = `<span class="note-text">${esc(t('demo.note'))}</span>`;
    const about = el('button', 'link-btn', esc(t('demo.about'))) as HTMLButtonElement;
    about.type = 'button';
    about.addEventListener('click', () => this.openSheet());
    this.demoNote.append(about);
    this.replayNote.innerHTML = `<span class="eyebrow">${esc(t('mode.replay'))}</span><span>${esc(t('replay.note'))}</span>`;

    const hint = el('div', 'hint', ['hint.pan', 'hint.orbit', 'hint.zoom', 'hint.click'].map((k) => `<span>${esc(t(k as Parameters<typeof t>[0]))}</span>`).join(''));

    this.empty.innerHTML = `<p class="eyebrow">${esc(BRAND.name)}</p><h2>${esc(t('empty.title'))}</h2><p>${esc(t('empty.text'))}</p>`;
    const emptyActions = el('div', 'row');
    const e1 = el('button', 'btn primary', `${icon('info')}<span>${esc(t('tools.about'))}</span>`) as HTMLButtonElement;
    e1.type = 'button';
    e1.addEventListener('click', () => this.openSheet());
    const e2 = el('button', 'btn', `${icon('play')}<span>${esc(t('empty.demo'))}</span>`) as HTMLButtonElement;
    e2.type = 'button';
    e2.addEventListener('click', () => actions.startDemo());
    emptyActions.append(e1, e2);
    this.empty.append(emptyActions);

    this.card.setAttribute('aria-live', 'polite');
    this.buildSheet();
    this.root.append(top, this.demoNote, this.replayNote, this.teamsDock, this.card, this.empty, hint, this.sheet);
    container.append(this.root);

    this.bindKeys();
  }

  // ---------------------------------------------------------------- state

  setTheme(dark: boolean) {
    this.themeBtn.innerHTML = icon(dark ? 'sun' : 'moon');
  }

  setMode(mode: ConnectionMode) {
    this.mode = mode;
    const label = t(`mode.${mode}` as Parameters<typeof t>[0]);
    this.modePill.className = `mode ${mode}`;
    this.modePill.innerHTML = `<span class="pulse" aria-hidden="true"></span>${label}`;
    this.root.classList.toggle('is-demo', mode === 'demo');
    this.updateEmpty();
  }

  setState(state: WorldState, selected: string | null) {
    this.state = state;
    this.selected = selected;
    this.renderTeams();
    this.renderCard();
    this.updateEmpty();
  }

  /** The organization menu: one chip per world, hidden while there is only one. */
  setWorlds(worlds: WorldSummary[], current: { id: string; name: string } | null) {
    const list = [...worlds];
    if (current && !list.some((w) => w.id === current.id)) list.push({ id: current.id, name: current.name, agents: 0, attention: false });
    const key = `${current?.id}|${current?.name}|${list.map((w) => `${w.id}:${w.name}:${w.agents}:${w.attention ? 1 : 0}`).join('|')}`;
    if (key === this.worldsKey) return;
    this.worldsKey = key;
    const named = current && current.id !== 'default' ? current.name : '';
    // A replay world (bridge: "<org>-replay", plan 024) says so under the top bar.
    this.root.classList.toggle('is-replay', Boolean(current && /-replay$/.test(current.id)));
    this.worldLabel.textContent = named;
    this.worldLabel.classList.toggle('show', Boolean(named));
    this.worldsMenu.innerHTML = '';
    this.worldsMenu.classList.toggle('show', list.length > 1);
    if (list.length < 2) return;
    for (const w of list) {
      const active = w.id === current?.id;
      const b = el('button', `world-chip${active ? ' active' : ''}`) as HTMLButtonElement;
      b.type = 'button';
      b.setAttribute('aria-pressed', String(active));
      b.innerHTML = `<span class="world-label">${esc(w.name)}</span><span class="count">${w.agents}</span>${w.attention ? `<span class="flag" title="${esc(t('attention'))}"></span>` : ''}`;
      b.addEventListener('click', () => this.actions.switchWorld(w.id));
      this.worldsMenu.append(b);
    }
  }

  setHovered(id: string | null) {
    this.hovered = id;
  }

  private updateEmpty() {
    const count = this.state ? Object.keys(this.state.agents).length : 0;
    this.empty.classList.toggle('show', this.mode === 'live' && count === 0);
  }

  // ---------------------------------------------------------------- teams dock

  private renderTeams() {
    const s = this.state!;
    const teams = Object.values(s.teams).sort((a, b) => a.order - b.order);
    const counts = new Map<string, number>();
    const attention = new Map<string, boolean>();
    for (const a of Object.values(s.agents)) {
      counts.set(a.team, (counts.get(a.team) || 0) + 1);
      if (a.status === 'waiting' || a.status === 'error') attention.set(a.team, true);
    }
    const key = teams.map((t) => `${t.id}:${t.name}:${counts.get(t.id)}:${attention.get(t.id) ? 1 : 0}`).join('|');
    if (key === this.teamsKey) return;
    this.teamsKey = key;
    this.teamsDock.innerHTML = '';
    this.teamsDock.classList.toggle('show', teams.length > 0);
    const tr = t;
    for (const t of teams) {
      const b = el('button', 'team-chip') as HTMLButtonElement;
      b.type = 'button';
      b.innerHTML = `<span class="swatch" style="background:${teamAccent(t.hue).getStyle()}"></span><span class="team-name">${esc(t.name)}</span><span class="count">${counts.get(t.id) || 0}</span>${attention.get(t.id) ? `<span class="flag" title="${esc(tr('attention'))}"></span>` : ''}`;
      b.addEventListener('click', () => this.actions.focusTeam(t.id));
      this.teamsDock.append(b);
    }
  }

  // ---------------------------------------------------------------- agent card

  private renderCard() {
    const s = this.state!;
    const a = this.selected ? s.agents[this.selected] : undefined;
    if (!a) {
      this.card.classList.remove('show');
      this.cardKey = '';
      return;
    }
    const key = `${a.id}|${a.status}|${a.activity}|${a.avatar}|${a.history.length}|${a.history.at(-1)?.ts}|${Math.floor(Date.now() / 10000)}`;
    if (key === this.cardKey) return;
    this.cardKey = key;
    const team = s.teams[a.team];
    const parent = a.parent ? s.agents[a.parent] : undefined;
    const crew = Object.values(s.agents).filter((x) => x.parent === a.id);
    const hist = [...a.history].reverse().slice(0, 7);
    const color = STATUS_COLORS[a.status];
    const look = lookColours(lookFor(a), BRAND.accent);
    const picture = a.avatar ? `<img src="${esc(avatarUrl(a.id, a.avatar))}" alt="" referrerpolicy="no-referrer" />` : '<i></i>';

    this.card.innerHTML = `
      <div class="card-head">
        <span class="avatar${a.avatar ? ' has-img' : ''}" style="--shirt:${look.outfit};--skin:${look.skin};--hair:${look.hair}" aria-hidden="true">${picture}</span>
        <div class="who">
          <h2>${esc(a.name)}</h2>
          <p>${esc(t('card.in', { role: a.role, team: team?.name || a.team }))}</p>
        </div>
        <button type="button" class="icon-btn close" aria-label="${esc(t('card.close'))}">${icon('x')}</button>
      </div>
      <div class="status-row">
        <span class="status-chip" style="--c:${color}"><span class="dot"></span>${esc(statusLabel(a.status))}</span>
        <span class="source">${esc(sourceLabel(a.source))}</span>
      </div>
      <div class="now">
        <p class="now-text">${esc(a.activity || t('card.nothing'))}</p>
        ${a.tool ? `<p class="now-tool">${esc(a.tool)}</p>` : ''}
      </div>
      ${
        parent || crew.length
          ? `<div class="links">${parent ? `<button type="button" class="person" data-id="${esc(parent.id)}">${esc(t('card.reportsTo', { name: parent.name }))}</button>` : ''}${crew
              .map((c) => `<button type="button" class="person" data-id="${esc(c.id)}"><span class="mini-dot" style="background:${STATUS_COLORS[c.status]}"></span>${esc(c.name)}</button>`)
              .join('')}</div>`
          : ''
      }
      <ol class="history">
        ${hist
          .map(
            (h) =>
              `<li><span class="h-kind k-${h.kind}"></span><span class="h-text">${esc(h.kind === 'message' ? t('card.said', { text: h.text }) : h.text)}</span><time>${ago(h.ts)}</time></li>`,
          )
          .join('')}
      </ol>`;
    this.card.querySelector('.close')!.addEventListener('click', () => this.actions.select(null));
    this.card.querySelectorAll<HTMLButtonElement>('.person').forEach((b) => b.addEventListener('click', () => this.actions.select(b.dataset.id!)));
    this.card.classList.add('show');
  }

  // ---------------------------------------------------------------- tags & bubbles (every frame)

  private frameNo = 0;

  /**
   * Name tags never cover each other: the nearest agent keeps its place, a tag that would
   * overlap one already placed moves up above it, at most twice; in a thicker crowd the farther
   * tag hides (hover or the team bar still names everyone). Returns each tag's lift in pixels,
   * Infinity for hidden.
   */
  private declutter(anchors: Anchor[]) {
    this.frameNo++;
    const lifted = new Map<string, number>();
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const shown = anchors.filter((a) => a.visible && this.tags.has(a.id) && (a.depth < 70 || a.id === this.selected)).sort((a, b) => a.depth - b.depth);
    for (const an of shown) {
      const tag = this.tags.get(an.id)!;
      // Measuring forces a layout: only every half second or so, per tag.
      if (this.frameNo - tag.size.at > 30 || tag.size.at < 0) {
        tag.size.w = tag.root.offsetWidth;
        tag.size.h = tag.root.offsetHeight;
        tag.size.at = this.frameNo;
      }
      const k = Math.max(0.62, Math.min(1, 16 / an.depth));
      const w = tag.size.w * k, h = tag.size.h * k;
      let lift = 0;
      let free = false;
      for (let tries = 0; tries < 3; tries++) {
        const box = { x0: an.x - w / 2, x1: an.x + w / 2, y0: an.y - lift - h, y1: an.y - lift };
        const hit = placed.find((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0);
        if (!hit) {
          placed.push(box);
          free = true;
          break;
        }
        lift = an.y - hit.y0 + 2;
      }
      if (!free && an.id !== this.selected && an.id !== this.hovered) lifted.set(an.id, Infinity);
      else if (lift) lifted.set(an.id, lift);
    }
    return lifted;
  }

  frame(anchors: Anchor[]) {
    const s = this.state;
    if (!s) return;
    const seen = new Set<string>();
    const lifted = this.declutter(anchors);
    for (const an of anchors) {
      const agent = s.agents[an.id];
      if (!agent) continue;
      seen.add(an.id);
      let tag = this.tags.get(an.id);
      if (!tag) tag = this.makeTag(agent);
      this.updateTag(tag, agent);
      const near = an.depth < 15 || an.id === this.hovered || an.id === this.selected;
      const sel = an.id === this.selected;
      const show = an.visible && (an.depth < 70 || sel) && lifted.get(an.id) !== Infinity;
      const L = tag.last;
      const o = show ? '1' : '0';
      if (o !== L.o) {
        tag.root.style.opacity = o;
        tag.root.style.visibility = show ? '' : 'hidden';
        L.o = o;
      }
      if (show) {
        const scale = Math.max(0.62, Math.min(1, 16 / an.depth));
        const t = `translate3d(${an.x.toFixed(1)}px, ${(an.y - (lifted.get(an.id) ?? 0)).toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
        if (t !== L.t) {
          tag.root.style.transform = t;
          L.t = t;
        }
        const z = String(1000 - Math.round(an.depth * 4));
        if (z !== L.z) {
          tag.root.style.zIndex = z;
          L.z = z;
        }
      }
      if (near !== L.near) {
        tag.root.classList.toggle('near', near);
        L.near = near;
      }
      if (sel !== L.sel) {
        tag.root.classList.toggle('selected', sel);
        L.sel = sel;
      }
      const scale = Math.max(0.62, Math.min(1, 16 / an.depth));

      const bubble = this.bubbles.get(an.id);
      if (bubble) {
        const lift = near ? 66 : 44;
        bubble.root.style.transform = `translate3d(${an.x.toFixed(1)}px, ${(an.y - lift * scale).toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
        bubble.root.style.opacity = show ? '' : '0';
        bubble.root.style.zIndex = String(2000 - Math.round(an.depth * 10));
      }
    }
    for (const [id, tag] of this.tags) {
      if (!seen.has(id)) {
        tag.root.remove();
        this.tags.delete(id);
      }
    }
    const now = performance.now();
    for (const [id, b] of this.bubbles) {
      if (now > b.until || !seen.has(id)) {
        b.root.classList.add('out');
        const r = b.root;
        setTimeout(() => r.remove(), 260);
        this.bubbles.delete(id);
      }
    }
  }

  private makeTag(agent: Agent): Tag {
    const root = el('div', 'tag');
    root.innerHTML = `<div class="tag-line"><img class="tag-avatar" alt="" referrerpolicy="no-referrer" hidden /><span class="dot"></span><b></b><span class="role"></span></div><div class="activity"></div>`;
    root.addEventListener('click', () => this.actions.select(agent.id));
    this.tagsLayer.append(root);
    const tag: Tag = {
      root,
      name: root.querySelector('b')!,
      role: root.querySelector('.role')!,
      dot: root.querySelector('.dot')!,
      activity: root.querySelector('.activity')!,
      avatar: root.querySelector('.tag-avatar')!,
      key: '',
      last: { t: '', o: '', z: '', near: false, sel: false },
      size: { w: 0, h: 0, at: -1 },
    };
    this.tags.set(agent.id, tag);
    return tag;
  }

  private updateTag(tag: Tag, a: Agent) {
    const key = `${a.name}|${a.role}|${a.status}|${a.activity}|${a.avatar}`;
    if (key === tag.key) return;
    tag.key = key;
    const src = a.avatar ? avatarUrl(a.id, a.avatar) : '';
    if (tag.avatar.dataset.src !== src) {
      tag.avatar.dataset.src = src;
      tag.avatar.hidden = !src;
      if (src) tag.avatar.src = src;
      else tag.avatar.removeAttribute('src');
    }
    tag.name.textContent = a.name;
    tag.role.textContent = a.role.toLowerCase() === a.name.toLowerCase() ? '' : a.role;
    tag.dot.style.background = STATUS_COLORS[a.status];
    tag.root.dataset.status = a.status;
    tag.activity.textContent = a.activity || statusLabel(a.status);
  }

  say(id: string, text: string, toName?: string) {
    if (!text) return;
    let b = this.bubbles.get(id);
    if (!b) {
      const root = el('div', 'bubble') as HTMLDivElement;
      this.bubblesLayer.append(root);
      b = { root, until: 0 };
      this.bubbles.set(id, b);
    }
    b.root.innerHTML = `${toName ? `<span class="to">${esc(t('bubble.to', { name: toName }))}</span>` : ''}<span class="said">${esc(text)}</span>`;
    b.root.classList.remove('out');
    // Restart the entrance animation for a fresh line.
    b.root.classList.remove('in');
    void b.root.offsetWidth;
    b.root.classList.add('in');
    b.until = performance.now() + Math.min(6500, 2600 + text.length * 45);
  }

  // ---------------------------------------------------------------- about sheet

  /** "About this floor" (plan 028, D194): what it shows and never shows, keys, credit (D190). */
  private buildSheet() {
    const links = [
      BRAND.docs ? `<a href="${esc(BRAND.docs)}" target="_blank" rel="noopener">${esc(t('about.docs'))}${icon('external')}</a>` : '',
      // The installation's style guide (plan 035, D242; plan 043): where the floor's look comes from.
      BRAND.guide ? `<a href="${esc(BRAND.guide)}" target="_blank" rel="noopener">${esc(t('about.guide'))}${icon('external')}</a>` : '',
    ].filter(Boolean);
    const docs = links.length ? `<p class="sheet-links">${links.join(' · ')}</p>` : '';
    const upstream = `<a href="${esc(REPO_URL)}" target="_blank" rel="noopener noreferrer">Agent Floor</a>`;
    this.sheet.innerHTML = `
      <div class="scrim"></div>
      <section class="sheet glass" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-head">
          <div>
            <p class="eyebrow">${esc(brandTitle())}</p>
            <h2 id="sheet-title">${esc(t('about.title'))}</h2>
          </div>
          <button type="button" class="icon-btn close" aria-label="${esc(t('card.close'))}">${icon('x')}</button>
        </div>
        <p class="sheet-lede">${esc(BRAND.name === BRAND.product ? t('about.ledePlain') : t('about.lede', { name: BRAND.name }))}</p>
        <dl class="facts">
          <dt class="eyebrow">${esc(t('about.shows'))}</dt><dd>${esc(t('about.showsText'))}</dd>
          <dt class="eyebrow">${esc(t('about.never'))}</dt><dd>${esc(t('about.neverText'))}</dd>
          <dt class="eyebrow">${esc(t('about.keys'))}</dt><dd>${esc(t('about.keysText'))}</dd>
        </dl>
        ${docs}
        <p class="credit">${esc(t('about.credit', { link: '\u0000' })).replace('\u0000', upstream)}</p>
      </section>`;
    this.sheet.querySelector('.close')!.addEventListener('click', () => this.closeSheet());
    this.sheet.querySelector('.scrim')!.addEventListener('click', () => this.closeSheet());
  }

  openSheet() {
    this.sheet.classList.add('show');
    this.sheet.querySelector<HTMLButtonElement>('.close')?.focus();
  }

  closeSheet() {
    this.sheet.classList.remove('show');
  }

  // ---------------------------------------------------------------- keys

  private bindKeys() {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (this.sheet.classList.contains('show')) this.closeSheet();
        else this.actions.select(null);
      } else if (e.key === 'f' || e.key === 'F') this.actions.frameAll();
      else if (e.key === 't' || e.key === 'T') this.actions.toggleTheme();
      else if (e.key === ']' || e.key === '[') {
        const ids = Object.values(this.state?.agents || {})
          .sort((a, b) => (this.state!.teams[a.team]?.order ?? 0) - (this.state!.teams[b.team]?.order ?? 0) || a.joinedAt - b.joinedAt)
          .map((a) => a.id);
        if (!ids.length) return;
        const i = this.selected ? ids.indexOf(this.selected) : -1;
        const next = ids[(i + (e.key === ']' ? 1 : -1) + ids.length) % ids.length];
        this.actions.select(next);
      }
    });
  }
}
