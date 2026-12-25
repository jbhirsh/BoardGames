// Which lines of a stored rule card hold a sentence over our limits (#696), by writingCheck.ts. The
// owner's review sheet marks them (api/_resolvers/gameCards.ts), and never refuses or drops one.

import { z } from 'zod';
import type { DraftKind } from './cardBodies.ts';
import { writingNotes } from './writingCheck.ts';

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
  return said.flatMap(({ line, text }) => writingNotes(text).map((note) => ({ line, note })));
}
