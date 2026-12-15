/**
 * A playing time as every card, row, pill and poll says it: minutes under an
 * hour ("45 min", "30–45 min"), and hours once the whole time is an hour or
 * more and a whole or half hour ("1 hr", "1.5 hrs", "1–2 hrs"), so the same
 * time never reads two ways. A range that starts under an hour stays in
 * minutes ("30–90 min"), and so does a time that is not a half hour ("75 min").
 * `from` is the short end (0 or the same as `mins` for a single time); ""
 * while the time is unknown. src/utils/timeLabel.ts says it the same way, and
 * a test holds the two together (the API and the app can't import each other).
 */
// jscpd:ignore-start (written twice on purpose: `api` and `src` can't import each other; a test keeps them in step)
export function timeLabel(from: number, mins: number): string {
  if (mins <= 0) return '';
  const low = from > 0 && from < mins ? from : 0;
  const inMinutes = (low || mins) < 60 || mins % 30 !== 0 || low % 30 !== 0;
  if (inMinutes) return low ? `${low}–${mins} min` : `${mins} min`;
  const hours = (n: number) => String(n / 60);
  const top = hours(mins);
  return `${low ? `${hours(low)}–` : ''}${top} ${top === '1' ? 'hr' : 'hrs'}`;
}
// jscpd:ignore-end
