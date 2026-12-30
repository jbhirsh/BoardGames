// WriteUpSheet's pure edits: sections, flagged words and publish blockers. The API rechecks
// (api/_lib/writeUp.ts sectionsProblem), refusing links or markup itself.

import { BODY_MAX, HEADING_MAX, SECTIONS_MAX } from '../data/writeUpLimits';
import { must } from '../../shared/must.ts';

/** A section as the owner edits it: its heading and body, and what the draft's check flagged in it. */
export interface EditSection {
  heading: string;
  body: string;
  /** Numbers and names in the drafted section that none of its sources hold; none in one the owner added. */
  unsourced: string[];
  /** What in the drafted text is over a writing limit, until the owner changes the text. */
  tooLong: string[];
}

/** `sections` with the one at `index` changed by `patch`. New text drops what was over a limit in the old. */
export const withSection = (
  sections: readonly EditSection[],
  index: number,
  patch: Partial<Pick<EditSection, 'heading' | 'body'>>,
) => sections.map((s, i) => (i === index ? { ...s, ...patch, tooLong: patch.body === undefined ? s.tooLong : [] } : s));

/** `sections` without the one at `index`. */
export const withoutSection = (sections: readonly EditSection[], index: number) =>
  sections.filter((_, i) => i !== index);

/** `sections` with an empty one at the end, while there is room for one. */
export const withNewSection = (sections: readonly EditSection[]): EditSection[] =>
  sections.length < SECTIONS_MAX ? [...sections, { heading: '', body: '', unsourced: [], tooLong: [] }] : [...sections];

/**
 * Why `sections` can't publish, or null: up to 5 (none clears), filled, within length, unique
 * headings, trimmed as stored.
 */
export function publishProblem(sections: readonly EditSection[]): string | null {
  if (sections.length > SECTIONS_MAX) return `A write-up has at most ${SECTIONS_MAX} sections.`;
  const headings = sections.map((s) => s.heading.trim());
  for (const [i, s] of sections.entries()) {
    const n = i + 1;
    if (headings[i] === '') return `Section ${n} needs a heading.`;
    if (s.body.trim() === '') return `Section ${n} needs some text.`;
    if (must(headings[i]).length > HEADING_MAX)
      return `Section ${n}'s heading is longer than ${HEADING_MAX} characters.`;
    if (s.body.trim().length > BODY_MAX) return `Section ${n}'s text is longer than ${BODY_MAX} characters.`;
    if (/[\r\n]/.test(must(headings[i]))) return `Section ${n}'s heading is more than one line.`;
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

/** Flagged words still in the section, case-sensitive; edited-away flags drop. */
export const flagsStillThere = (section: EditSection): string[] =>
  section.unsourced.filter((word) => `${section.heading}\n${section.body}`.includes(word));
