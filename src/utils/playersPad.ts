/** The most players the filter counts: any number up to it can be typed or keyed. */
export const MAX_PLAYERS = 99;

/** Digit replaces the count, except 0 after 1–9 makes 10–90. Lone 0 is Any. */
export function padDigit(current: number, digit: number): number {
  return digit === 0 && current >= 1 && current * 10 <= MAX_PLAYERS ? current * 10 : digit;
}

/** Delete drops the last digit (30 to 3); single digit becomes Any (0). */
export function padDelete(current: number): number {
  return Math.floor(current / 10);
}
