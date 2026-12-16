// The check a saved card passes before it is stored (#517), at the one
// boundary where the owner's browser hands the API a card to keep
// (api/_resolvers/gameCards.ts's saveGameCard): the shape each part has,
// which is the shape the page reads (src/data/gameCards.ts's readers, whose
// bounds are CARD_BOUNDS, held equal by a test), and plain text in every
// line of it (cardText.ts), since the visitors' page draws these as written.
// What it keeps is only the fields the part has. Imports its siblings with
// their `.ts` names, as the scripts load it under plain Node.

import { z } from 'zod';
import { CARD_BOUNDS } from './cardDraft.ts';
import { textProblem } from './cardText.ts';

const TEXT_MAX = 600;
const LABEL_MAX = 80;
const ID_MAX = 60;
const QUOTE_MAX = 1200;
const LINES_MAX = 200;
const CATEGORIES_MAX = 60;

const int = (min: number) => z.number().int().min(min).max(CARD_BOUNDS.intMax);
const text = (max: number) => z.string().min(1).max(max);
const source = z.object({ book: int(1), page: int(1), quote: text(QUOTE_MAX) });
const sourced = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, ...source.shape });
// A setup line or a rule is cited in full, or all three of its source fields are null: a line the owner wrote
// (the review sheet's edit mode) has no rulebook evidence, and a half-given source is never stored.
const cited = <T extends z.ZodRawShape>(shape: T) =>
  z.object({
    ...shape,
    book: int(1).nullable(),
    page: int(1).nullable(),
    quote: text(QUOTE_MAX).nullable(),
  });
const wholeSource = (l: { book: number | null; page: number | null; quote: string | null }) =>
  (l.book === null) === (l.page === null) && (l.page === null) === (l.quote === null);
const halfGiven = { message: 'its source is half given', path: ['quote'] };
const counts = z.array(int(1)).max(CARD_BOUNDS.countsMax);
const direction = z.enum(['high', 'low']);

const setupLine = cited({
  id: text(ID_MAX),
  text: z
    .array(z.union([z.string(), z.object({ n: text(CARD_BOUNDS.tokenMax) })]))
    .min(1)
    .max(CARD_BOUNDS.segmentsMax),
  counts: counts.nullable(),
  level: z.enum(['new', 'experienced']).nullable(),
  starts: z.boolean(),
}).refine(wholeSource, halfGiven);

const SHAPES = {
  setup: z.object({
    counts: counts.min(1),
    levels: z.boolean(),
    lines: z.array(setupLine).max(LINES_MAX),
  }),
  scoring: z.object({
    rules: z
      .array(
        cited({
          id: text(ID_MAX),
          text: text(TEXT_MAX),
          counts: counts.nullable().default(null),
          end: z.boolean(),
        }).refine(wholeSource, halfGiven),
      )
      .max(LINES_MAX),
  }),
  howto: z.object({
    lines: z
      .array(
        cited({
          id: text(ID_MAX),
          section: z.enum(['goal', 'turn', 'forget', 'first']),
          text: text(TEXT_MAX),
          counts: counts.nullable(),
          level: z.enum(['new', 'experienced']).nullable(),
        }).refine(wholeSource, halfGiven),
      )
      .max(LINES_MAX),
  }),
  calculator: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('scoreboard'),
      target: z.number().nullable(),
      rounds: int(CARD_BOUNDS.roundsMin).nullable(),
      direction,
      start: z.number(),
      negatives: z.boolean(),
      source,
    }),
    z.object({
      type: z.literal('sheet'),
      direction,
      categories: z
        .array(
          sourced({
            id: text(ID_MAX),
            label: text(LABEL_MAX),
            rate: z.object({ count: int(CARD_BOUNDS.rateCountMin), points: int(CARD_BOUNDS.ratePointsMin) }).nullable(),
          }),
        )
        .min(1)
        .max(CATEGORIES_MAX),
    }),
    z.object({
      type: z.literal('teams'),
      target: z.number().nullable(),
      turnSeconds: int(CARD_BOUNDS.turnSecondsMin).nullable(),
      source,
    }),
    z.object({ type: z.literal('none'), why: text(TEXT_MAX), source: source.nullable() }),
    z.object({ type: z.literal('needs-custom'), reason: text(TEXT_MAX), source: source.nullable() }),
  ]),
} as const;

/** Every piece of a card's own words, which a visitor's page draws as text. */
function wordsOf(kind: keyof typeof SHAPES, card: Record<string, unknown>): [string, string][] {
  if (kind === 'setup')
    return (card.lines as { text: (string | { n: string })[] }[]).map((l) => [
      'a setup line',
      l.text.map((t) => (typeof t === 'string' ? t : t.n)).join(''),
    ]);
  if (kind === 'scoring') return (card.rules as { text: string }[]).map((r) => ['a rule', r.text]);
  if (kind === 'howto') return (card.lines as { text: string }[]).map((l) => ['a line', l.text]);
  if (card.type === 'sheet') return (card.categories as { label: string }[]).map((c) => ['a category', c.label]);
  if (card.type === 'none') return [['the reason', card.why as string]];
  if (card.type === 'needs-custom') return [['the reason', card.reason as string]];
  return [];
}

/**
 * The card `body` is as `kind` has it, with only that kind's fields, or why it
 * can't be stored: not the part's shape, or a line of it not plain text.
 */
export function storedCard(kind: keyof typeof SHAPES, body: unknown): { card: object } | { problem: string } {
  const shaped = SHAPES[kind].safeParse(body);
  if (!shaped.success) {
    const at = shaped.error.issues[0];
    return {
      problem: `the card is not a ${kind} card${at ? ` (${at.path.join('.') || 'its body'}: ${at.message})` : ''}`,
    };
  }
  const card = shaped.data as Record<string, unknown>;
  for (const [what, words] of wordsOf(kind, card)) {
    const problem = textProblem(words, what, TEXT_MAX);
    if (problem) return { problem };
  }
  return { card };
}
