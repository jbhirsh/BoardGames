// The Arrives date (#456): the picker's value held to a real day. It is stored as ISO in the
// due label's column, with no migration. Older labels ("December 2") read as written.

import { ApiError } from '../_resolvers/errors.js';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date, as the date picker sends it ("2026-12-24"). */
const isDate = (v: string) => {
  const m = ISO_DATE.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // Checking year catches months outside 1-12 and years below 100 (read as 19xx); checking day
  // catches days the month lacks.
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCDate() === Number(m[3]);
};

/** The date the sheet's date picker sends, or none for blank or null; anything else is a 400. */
export function parseArrives(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new ApiError(400, 'the arrival date is text');
  const date = v.trim();
  if (date === '') return null;
  if (!isDate(date)) throw new ApiError(400, 'the arrival date is a day, as 2026-12-24');
  return date;
}
