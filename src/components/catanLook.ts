// How Catan's pad looks (LivePad and its parts): a seat's colours and the hexes it is drawn with.
// The colours are index.css's, set on a wrapper so the classes under it read var(--pc*).

import type { CSSProperties } from 'react';
import { COLORS } from '../utils/livePad';
import { must } from '../../shared/must.ts';

/** The seat's colour, as the variables `--pc`, `--pc-ink`, `--pc-edge` and `--pc-mark`. */
export function seatStyle(color: number): CSSProperties {
  const name = `var(--color-catan-${must(COLORS[color]).toLowerCase()}`;
  return {
    '--pc': `${name})`,
    '--pc-ink': `${name}-ink)`,
    '--pc-edge': `${name}-edge)`,
    '--pc-mark': `${name}-mark)`,
  } as CSSProperties;
}

/** The same hex as a cut-out, for a box with words on it. */
export const HEX_CUT = '[clip-path:polygon(50%_0,93.3%_25%,93.3%_75%,50%_100%,6.7%_75%,6.7%_25%)]';

/** A pointed-top hex in a 100 by 100 box, stretched to the tile it fills. */
export const HEX = '50,0 93.3,25 93.3,75 50,100 6.7,75 6.7,25';
