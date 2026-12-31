/**
 * Which open pop-up the hero's row is turned to (#888): CardPopup says, CoverCarousel's `useRowTurn`
 * turns. Also where the pop-up sits below the row, and whether there's room for that at all.
 */
import { REDUCED_MOTION } from '../hooks/useMediaQuery';
import { dropShare } from '../utils/rowSizes';
import { WIDE_PX } from './widePx';

let turned: string | null = null;
const listeners = new Set<() => void>();

export const turnedTo = () => turned;

export function turnTo(anchor: string | null): void {
  if (anchor === turned) return;
  turned = anchor;
  listeners.forEach((listener) => listener());
}

export function onTurn(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The room between the grown cover and the pop-up's top. */
const BELOW_PX = 10;
/** A shorter pop-up than this opens as it would with no row. */
const LEAST_PX = 480;
/** A dialog's margin under it (CardPopup's `sm:p-6`). */
const FOOT_PX = 24;

/** Where a pop-up sits with the row turned above it. */
export interface RowSpot {
  wide: boolean;
  /** The pop-up's top, from the window's. */
  top: number;
  maxHeight: number;
}

/**
 * The place for `anchor`'s pop-up below the row. Null when it opens as usual:
 * - less motion is asked for;
 * - the row has no cover for it;
 * - the grown cover would be off the screen;
 * - there is too little room below.
 */
export function rowSpot(anchor: string): RowSpot | null {
  if (window.matchMedia(REDUCED_MOTION).matches) return null;
  const item = document.querySelector<HTMLElement>(`.hero-reel [data-anchor="${CSS.escape(anchor)}"]`);
  if (!item) return null;
  // The layout box, which a turn's transform doesn't move.
  const width = item.offsetWidth;
  const rowTop = (item.offsetParent ?? item).getBoundingClientRect().top + item.offsetTop;
  const wide = window.innerWidth >= WIDE_PX;
  const drop = width * dropShare(wide);
  const stuck = [...document.querySelectorAll('[data-sticky-header]')]
    .map((el) => el.getBoundingClientRect())
    .find((r) => r.height > 0 && r.top <= 0);
  if (rowTop + drop - width * 0.36 < Math.max(0, stuck?.bottom ?? 0)) return null;
  const top = Math.round(rowTop + width + drop + BELOW_PX);
  const maxHeight = window.innerHeight - top - (wide ? FOOT_PX : 0);
  return width > 0 && maxHeight >= LEAST_PX ? { wide, top, maxHeight } : null;
}
