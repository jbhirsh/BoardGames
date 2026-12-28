/** Where each card of Dominion's ten sits, held as a fan under the Kingdom picker. Pure. */

interface Size {
  /** A card's width. */
  card: number;
  /** The most between two cards' middles. */
  gap: number;
  /** The first and last cards' middles, from the hand's, however many there are. */
  reach: number;
  /** As far as a middle may go while a card shows whole. */
  edge: number;
  /** The circle the fan is part of: how far it drops at its ends. */
  radius: number;
}

/** In px, for `KingdomHand`'s card widths. */
const PHONE: Size = { card: 72, gap: 44, reach: 128, edge: 128, radius: 280 };
const WIDE: Size = { card: 88, gap: 62, reach: 266, edge: 410, radius: 343 };

/** The air on each side of a card that shows whole. */
const AIR = 8;
/** Degrees between two cards, and from the first to the last. */
const TURN = 5;
const FAN = 36;

export interface Place {
  /** Px from the hand's middle, and down from its top. */
  x: number;
  y: number;
  /** Degrees. */
  turn: number;
}

/** Each card's place left to right. The one at `open` (-1 for none) stands straight, and those over it move aside. */
export function handPlaces(count: number, open: number, wide: boolean): Place[] {
  const { card, gap, reach, edge, radius } = wide ? WIDE : PHONE;
  const middle = (count - 1) / 2;
  const step = Math.min(gap, reach / Math.max(middle, 0.5));
  const turn = Math.min(TURN, FAN / Math.max(count - 1, 1));
  const clear = card + AIR;
  /** How many cards lie over the open one. */
  const over = count - 1 - open;
  const rest = (i: number) => (i - middle) * step;
  const stand = over > 0 ? Math.min(rest(open), edge - clear - (over - 1) * AIR) : rest(open);
  const last = Math.min(edge, Math.max(rest(count - 1), stand + clear + (over - 1) * step));
  const squeezed = over > 1 ? (last - stand - clear) / (over - 1) : 0;
  return Array.from({ length: count }, (_, i) => {
    const angle = i === open ? 0 : (i - middle) * turn;
    const moved = i <= open ? Math.min(rest(i), stand) : stand + clear + (i - open - 1) * squeezed;
    return { x: open < 0 ? rest(i) : moved, y: radius * (1 - Math.cos((angle * Math.PI) / 180)), turn: angle };
  });
}
