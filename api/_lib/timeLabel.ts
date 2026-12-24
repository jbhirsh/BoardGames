/**
 * A playing time as cards say it: minutes under an hour, else hours when whole or half
 * ("75 min" stays). `from` is the short end; "" if unknown. src/utils/timeLabel.ts matches,
 * held by a test.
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
