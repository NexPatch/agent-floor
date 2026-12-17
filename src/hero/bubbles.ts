import type { Anchor } from '../world/World';

/**
 * The hero's speech (NexPatch plan 043, D293): when one agent hands work to another, a short
 * bubble over the speaker with whom it is for. Plain HTML over the canvas, in the brand
 * kit's type and glass (hero.css); text is set as text, never as markup.
 */
interface Bubble {
  root: HTMLDivElement;
  until: number;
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
    let b = this.live.get(id);
    if (!b) {
      const root = document.createElement('div');
      root.className = 'bubble';
      this.layer.append(root);
      b = { root, until: 0 };
      this.live.set(id, b);
    }
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = toName ? `${name} → ${toName}` : name;
    const said = document.createElement('span');
    said.className = 'said';
    said.textContent = text.length > 110 ? `${text.slice(0, 107)}…` : text;
    b.root.replaceChildren(who, said);
    b.root.classList.remove('out');
    b.until = performance.now() + Math.min(6500, 2800 + text.length * 40);
  }

  clear() {
    for (const b of this.live.values()) b.root.remove();
    this.live.clear();
  }

  frame(anchors: Anchor[]) {
    const now = performance.now();
    const at = new Map(anchors.map((a) => [a.id, a]));
    // Two people talking at once: the later bubble moves up until it no longer covers the other.
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const [id, b] of this.live) {
      const a = at.get(id);
      if (!a || now > b.until + 400) {
        b.root.remove();
        this.live.delete(id);
        continue;
      }
      if (now > b.until) b.root.classList.add('out');
      b.root.style.visibility = a.visible ? '' : 'hidden';
      const w = b.root.offsetWidth;
      const h = b.root.offsetHeight;
      let y = a.y - 6;
      for (let i = 0; i < 4; i++) {
        const hit = placed.find((r) => a.x - w / 2 < r.x1 && a.x + w / 2 > r.x0 && y - h < r.y1 && y > r.y0);
        if (!hit) break;
        y = hit.y0 - 6;
      }
      placed.push({ x0: a.x - w / 2, x1: a.x + w / 2, y0: y - h, y1: y });
      b.root.style.transform = `translate3d(${a.x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}
