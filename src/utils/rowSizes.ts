/**
 * The hero's cover sizes under an open game (#888), from the approved mock.
 * A cover's `d` is its places from the middle. It is a fraction mid-turn.
 */
const MIDDLE = 1.36;
const NEXT = 0.9;
const STEP = 0.12;
const LEAST = 0.56;
const GAPS = 0.8;
/** Where the covers stop shrinking. */
const FLOOR_AT = 1 + (NEXT - LEAST) / STEP;

/** How big a cover `a` places from the middle is, against its size in the resting row. */
export function coverScale(a: number): number {
  return a < 1 ? MIDDLE - (MIDDLE - NEXT) * a : Math.max(LEAST, NEXT - STEP * (a - 1));
}

/** The area under `coverScale` from the middle to `a`. */
function widths(a: number): number {
  const near = Math.min(a, 1);
  const shrinking = Math.max(0, Math.min(a, FLOOR_AT) - 1);
  return (
    MIDDLE * near -
    ((MIDDLE - NEXT) * near * near) / 2 +
    NEXT * shrinking -
    (STEP * shrinking * shrinking) / 2 +
    LEAST * Math.max(0, a - FLOOR_AT)
  );
}

/** How far from the middle the centre of the cover `a` places out sits, so the gaps stay even. */
export function coverOffset(a: number, width: number, gap: number): number {
  return width * widths(a) + gap * GAPS * a;
}

/** `d` as the shorter way round a loop of `count`: from `-count/2` up to `count/2`. */
export function shortWay(d: number, count: number): number {
  return ((((d + count / 2) % count) + count) % count) - count / 2;
}

/** How far the middle cover drops to clear the row, against the cover's width. */
export const dropShare = (wide: boolean) => (wide ? 0.2 : 0.25);

/** A cover `d` places out. `f` runs from the resting row (0) to turned (1). */
export function coverPose(d: number, f: number, width: number, gap: number, wide: boolean) {
  const a = Math.abs(d);
  const rest = d * (width + gap);
  const scale = coverScale(a);
  const middle = 1 - Math.min(a, 1);
  const y = middle * width * dropShare(wide) + (1 - middle) * (scale - 1) * width * 0.5;
  return {
    /** The centre's distance from the row's middle. */
    x: rest + (Math.sign(d) * coverOffset(a, width, gap) - rest) * f,
    y: y * f,
    scale: 1 + (scale - 1) * f,
    dark: Math.max(0, Math.min(0.45, 0.16 * a) * f),
    z: 200 - Math.round(a * 4),
  };
}
