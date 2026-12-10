/** The most players the filter counts: any number up to it can be typed or keyed. */
export const MAX_PLAYERS = 50;

/**
 * The count after a pad key: a digit replaces it, except a 0 straight after a 1 to 5, which makes 10 to 50.
 * A 0 on its own means no count, i.e. Any.
 */
export function padDigit(current: number, digit: number): number {
  return digit === 0 && current >= 1 && current * 10 <= MAX_PLAYERS ? current * 10 : digit;
}

/** The count after the delete key: the last digit goes, so 30 becomes 3 and a single digit becomes Any (0). */
export function padDelete(current: number): number {
  return Math.floor(current / 10);
}
