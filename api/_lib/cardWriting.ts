// The writing check of a game's rule cards (#696): which lines hold a sentence over our limits.
// The limits are proseRules.ts, a copy of jbhirsh/ci's own file. Generate's second pass gives this to
// Claude as a tool (cardDraft.ts). The owner's review sheet marks the lines it finds
// (api/_resolvers/gameCards.ts). A long line is marked, never refused or dropped.

import { z } from 'zod';
import type { DraftKind } from './cardBodies.ts';
import { paragraphFindings } from './proseRules.ts';

/** What a row opens with to be a step or a bullet (src/utils/howtoLayout.ts reads the same marks). */
const ROW_MARK = /^(?:\d{1,2}[.)]|[-•])\s/;

/** The pieces of a line read alone: opening words, steps, bullets and table cells, without marks. */
const piecesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((row) => row.trim())
    .flatMap((row) => (row.startsWith('|') ? row.split('|') : [row.replace(ROW_MARK, '')]))
    .map((piece) => piece.replace(/\*\*|[{}]/g, ''));

/** What is wrong with a line's writing, in the rule's words, and what to do. Empty when nothing is. */
export const writingProblems = (text: string): string[] =>
  piecesOf(text).flatMap((piece) => paragraphFindings(piece, { doc: false }).map((found) => found.problem));

/** A stored line that is over a limit, as the owner's sheet marks it. */
export interface LongLine {
  /** The line's own id in the card, or the setup fact it is: `starter` or `startingTeam`. */
  line: string;
  /** What is over: "28 words, over 20". */
  note: string;
}

/** A setup step's pieces, a number or pick among them, as one text. */
const pieces = z
  .array(
    z.union([
      z.string(),
      z.object({ n: z.string() }).transform(({ n }) => n),
      z.object({ pick: z.string() }).transform(({ pick }) => pick),
    ]),
  )
  .transform((parts) => parts.join(''));
const line = z.object({ id: z.string(), text: z.union([z.string(), pieces]) });
const fact = z.object({ text: z.string() }).optional();
/** A stored card as far as its sentences go (a calculator has none a limit is for). */
const cardWords = z.object({
  lines: z.array(line).default([]),
  rules: z.array(line).default([]),
  starter: fact,
  startingTeam: fact,
});

/**
 * The lines of a stored `kind` card over a limit, each problem once, in the card's order. An
 * unreadable card has none, so the owner's sheet still opens and says so.
 */
export function longLines(kind: DraftKind, card: unknown): LongLine[] {
  const { data } = cardWords.safeParse(card);
  if (kind === 'calculator' || !data) return [];
  const { lines, rules, starter, startingTeam } = data;
  const said = [
    ...[...lines, ...rules].map(({ id, text }) => ({ line: id, text })),
    ...Object.entries({ starter, startingTeam }).flatMap(([line, fact]) => (fact ? [{ line, text: fact.text }] : [])),
  ];
  return said.flatMap(({ line, text }) => {
    // The rule says what is over, then, past the colon, what a writer does about it.
    const notes = writingProblems(text).map((problem) => problem.replace(/:.*/s, ''));
    return [...new Set(notes)].map((note) => ({ line, note: note.charAt(0).toUpperCase() + note.slice(1) }));
  });
}
