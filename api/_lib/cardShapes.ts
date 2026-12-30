// Reading Claude's answer (cardDraft.ts): the shapes its tool calls must have, checked as untrusted input.

import { z } from 'zod';
import { HOWTO_SECTIONS, type DraftKind } from './cardBodies.ts';
import {
  CATEGORIES_MAX,
  CATEGORY_NAMES_MAX,
  COUNT_MAX,
  HAND_COUNTERS_MAX,
  HAND_INPUTS_MAX,
  HAND_RULES_MAX,
  KINDS_MAX,
} from './cardLimits.ts';

// ---------------------------------------------------------------------------
// Reading the answer.

// A source as cited: sentences `first` to `last` of a page, which `withQuotes` turns into the quote.
export const sourceShape = z.object({
  book: z.number().int(),
  page: z.number().int(),
  first: z.number().int().optional(),
  last: z.number().int().optional(),
  endPage: z.number().int().optional(),
  quote: z.string().default(''),
});
// Sources as Claude wrote them: the grammar can't bound them, so `checkSources` cuts past SOURCES_MAX.
const citedShape = z.object({ sources: z.array(sourceShape) });
const int = z.number().int();

const setupShape = z.object({
  counts: z.array(int).max(COUNT_MAX),
  lines: z.array(
    citedShape.extend({
      text: z.string(),
      counts: z.array(int).max(COUNT_MAX).nullable(),
      level: z.enum(['new', 'experienced']).nullable(),
      starts: z.boolean(),
    }),
  ),
  // Left out by an answer is the same as the rulebook giving nothing.
  starter: z.array(citedShape.extend({ text: z.string() })).default([]),
  teams: z.boolean().default(false),
  teamTimer: z.boolean().default(false),
  turn: z.array(citedShape.extend({ seconds: int })).default([]),
  teamNames: z.array(z.string()).default([]),
  startingTeam: z.array(citedShape.extend({ text: z.string() })).default([]),
});
const scoringShape = z.object({
  rules: z.array(
    citedShape.extend({
      text: z.string(),
      counts: z.array(int).max(COUNT_MAX).nullable().default(null),
      outcome: z.enum(['win', 'lose']).nullable(),
    }),
  ),
});
const howtoShape = z.object({
  lines: z.array(
    citedShape.extend({
      section: z.enum(HOWTO_SECTIONS),
      // An answer from before phases, or one that leaves it out, has none.
      phase: z.string().nullable().default(null),
      text: z.string(),
      counts: z.array(int).max(COUNT_MAX).nullable(),
      level: z.enum(['new', 'experienced']).nullable(),
    }),
  ),
});
const calculatorFields = z.object({
  type: z.enum(['scoreboard', 'sheet', 'teams', 'categories', 'hands', 'none', 'needs-custom']),
  why: z.string(),
  reason: z.string(),
  target: int.nullable(),
  rounds: int.nullable(),
  turnSeconds: int.nullable(),
  direction: z.enum(['high', 'low']).nullable(),
  start: int.nullable(),
  negatives: z.boolean().nullable(),
  categories: z
    .array(
      citedShape.extend({
        label: z.string(),
        count: int.nullable(),
        points: int.nullable(),
        held: int.nullable().default(null),
      }),
    )
    .max(CATEGORIES_MAX),
  // The fields the drafts of the richer calculators add default to empty, so an answer without them reads as before.
  targetByCount: z
    .array(z.object({ players: int, target: int }))
    .max(COUNT_MAX)
    .default([]),
  unit: z.enum(['points', 'cards']).nullable().default(null),
  turns: int.nullable().default(null),
  turnsLabel: z.string().default(''),
  teamNames: z.array(z.string()).max(2).default([]),
  pointKinds: z
    .array(
      citedShape.extend({ label: z.string(), note: z.string(), points: int, to: z.enum(['self', 'other', 'minus']) }),
    )
    .max(KINDS_MAX)
    .default([]),
  bands: z
    .array(z.object({ from: int, name: z.string() }))
    .max(KINDS_MAX)
    .default([]),
  categoryNames: z.array(z.string()).max(CATEGORY_NAMES_MAX).default([]),
  minPlayers: int.nullable().default(null),
  maxPlayers: int.nullable().default(null),
  handSides: z.array(z.string()).max(2).default([]),
  handSeats: z.array(z.array(int).max(COUNT_MAX)).max(2).default([]),
  handInputs: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(['pick', 'number', 'tick']),
        label: z.string(),
        per: z.enum(['hand', 'seat']),
        min: int,
        max: int,
      }),
    )
    .max(HAND_INPUTS_MAX)
    .default([]),
  handRules: z
    .array(
      citedShape.extend({
        id: z.string(),
        for: z.enum(['hand', 'seat', 'side']),
        whenJson: z.string(),
        giveJson: z.string(),
        countersJson: z.string(),
      }),
    )
    .max(HAND_RULES_MAX)
    .default([]),
  handCounters: z
    .array(z.object({ id: z.string(), label: z.string(), at: int, points: int }))
    .max(HAND_COUNTERS_MAX)
    .default([]),
  sources: z.array(sourceShape),
});
/**
 * The calculator as Claude wrote it. Richer types' fields come as one JSON text, `extraJson`
 * (spelling them out made the grammar too large), merged here. Invalid JSON adds nothing, so
 * the card is dropped.
 */
/** The fields of the extras text; none for a text that is not a JSON object. A field that does not apply comes as null, which means the same as leaving it out. */
const extrasOf = (text: unknown): Record<string, unknown> => {
  try {
    const extra = JSON.parse(String(text)) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== null));
  } catch {
    return {};
  }
};

const calculatorShape = z
  .looseObject({ extraJson: z.unknown().optional() })
  .transform(({ extraJson, ...rest }) => ({ ...extrasOf(extraJson), ...rest }))
  .pipe(calculatorFields);

export type SetupAnswer = z.infer<typeof setupShape>;
export type ScoringAnswer = z.infer<typeof scoringShape>;
export type CalculatorAnswer = z.infer<typeof calculatorFields>;
export type HowtoAnswer = z.infer<typeof howtoShape>;

/** The answer's parts as Claude wrote them, or why it can't be used. */
export type Parsed =
  | { refused: string }
  | { setup?: SetupAnswer; scoring?: ScoringAnswer; calculator?: CalculatorAnswer; howto?: HowtoAnswer };

/** Claude's text as the parts asked for, never trusted and never throwing. */
export function parseCards(output: string, kinds: readonly DraftKind[]): Parsed {
  let json: unknown;
  try {
    json = JSON.parse(output);
  } catch {
    return { refused: 'the answer is not JSON' };
  }
  const shaped = z
    .object(
      Object.fromEntries(
        kinds.map((k) => [
          k,
          { setup: setupShape, scoring: scoringShape, calculator: calculatorShape, howto: howtoShape }[k],
        ]),
      ),
    )
    .safeParse(json);
  if (!shaped.success) return { refused: 'the answer is not the cards asked for' };
  return shaped.data;
}
