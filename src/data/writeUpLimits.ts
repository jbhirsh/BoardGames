// Write-up bounds mirroring api/_lib/writeUp.ts (sectionsProblem; no cross-imports), tested by
// writeUpLimits.test.ts: looser lets the API refuse input, stricter blocks valid input.

/** The fewest and most sections a write-up has. */
export const SECTIONS_MIN = 1;
export const SECTIONS_MAX = 5;
/** A heading's and a body's most characters. */
export const HEADING_MAX = 60;
export const BODY_MAX = 1000;
