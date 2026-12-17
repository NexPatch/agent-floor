import { Color } from 'three';
import { BRAND } from '../brand';

/**
 * Brand placeholders for the office built ahead of time (NexPatch plan 043, D298).
 *
 * The office is baked once, in the fork's build, but must wear each installation's brand
 * (D296). While baking, BRAND's accent, secondary and tertiary are set to these colours, so
 * everything drawn in them (lamps, the reception desk, the offices' edges) carries one of
 * them into the model, in material keys and in vertex colours. At load the hero replaces
 * them with the installation's own (office.ts). Nobody picks these colours on purpose.
 */
export const SENTINELS = { accent: '#ff00ff', secondary: '#00ffff', tertiary: '#ffff00' } as const;

let baking = false;

/** Bake mode: placeholders stay placeholders. */
export function setBaking(on: boolean) {
  baking = on;
  if (on) Object.assign(BRAND, SENTINELS);
}

/** The colour to show for `hex`: a placeholder becomes the installation's brand colour. */
export function brandColour(hex: string): string {
  if (baking) return hex;
  const h = '#' + new Color(hex).getHexString();
  if (h === SENTINELS.accent) return BRAND.accent;
  if (h === SENTINELS.secondary) return BRAND.secondary;
  if (h === SENTINELS.tertiary) return BRAND.tertiary;
  return hex;
}
