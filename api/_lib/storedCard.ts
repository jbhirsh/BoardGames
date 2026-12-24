// The check on a card the browser saves (saveGameCard). It must be the shape
// src/data/gameCards.ts reads, in plain text (cardText.ts), since visitors see it. Keeps only
// the part's fields. Imports with `.ts` names.

import { z } from 'zod';
import { TURN_MAX, TURN_MIN } from './cardBodies.ts';
import { CARD_BOUNDS } from './cardDraft.ts';
import { SOURCES_MAX, upgradeSources } from './cardSources.ts';
import { textProblem } from './cardText.ts';

const TEXT_MAX = 600;
const LABEL_MAX = 80;
const PHASE_MAX = 40;
const ID_MAX = 60;
const QUOTE_MAX = 1200;
const LINES_MAX = 200;
const CATEGORIES_MAX = 60;

const int = (min: number) => z.number().int().min(min).max(CARD_BOUNDS.intMax);
const text = (max: number) => z.string().min(1).max(max);
// `endPage` is only for a quote cut by a page break (#594): the page after `page`, where it ends.
const source = z
  .object({ book: int(1), page: int(1), endPage: int(2).optional(), quote: text(QUOTE_MAX) })
  .refine((s) => s.endPage === undefined || s.endPage === s.page + 1, {
    message: 'a quote crosses one page break',
    path: ['endPage'],
  });
// A line or calculator cites up to six sources, each a place in a rulebook with its words. A line the owner wrote
// (the review sheet's edit mode) has none.
const sources = z.array(source).max(SOURCES_MAX);
const sourced = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, sources: sources.min(1) });
const cited = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, sources });
const counts = z.array(int(1)).max(CARD_BOUNDS.countsMax);
const direction = z.enum(['high', 'low']);

const setupLine = cited({
  id: text(ID_MAX),
  text: z
    .array(
      z.union([
        z.string(),
        z.object({ n: text(CARD_BOUNDS.tokenMax) }),
        z.object({ pick: text(CARD_BOUNDS.tokenMax) }),
      ]),
    )
    .min(1)
    .max(CARD_BOUNDS.segmentsMax),
  counts: counts.nullable(),
  level: z.enum(['new', 'experienced']).nullable(),
  starts: z.boolean(),
});

const setupFact = cited({ text: text(TEXT_MAX) });

const pointKind = cited({
  id: text(ID_MAX),
  label: text(LABEL_MAX),
  // '' when the label says it all.
  note: z.string().max(120),
  points: int(1),
  to: z.enum(['self', 'other', 'minus']),
});
// A team game's skill band: from this score up, this name.
const band = z.object({ from: int(0), name: text(LABEL_MAX) });
/** Hands: four players in two partnerships, two per side, seats 1 to 4 once each. */
const partnerships = (sides: [number[], number[]]) =>
  sides[0].length === 2 && [...sides[0], ...sides[1]].sort().join() === '1,2,3,4';
const handInput = z
  .object({
    id: text(ID_MAX),
    kind: z.enum(['pick', 'number', 'tick']),
    label: text(LABEL_MAX),
    per: z.enum(['hand', 'seat']),
    min: int(0),
    max: int(0),
    total: int(1).optional(),
    buttons: z.boolean().optional(),
  })
  .refine((i) => i.max >= i.min, { message: 'its largest is below its smallest', path: ['max'] });
// A hand's value and condition are a small tree, bounded in depth like the page's reader (src/data/gameCards.ts).
type Value = number | { in: string } | { sum: string; where?: Cond[] } | { op: '+' | '-' | '*'; a: Value; b: Value };
type Cond = { a: Value; cmp: '<' | '<=' | '=' | '>=' | '>'; b: Value };
const VALUE_DEPTH = 5;
const value = (depth: number): z.ZodType<Value> =>
  z.lazy(() =>
    depth === 0
      ? int(-CARD_BOUNDS.intMax)
      : z.union([
          int(-CARD_BOUNDS.intMax),
          z.object({ in: text(ID_MAX) }),
          z.object({
            sum: text(ID_MAX),
            where: z
              .array(cond(depth - 1))
              .max(6)
              .optional(),
          }),
          z.object({ op: z.enum(['+', '-', '*']), a: value(depth - 1), b: value(depth - 1) }),
        ]),
  );
const cond = (depth: number): z.ZodType<Cond> =>
  z.object({ a: value(depth), cmp: z.enum(['<', '<=', '=', '>=', '>']), b: value(depth) });
const handRule = cited({
  id: text(ID_MAX),
  for: z.enum(['hand', 'seat', 'side']),
  when: z.array(cond(VALUE_DEPTH)).max(6),
  give: z
    .array(
      z.object({
        to: z.union([
          z.literal('self'),
          z.literal('other'),
          z.object({ pick: text(ID_MAX) }),
          z.object({ otherThan: text(ID_MAX) }),
        ]),
        points: value(VALUE_DEPTH),
      }),
    )
    .max(4),
  counters: z.array(z.object({ id: text(ID_MAX), add: value(VALUE_DEPTH) })).max(4),
});

const SHAPES = {
  setup: z
    .object({
      counts: counts.min(1),
      levels: z.boolean(),
      lines: z.array(setupLine).max(LINES_MAX),
      nobodyStarts: z.boolean().optional(),
      starter: setupFact.optional(),
      teams: z.boolean().optional(),
      teamTimer: z.boolean().optional(),
      turnSeconds: int(TURN_MIN).max(TURN_MAX).optional(),
      teamNames: z.tuple([text(LABEL_MAX), text(LABEL_MAX)]).optional(),
      startingTeam: setupFact.optional(),
    })
    .refine((c) => c.teamTimer || (!c.teamNames && !c.startingTeam), {
      message: 'team names go with the two-team timer',
      path: ['teamTimer'],
    })
    .refine((c) => !c.startingTeam || c.teamNames, {
      message: 'a starting team needs the team names',
      path: ['startingTeam'],
    }),
  scoring: z.object({
    rules: z
      .array(
        cited({
          id: text(ID_MAX),
          text: text(TEXT_MAX),
          counts: counts.nullable().default(null),
          outcome: z.enum(['win', 'lose', 'neither']).nullable().default(null),
          end: z.boolean().optional(),
        }),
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
          // A card drafted before phases has none.
          phase: text(PHASE_MAX).nullable().default(null),
        }),
      )
      .max(LINES_MAX),
  }),
  calculator: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('scoreboard'),
      target: z.number().nullable(),
      rounds: int(CARD_BOUNDS.roundsMin).nullable(),
      direction,
      targetByCount: z
        .array(z.object({ players: int(1), target: int(1) }))
        .max(CARD_BOUNDS.countsMax)
        .nullable(),
      start: z.number(),
      negatives: z.boolean(),
      tokens: z.literal('heart').nullable(),
      roundName: z.enum(['Round', 'Hand', 'Hole']).optional(),
      wentOut: z.boolean().optional(),
      handTotal: z.object({ points: int(1), moon: z.boolean() }).optional(),
      sources: sources.min(1),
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
            held: int(1).nullable(),
          }).refine((c) => c.rate === null || c.held === null, {
            message: 'a box is a rate or held, not both',
            path: ['held'],
          }),
        )
        .min(1)
        .max(CATEGORIES_MAX),
    }),
    z.object({
      type: z.literal('teams'),
      target: z.number().nullable(),
      turnSeconds: int(CARD_BOUNDS.turnSecondsMin).nullable(),
      unit: z.enum(['points', 'cards']),
      turns: int(1),
      turnsLabel: text(40),
      kinds: z.array(pointKind).min(1).max(12),
      names: z.tuple([text(40), text(40)]).nullable(),
      bands: z.array(band).max(12).nullable(),
      twoPlayer: z
        .object({
          kinds: z.array(pointKind).min(1).max(12),
          turnsLabel: text(40),
          bands: z.array(band).max(12).nullable(),
        })
        .nullable(),
      sources: sources.min(1),
    }),
    z
      .object({
        type: z.literal('categories'),
        categories: z.array(text(40)).min(2).max(8),
        minPlayers: int(1),
        maxPlayers: int(1).max(CARD_BOUNDS.countsMax),
        sources: sources.min(1),
      })
      .refine((c) => c.maxPlayers >= c.minPlayers, 'at most as few as at least'),
    z.object({
      type: z.literal('hands'),
      sides: z.tuple([text(40), text(40)]),
      seats: z
        .tuple([
          z.array(int(1).max(CARD_BOUNDS.countsMax)).max(CARD_BOUNDS.countsMax),
          z.array(int(1).max(CARD_BOUNDS.countsMax)).max(CARD_BOUNDS.countsMax),
        ])
        .refine(partnerships, 'two partnerships of two, seating players 1 to 4 once each')
        .nullable(),
      inputs: z.array(handInput).max(8),
      rules: z.array(handRule).min(1).max(20),
      counters: z
        .array(
          z.object({ id: text(ID_MAX), label: text(LABEL_MAX), at: int(2), points: int(CARD_BOUNDS.ratePointsMin) }),
        )
        .max(4),
      target: z.number().nullable(),
      rounds: int(CARD_BOUNDS.roundsMin).nullable(),
      direction,
      sources: sources.min(1),
    }),
    z.object({ type: z.literal('none'), why: text(TEXT_MAX), sources }),
    z.object({ type: z.literal('needs-custom'), reason: text(TEXT_MAX), sources }),
  ]),
} as const;

type PointKindWords = { label: string; note: string };

const noteOf = (k: PointKindWords): [string, string][] => (k.note ? [['its note', k.note]] : []);

/** Every piece of a card's own words, which a visitor's page draws as text. */
function wordsOf(kind: keyof typeof SHAPES, card: Record<string, unknown>): [string, string][] {
  if (kind === 'setup') {
    const words = (card.lines as { text: (string | { n: string } | { pick: string })[] }[]).map(
      (l): [string, string] => [
        'a setup line',
        l.text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick)).join(''),
      ],
    );
    for (const fact of [card.starter, card.startingTeam] as ({ text: string } | undefined)[])
      if (fact) words.push(['who starts', fact.text]);
    if (card.teamNames) for (const name of card.teamNames as string[]) words.push(['a team name', name]);
    return words;
  }
  if (kind === 'scoring') return (card.rules as { text: string }[]).map((r) => ['a rule', r.text]);
  if (kind === 'howto')
    return (card.lines as { text: string; phase: string | null }[])
      .flatMap((l) => [
        ['a line', l.text],
        ['its phase', l.phase],
      ])
      .filter((w): w is [string, string] => w[1] !== null);
  if (card.type === 'sheet') return (card.categories as { label: string }[]).map((c) => ['a category', c.label]);
  if (card.type === 'teams') {
    const two = card.twoPlayer as {
      kinds: PointKindWords[];
      turnsLabel: string;
      bands: { name: string }[] | null;
    } | null;
    return [
      ['the turns label', card.turnsLabel as string],
      ...(card.kinds as PointKindWords[]).flatMap((k): [string, string][] => [
        ['a kind of point', k.label],
        ...noteOf(k),
      ]),
      ...((card.names as string[] | null) ?? []).map((n): [string, string] => ['a team name', n]),
      ...((card.bands as { name: string }[] | null) ?? []).map((b): [string, string] => ['a rating', b.name]),
      ...(two
        ? [
            ['the two-player turns label', two.turnsLabel] as [string, string],
            ...two.kinds.flatMap((k): [string, string][] => [['a kind of point', k.label], ...noteOf(k)]),
            ...(two.bands ?? []).map((b): [string, string] => ['a rating', b.name]),
          ]
        : []),
    ];
  }
  if (card.type === 'categories') return (card.categories as string[]).map((c) => ['a category', c]);
  if (card.type === 'hands')
    return [
      ...(card.sides as string[]).map((n): [string, string] => ['a side', n]),
      ...(card.inputs as { label: string }[]).map((i): [string, string] => ['an input', i.label]),
      ...(card.counters as { label: string }[]).map((c): [string, string] => ['a counter', c.label]),
    ];
  if (card.type === 'none') return [['the reason', card.why as string]];
  if (card.type === 'needs-custom') return [['the reason', card.reason as string]];
  return [];
}

/** `body` as `kind`, with only its fields, or why it can't be stored. */
export function storedCard(kind: keyof typeof SHAPES, body: unknown): { card: object } | { problem: string } {
  const shaped = SHAPES[kind].safeParse(upgradeSources(body));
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
