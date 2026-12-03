// How the box art picker frames a cover in its square preview, the rule the
// server cuts by (api/_lib/coverArt.ts's placement(), written again there as
// `api` and `src` can't import each other; boxArtPlacement.test.ts holds the
// two to one answer).
//
// A cover's `zoom` runs 0 to 1: 0 shows the whole cover inside the square (a
// border shows beside the shorter side), 0.5 fills the square (the start),
// 1 is twice that. `x` and `y` (0 to 1) say where the scaled cover sits along
// an axis it overflows; on an axis it doesn't, it is centred and they are
// ignored. A cover within 3% of square zooms out only.

export interface Place {
  zoom: number;
  x: number;
  y: number;
}

/** The zoom at which a cover fills the square: where a pick starts. */
export const FILL_ZOOM = 0.5;
/** What a press of − or + (or an arrow key's +/−) moves zoom by. */
export const ZOOM_STEP = 0.1;
/** What an arrow key moves the cover by, as a fraction of what it can move. */
export const MOVE_STEP = 0.05;

const SQUARE_TOLERANCE = 0.03;

/** A cover that is nearly square: zooming in past fill shows nothing it didn't. */
export const nearSquare = (width: number, height: number): boolean => Math.abs(width / height - 1) <= SQUARE_TOLERANCE;

/** The highest zoom a `width` x `height` cover allows. */
export const maxZoom = (width: number, height: number): number => (nearSquare(width, height) ? FILL_ZOOM : 1);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The cover's size and top left corner in a `square` x `square` frame, in the frame's units. */
// jscpd:ignore-start: written twice on purpose (api/_lib/coverArt.ts); `api` and `src` can't import each other, and a test holds the copies together.
export function placement(
  width: number,
  height: number,
  place: Place,
  square: number,
): { width: number; height: number; left: number; top: number } {
  const fill = Math.max(square / width, square / height);
  const fit = Math.min(square / width, square / height);
  const zoom = Math.min(place.zoom, maxZoom(width, height));
  const scale = zoom <= FILL_ZOOM ? fit + (fill - fit) * zoom * 2 : fill * (1 + (zoom - FILL_ZOOM) * 2);
  const w = width * scale;
  const h = height * scale;
  const along = (size: number, at: number) => (size > square ? -(size - square) * at : (square - size) / 2);
  return { width: w, height: h, left: along(w, place.x), top: along(h, place.y) };
}
// jscpd:ignore-end

/** `place` zoomed by `by` (clamped to what the cover allows), keeping what is at the frame's centre where it is. */
export function zoomed(width: number, height: number, place: Place, by: number): Place {
  // Rounded, so ten steps from the start land on the end, not a hair short of it.
  const next = Math.round(clamp(place.zoom + by, 0, maxZoom(width, height)) * 1000) / 1000;
  if (next === place.zoom) return place;
  const before = placement(width, height, place, 1);
  const after = placement(width, height, { ...place, zoom: next }, 1);
  // The point of the cover under the frame's centre, in fractions of the cover, kept under it.
  const keep = (axis: 'left' | 'top', size: 'width' | 'height', at: number) => {
    const over = after[size] - 1;
    if (over <= 0) return at;
    const centre = (0.5 - before[axis]) / before[size];
    return clamp((after[size] * centre - 0.5) / over, 0, 1);
  };
  return { zoom: next, x: keep('left', 'width', place.x), y: keep('top', 'height', place.y) };
}

/**
 * `place` moved by `dx` and `dy` (in fractions of the frame, the cover moving
 * with the pointer), on the axes it overflows. Moving the cover right shows
 * more of its left, so x falls.
 */
export function moved(width: number, height: number, place: Place, dx: number, dy: number): Place {
  const now = placement(width, height, place, 1);
  const shift = (size: number, at: number, d: number) => (size > 1 ? clamp(at - d / (size - 1), 0, 1) : at);
  return { ...place, x: shift(now.width, place.x, dx), y: shift(now.height, place.y, dy) };
}

/** Whether a cover can move along either axis at this zoom. */
export function canMove(width: number, height: number, place: Place): boolean {
  const now = placement(width, height, place, 1);
  return now.width > 1 || now.height > 1;
}

/** The place's numbers rounded to a thousandth, as the server stores them. */
export const tidy = (place: Place): Place => ({
  zoom: Math.round(place.zoom * 1000) / 1000,
  x: Math.round(place.x * 1000) / 1000,
  y: Math.round(place.y * 1000) / 1000,
});
