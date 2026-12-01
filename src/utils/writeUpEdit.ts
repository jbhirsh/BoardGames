// The owner's edit of a drafted write-up in its sheet (WriteUpSheet): the
// sections as typed, each with the words the draft's check flagged in it,
// and what, if anything, keeps them from being published. Pure: the sheet
// holds the state, this only computes from it. The API checks again
// (api/_lib/writeUp.ts's sectionsProblem, with the section rules), refusing
// what this lets through (a link, markup) in its own words.

import { BODY_MAX, HEADING_MAX, SECTIONS_MAX, SECTIONS_MIN } from '../data/writeUpLimits';

/** A section as the owner edits it: its heading and body, and what the draft's check flagged in it. */
export interface EditSection {
  heading: string;
  body: string;
  /** Numbers and names in the drafted section that none of its sources hold; none in one the owner added. */
  unsourced: string[];
}

/** `sections` with the one at `index` changed by `patch`. */
export const withSection = (sections: readonly EditSection[], index: number, patch: Partial<EditSection>) =>
  sections.map((s, i) => (i === index ? { ...s, ...patch } : s));

/** `sections` without the one at `index`. */
export const withoutSection = (sections: readonly EditSection[], index: number) =>
  sections.filter((_, i) => i !== index);

/** `sections` with an empty one at the end, while there is room for one. */
export const withNewSection = (sections: readonly EditSection[]): EditSection[] =>
  sections.length < SECTIONS_MAX ? [...sections, { heading: '', body: '', unsourced: [] }] : [...sections];

/**
 * What keeps `sections` from being published, in the owner's words, or
 * null: 1 to 5 sections, each heading and body filled in and within its
 * length, each heading once. Compared as the API stores them, trimmed.
 */
export function publishProblem(sections: readonly EditSection[]): string | null {
  if (sections.length < SECTIONS_MIN || sections.length > SECTIONS_MAX)
    return `A write-up has ${SECTIONS_MIN} to ${SECTIONS_MAX} sections.`;
  const headings = sections.map((s) => s.heading.trim());
  for (const [i, s] of sections.entries()) {
    const n = i + 1;
    if (headings[i] === '') return `Section ${n} needs a heading.`;
    if (s.body.trim() === '') return `Section ${n} needs some text.`;
    if (headings[i].length > HEADING_MAX) return `Section ${n}'s heading is longer than ${HEADING_MAX} characters.`;
    if (s.body.trim().length > BODY_MAX) return `Section ${n}'s text is longer than ${BODY_MAX} characters.`;
    if (/[\r\n]/.test(headings[i])) return `Section ${n}'s heading is more than one line.`;
  }
  const dup = headings.findIndex((h, i) => headings.indexOf(h) !== i);
  return dup < 0 ? null : `Two sections are headed “${headings[dup]}”: give each its own heading.`;
}

/** The check a section's flagged words ask for: "Check: ‘X’ isn’t in the rulebook or the description." */
export function checkMessage(words: readonly string[]): string {
  const quoted = words.map((w) => `‘${w}’`);
  const list = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(', ')} and ${quoted.at(-1)}`;
  return `Check: ${list} ${quoted.length === 1 ? 'isn’t' : 'aren’t'} in the rulebook or the description.`;
}

/**
 * The words the draft's check flagged in `section` that are still in it, as
 * typed (case-sensitive, anywhere in its heading or body): a flag whose word
 * the owner has edited away no longer applies, and one still there stays,
 * however much else changed.
 */
export const flagsStillThere = (section: EditSection): string[] =>
  section.unsourced.filter((word) => `${section.heading}\n${section.body}`.includes(word));
