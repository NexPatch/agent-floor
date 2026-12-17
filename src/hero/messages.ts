/**
 * Messages between the hero and the page that embeds it (NexPatch plan 043, D295).
 *
 * From the page (only from the window that embeds us; who may embed is the server's
 * `frame-ancestors`, D296):
 *   { type: 'nexpatch-floor', action: 'play' | 'pause' }
 *   { type: 'nexpatch-floor', action: 'theme', value: 'light' | 'dark' }
 * To the page:
 *   { type: 'nexpatch-floor', event: 'ready', story, title }
 *   { type: 'nexpatch-floor', event: 'beat', kind: 'message', from, to, text }
 *   { type: 'nexpatch-floor', event: 'loop' }
 * Beats carry only what the published story holds (names and the first line of a brief).
 */
export type Action = { action: 'play' } | { action: 'pause' } | { action: 'theme'; value: 'light' | 'dark' };

const TYPE = 'nexpatch-floor';

function parentOrigin() {
  try {
    return document.referrer ? new URL(document.referrer).origin : '*';
  } catch {
    return '*';
  }
}

export function embedded() {
  return window.parent !== window;
}

export function post(event: string, data: Record<string, unknown> = {}) {
  if (!embedded()) return;
  window.parent.postMessage({ type: TYPE, event, ...data }, parentOrigin());
}

export function listen(handle: (a: Action) => void) {
  const origin = parentOrigin();
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || (origin !== '*' && e.origin !== origin)) return;
    const d = e.data as Record<string, unknown> | null;
    if (!d || d.type !== TYPE) return;
    if (d.action === 'play' || d.action === 'pause') handle({ action: d.action });
    else if (d.action === 'theme' && (d.value === 'light' || d.value === 'dark')) handle({ action: 'theme', value: d.value });
  });
}
