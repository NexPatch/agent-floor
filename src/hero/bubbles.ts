import type { Anchor } from '../world/World';
import { dwell } from './pace';

/**
 * The hero's speech (NexPatch plan 043, D293): when one agent hands work to another, a short
 * bubble over the speaker with whom it is for. Plain HTML over the canvas, in the brand
 * kit's type and glass (hero.css); text is set as text, never as markup.
 */
interface Bubble {
  root: HTMLDivElement;
  until: number;
  /** When it was said: the newest bubble gets its place first. */
  since: number;
}

export class Bubbles {
  private layer = document.createElement('div');
  private live = new Map<string, Bubble>();

  constructor(parent: HTMLElement) {
    this.layer.className = 'bubbles';
    this.layer.setAttribute('aria-hidden', 'true');
    parent.append(this.layer);
  }

  say(id: string, name: string, text: string, toName?: string) {
    // Someone still showing their last words: those fade out where they are, the new ones fade in.
    const old = this.live.get(id)?.root;
    if (old) {
      old.classList.add('out');
      window.setTimeout(() => old.remove(), 600);
    }
    const root = document.createElement('div');
    root.className = 'bubble';
    this.layer.append(root);
    const b: Bubble = { root, until: 0, since: 0 };
    this.live.set(id, b);
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = toName ? `${name} → ${toName}` : name;
    const said = document.createElement('span');
    said.className = 'said';
    said.textContent = text.length > 110 ? `${text.slice(0, 107)}…` : text;
    b.root.replaceChildren(who, said);
    b.since = performance.now();
    // Gone just before the next hand-over has the stage.
    b.until = b.since + dwell(text) - 300;
  }

  clear() {
    for (const b of this.live.values()) b.root.remove();
    this.live.clear();
  }

  frame(anchors: Anchor[]) {
    const now = performance.now();
    const at = new Map(anchors.map((a) => [a.id, a]));
    // Several people talking at once: the newest bubble sits over its speaker, older ones move up
    // until they cover no other, and hide when there is no room left (small frames).
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const [id, b] of [...this.live].sort((p, q) => q[1].since - p[1].since)) {
      const a = at.get(id);
      if (!a || now > b.until + 600) {
        b.root.remove();
        this.live.delete(id);
        continue;
      }
      if (now > b.until) b.root.classList.add('out');
      b.root.style.visibility = a.visible ? '' : 'hidden';
      const w = b.root.offsetWidth;
      const h = b.root.offsetHeight;
      // Never past the frame's sides or top.
      const { clientWidth: W } = this.layer;
      const x = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, a.x));
      let y = Math.max(h + 6, a.y - 6);
      for (let i = 0; i < 4; i++) {
        const hit = placed.find((r) => x - w / 2 < r.x1 && x + w / 2 > r.x0 && y - h < r.y1 && y > r.y0);
        if (!hit) break;
        y = hit.y0 - 6;
      }
      if (y - h < 0) {
        b.root.style.visibility = 'hidden';
        continue;
      }
      placed.push({ x0: x - w / 2, x1: x + w / 2, y0: y - h, y1: y });
      b.root.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}
