/** The most players the filter counts; the top reads "10+". */
export const MAX_PLAYERS = 10;

/**
 * The count after a pad key: a digit replaces it, except a 0 straight after a 1, which makes 10.
 * A 0 on its own means no count, i.e. Any.
 */
export function padDigit(current: number, digit: number): number {
  return current === 1 && digit === 0 ? MAX_PLAYERS : digit;
}

/** The count after the delete key: the last digit goes, so 10 becomes 1 and a single digit becomes Any (0). */
export function padDelete(current: number): number {
  return Math.floor(current / 10);
}
