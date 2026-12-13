/**
 * NexPatch's look for Agent Floor (NexPatch plan 027, D189): one place for the name, the mark,
 * the colours and the fonts, after the NexPatch design guide (nexpatch.ai/design.md).
 * The logo orange (#EA4D20) stays in the mark; the interface uses the UI orange.
 */
import markSvg from './brand/nx-mark.svg?raw';
import markWhiteSvg from './brand/nx-mark-white.svg?raw';

export const BRAND = {
  name: 'NexPatch',
  product: 'Agent Floor',
  /** UI orange for filled elements and the 3D accents (design guide: #ff571a). */
  accent: '#ff571a',
  /** Logo orange, only inside the mark. */
  logo: '#EA4D20',
  ink: '#131313',
  fontDisplay: '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif',
  fontUi: '"Inter Variable", system-ui, -apple-system, sans-serif',
  fontMono: '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace',
  markSvg,
  markWhiteSvg,
} as const;

/** The mark's paths and fills, to draw it on a canvas without loading an image. */
export function markPaths(svg: string = markSvg): { d: string; fill: string }[] {
  return [...svg.matchAll(/<path[^>]*\sd="([^"]+)"[^>]*fill="([^"]+)"/g)].map((m) => ({ d: m[1], fill: m[2] }));
}
