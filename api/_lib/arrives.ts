// The Arrives date of a game on Coming Soon (#456): what the sheet's date
// picker sends, held to a real day. It is stored as the ISO date in the due
// label's column (no migration), and a label written earlier ("December 2")
// still reads as it was written.

import { ApiError } from '../_resolvers/errors.js';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date, as the date picker sends it ("2026-12-24"). */
const isDate = (v: string) => {
  const m = ISO_DATE.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // The year catches a month outside 1 to 12 (it rolls into another year) and a year before 100 (Date.UTC reads it as 19xx); the
  // day catches a day the month lacks (it rolls into the next month, whose date differs), so the month needs no check of its own.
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
