// The bounds api/_lib/writeUp.ts puts on a write-up (sectionsProblem), for
// the owner's write-up sheet. The two trees can't import each other, so these
// are mirrored by hand and writeUpLimits.test.ts holds them to the API's
// own check: a sheet looser than the API lets it refuse what was typed, a
// stricter one blocks what it would take.

/** The fewest and most sections a write-up has. */
export const SECTIONS_MIN = 1;
export const SECTIONS_MAX = 5;
/** A heading's and a body's most characters. */
export const HEADING_MAX = 60;
export const BODY_MAX = 1000;
