/**
 * Play time labels: minutes under an hour, hours for whole or half hours ("1.5 hrs"). Ranges
 * starting under an hour stay minutes, as does "75 min". `from` is the short end; "" if unknown.
 * Matches api/_lib/timeLabel.ts (tested).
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
