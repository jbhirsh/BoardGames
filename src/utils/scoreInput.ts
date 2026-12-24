// Number box text, kept as typed so empty or "-" survive mid-entry; num() reads it.

export function num(text: string): number {
  const n = parseInt(text, 10);
  return isNaN(n) ? 0 : n;
}

/**
 * Stored text from typed: strips leading zeros, sign only if `allowNeg`, floors otherwise at 0,
 * caps at `max`. A half-typed "-" arrives empty; the browser keeps showing it.
 */
export function cleanInput(text: string, allowNeg: boolean, max = Infinity): string {
  const n = parseInt(text, 10);
  if (isNaN(n)) return '';
  return String(Math.min(max, Math.max(allowNeg ? -max : 0, n)));
}

/** A score as a sheet shows it, below zero with a true minus sign: "−8". */
export function showScore(n: number): string {
  return n < 0 ? `\u2212${-n}` : String(n);
}

/** Whether saved text is what a box could hold: digits, maybe after a minus, or nothing. */
export function isBoxText(v: unknown): v is string {
  return typeof v === 'string' && /^-?\d*$/.test(v);
}
