// The check on a card the browser saves (saveGameCard). It must be the shape
// src/data/gameCards.ts reads, in plain text (cardText.ts), since visitors see it. Keeps only
// the part's fields. Imports with `.ts` names.

import { z } from 'zod';
import {
  CARD_BOUNDS,
  CARD_LISTS,
  CARD_TEXT,
  HOWTO_SECTION_IDS,
  ROUND_NAMES,
  SOURCES_MAX,
  TURN_MAX,
  TURN_MIN,
  VALUE_DEPTH,
  partnerships,
  upgradeSources,
  type HandCondition,
  type HandValue,
} from '../../shared/cards.ts';
import { textProblem } from './cardText.ts';

const int = (min: number) => z.number().int().min(min).max(CARD_BOUNDS.intMax);
const text = (max: number) => z.string().min(1).max(max);
// `endPage` is only for a quote cut by a page break (#594): the page after `page`, where it ends.
const source = z
  .object({ book: int(1), page: int(1), endPage: int(2).optional(), quote: text(CARD_TEXT.quote) })
  .refine((s) => s.endPage === undefined || s.endPage === s.page + 1, {
    error: 'a quote crosses one page break',
    path: ['endPage'],
  });
// A line or calculator cites up to ten sources, each a place in a rulebook with its words. A line the owner wrote
// (the review sheet's edit mode) has none.
const sources = z.array(source).max(SOURCES_MAX);
const sourced = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, sources: sources.min(1) });
const cited = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, sources });
const counts = z.array(int(1)).max(CARD_BOUNDS.countsMax);
const direction = z.enum(['high', 'low']);

const setupLine = cited({
  id: text(CARD_TEXT.id),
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

const setupFact = cited({ text: text(CARD_TEXT.text) });

const pointKind = cited({
  id: text(CARD_TEXT.id),
  label: text(CARD_TEXT.label),
  // '' when the label says it all.
  note: z.string().max(CARD_TEXT.note),
  points: int(1),
  to: z.enum(['self', 'other', 'minus']),
});
// A team game's skill band: from this score up, this name.
const band = z.object({ from: int(0), name: text(CARD_TEXT.label) });
const handInput = z
  .object({
    id: text(CARD_TEXT.id),
    kind: z.enum(['pick', 'number', 'tick']),
    label: text(CARD_TEXT.label),
    per: z.enum(['hand', 'seat']),
    min: int(0),
    max: int(0),
    total: int(1).optional(),
    buttons: z.boolean().optional(),
  })
  .refine((i) => i.max >= i.min, { error: 'its largest is below its smallest', path: ['max'] });
// A hand's value and condition are a small tree, bounded in depth like the page's reader (src/data/gameCards.ts).
const value = (depth: number): z.ZodType<HandValue> =>
  z.lazy(() =>
    depth === 0
      ? int(-CARD_BOUNDS.intMax)
      : z.union([
          int(-CARD_BOUNDS.intMax),
          z.object({ in: text(CARD_TEXT.id) }),
          z.object({
            sum: text(CARD_TEXT.id),
            where: z
              .array(cond(depth - 1))
              .max(CARD_LISTS.conditions)
              .optional(),
          }),
          z.object({ op: z.enum(['+', '-', '*']), a: value(depth - 1), b: value(depth - 1) }),
        ]),
  );
const cond = (depth: number): z.ZodType<HandCondition> =>
  z.object({ a: value(depth), cmp: z.enum(['<', '<=', '=', '>=', '>']), b: value(depth) });
const handRule = cited({
  id: text(CARD_TEXT.id),
  for: z.enum(['hand', 'seat', 'side']),
  when: z.array(cond(VALUE_DEPTH)).max(CARD_LISTS.conditions),
  give: z
    .array(
      z.object({
        to: z.union([
          z.literal('self'),
          z.literal('other'),
          z.object({ pick: text(CARD_TEXT.id) }),
          z.object({ otherThan: text(CARD_TEXT.id) }),
        ]),
        points: value(VALUE_DEPTH),
      }),
    )
    .max(CARD_LISTS.gives),
  counters: z.array(z.object({ id: text(CARD_TEXT.id), add: value(VALUE_DEPTH) })).max(CARD_LISTS.counters),
});

const SHAPES = {
  setup: z
    .object({
      counts: counts.min(1),
      levels: z.boolean(),
      lines: z.array(setupLine).max(CARD_LISTS.lines),
      nobodyStarts: z.boolean().optional(),
      starter: setupFact.optional(),
      teams: z.boolean().optional(),
      teamTimer: z.boolean().optional(),
      turnSeconds: int(TURN_MIN).max(TURN_MAX).optional(),
      teamNames: z.tuple([text(CARD_TEXT.label), text(CARD_TEXT.label)]).optional(),
      startingTeam: setupFact.optional(),
    })
    .refine((c) => c.teamTimer || (!c.teamNames && !c.startingTeam), {
      error: 'team names go with the two-team timer',
      path: ['teamTimer'],
    })
    .refine((c) => !c.startingTeam || c.teamNames, {
      error: 'a starting team needs the team names',
      path: ['startingTeam'],
    }),
  scoring: z.object({
    rules: z
      .array(
        cited({
          id: text(CARD_TEXT.id),
          text: text(CARD_TEXT.text),
          counts: counts.nullable().default(null),
          outcome: z.enum(['win', 'lose', 'neither']).nullable().default(null),
          end: z.boolean().optional(),
        }),
      )
      .max(CARD_LISTS.lines),
  }),
  howto: z.object({
    lines: z
      .array(
        cited({
          id: text(CARD_TEXT.id),
          section: z.enum(HOWTO_SECTION_IDS),
          text: text(CARD_TEXT.text),
          counts: counts.nullable(),
          level: z.enum(['new', 'experienced']).nullable(),
          // A card drafted before phases has none.
          phase: text(CARD_TEXT.phase).nullable().default(null),
        }),
      )
      .max(CARD_LISTS.lines),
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
      roundName: z.enum(ROUND_NAMES).optional(),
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
            id: text(CARD_TEXT.id),
            label: text(CARD_TEXT.label),
            rate: z.object({ count: int(CARD_BOUNDS.rateCountMin), points: int(CARD_BOUNDS.ratePointsMin) }).nullable(),
            held: int(1).nullable(),
          }).refine((c) => c.rate === null || c.held === null, {
            error: 'a box is a rate or held, not both',
            path: ['held'],
          }),
        )
        .min(1)
        .max(CARD_LISTS.sheetBoxes),
    }),
    z.object({
      type: z.literal('teams'),
      target: z.number().nullable(),
      turnSeconds: int(CARD_BOUNDS.turnSecondsMin).nullable(),
      unit: z.enum(['points', 'cards']),
      turns: int(1),
      turnsLabel: text(CARD_TEXT.short),
      kinds: z.array(pointKind).min(1).max(CARD_LISTS.kinds),
      names: z.tuple([text(CARD_TEXT.short), text(CARD_TEXT.short)]).nullable(),
      bands: z.array(band).max(CARD_LISTS.bands).nullable(),
      twoPlayer: z
        .object({
          kinds: z.array(pointKind).min(1).max(CARD_LISTS.kinds),
          turnsLabel: text(CARD_TEXT.short),
          bands: z.array(band).max(CARD_LISTS.bands).nullable(),
        })
        .nullable(),
      sources: sources.min(1),
    }),
    z
      .object({
        type: z.literal('categories'),
        categories: z.array(text(CARD_TEXT.short)).min(2).max(CARD_LISTS.categories),
        minPlayers: int(1),
        maxPlayers: int(1).max(CARD_BOUNDS.countsMax),
        sources: sources.min(1),
      })
      .refine((c) => c.maxPlayers >= c.minPlayers, 'at most as few as at least'),
    z.object({
      type: z.literal('hands'),
      sides: z.tuple([text(CARD_TEXT.short), text(CARD_TEXT.short)]),
      seats: z
        .tuple([
          z.array(int(1).max(CARD_BOUNDS.countsMax)).max(CARD_BOUNDS.countsMax),
          z.array(int(1).max(CARD_BOUNDS.countsMax)).max(CARD_BOUNDS.countsMax),
        ])
        .refine(partnerships, 'two partnerships of two, seating players 1 to 4 once each')
        .nullable(),
      inputs: z.array(handInput).max(CARD_LISTS.inputs),
      rules: z.array(handRule).min(1).max(CARD_LISTS.handRules),
      counters: z
        .array(
          z.object({
            id: text(CARD_TEXT.id),
            label: text(CARD_TEXT.label),
            at: int(2),
            points: int(CARD_BOUNDS.ratePointsMin),
          }),
        )
        .max(CARD_LISTS.counters),
      target: z.number().nullable(),
      rounds: int(CARD_BOUNDS.roundsMin).nullable(),
      direction,
      sources: sources.min(1),
    }),
    z.object({ type: z.literal('none'), why: text(CARD_TEXT.text), sources }),
    z.object({ type: z.literal('needs-custom'), reason: text(CARD_TEXT.text), sources }),
  ]),
} as const;

type PointKindWords = { label: string; note: string };

const noteOf = (k: PointKindWords): [string, string][] => (k.note ? [['its note', k.note]] : []);

type Words = [string, string][];
type Card = Record<string, unknown>;

function setupWords(card: Card): Words {
  const words = (card.lines as { text: (string | { n: string } | { pick: string })[] }[]).map((l): [string, string] => [
    'a setup line',
    l.text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick)).join(''),
  ]);
  for (const fact of [card.starter, card.startingTeam] as ({ text: string } | undefined)[])
    if (fact) words.push(['who starts', fact.text]);
  if (card.teamNames) for (const name of card.teamNames as string[]) words.push(['a team name', name]);
  return words;
}

const howtoWords = (card: Card): Words =>
  (card.lines as { text: string; phase: string | null }[])
    .flatMap((l) => [
      ['a line', l.text],
      ['its phase', l.phase],
    ])
    .filter((w): w is [string, string] => w[1] !== null);

const kindWords = (kinds: PointKindWords[]): Words =>
  kinds.flatMap((k): Words => [['a kind of point', k.label], ...noteOf(k)]);

const bandWords = (bands: { name: string }[] | null): Words =>
  (bands ?? []).map((b): [string, string] => ['a rating', b.name]);

function teamsWords(card: Card): Words {
  const two = card.twoPlayer as {
    kinds: PointKindWords[];
    turnsLabel: string;
    bands: { name: string }[] | null;
  } | null;
  return [
    ['the turns label', card.turnsLabel as string],
    ...kindWords(card.kinds as PointKindWords[]),
    ...((card.names as string[] | null) ?? []).map((n): [string, string] => ['a team name', n]),
    ...bandWords(card.bands as { name: string }[] | null),
    ...(two
      ? [
          ['the two-player turns label', two.turnsLabel] as [string, string],
          ...kindWords(two.kinds),
          ...bandWords(two.bands),
        ]
      : []),
  ];
}

const handsWords = (card: Card): Words => [
  ...(card.sides as string[]).map((n): [string, string] => ['a side', n]),
  ...(card.inputs as { label: string }[]).map((i): [string, string] => ['an input', i.label]),
  ...(card.counters as { label: string }[]).map((c): [string, string] => ['a counter', c.label]),
];

/** A score pad's words, by the kind of pad it is. */
const CALCULATOR_WORDS: Partial<Record<string, (card: Card) => Words>> = {
  sheet: (card) => (card.categories as { label: string }[]).map((c) => ['a category', c.label]),
  teams: teamsWords,
  categories: (card) => (card.categories as string[]).map((c) => ['a category', c]),
  hands: handsWords,
  none: (card) => [['the reason', card.why as string]],
  'needs-custom': (card) => [['the reason', card.reason as string]],
};

/** Every piece of a card's own words, which a visitor's page draws as text. */
function wordsOf(kind: keyof typeof SHAPES, card: Card): Words {
  if (kind === 'setup') return setupWords(card);
  if (kind === 'scoring') return (card.rules as { text: string }[]).map((r) => ['a rule', r.text]);
  if (kind === 'howto') return howtoWords(card);
  return CALCULATOR_WORDS[card.type as string]?.(card) ?? [];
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
    const problem = textProblem(words, what, CARD_TEXT.text);
    if (problem) return { problem };
  }
  return { card };
}
