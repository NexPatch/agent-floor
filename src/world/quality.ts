/**
 * ?rec turns on recording quality: denser geometry, bigger shadow maps, more
 * anti-aliasing and sharper canvas textures. Used by scripts/record.cjs, where
 * frames are rendered offline and frame time does not matter.
 */
export const REC = typeof location !== 'undefined' && new URLSearchParams(location.search).has('rec');

/** Geometry tessellation multiplier: 2 for recordings, 0.5 for the hero (plan 043, D297). */
export let DETAIL = REC ? 2 : 1;

/** Set before any geometry is made (the hero and its office bake). */
export function setDetail(k: number) {
  DETAIL = k;
}

/** Segments for a curve: `n` at full detail, never fewer than `min`. */
export function seg(n: number, min = 1) {
  return Math.max(min, Math.round(n * DETAIL));
}
