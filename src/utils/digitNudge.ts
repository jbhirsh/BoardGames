/** Where a line of text sits, in px from the top of its line box. */
export interface LineMetrics {
  /** Height of the line box. */
  height: number;
  /** The baseline, down from the line box's top. */
  baseline: number;
  /** The font's cap height, which its digits share. */
  capHeight: number;
}

/**
 * Pixels to shift digits down to center them. Digits stop at the baseline, riding high by font (a
 * pixel or two in Linux's fallback). Exact, clamped to 4px; no cap height gives 0.
 */
export function digitNudge({ height, baseline, capHeight }: LineMetrics): number {
  if (!(capHeight > 0)) return 0;
  const nudge = height / 2 - (baseline - capHeight / 2);
  return Math.max(-4, Math.min(4, nudge));
}
