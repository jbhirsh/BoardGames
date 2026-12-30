// A game's cards (setup, scoring rules, calculator) drafted by Claude from its rulebook (#517),
// approved part by part. Every request lists the same five strict tools (the four parts' and the
// writing check), sharing one cached prefix.
//
// The card shapes in `game_cards.body`:
//
//     howto:      { lines: HowtoLineCard[] } (goal, turn, forgotten rules, first-game tip)
//     setup:      { counts: number[], levels: boolean, lines: SetupLineCard[] }, plus optional
//                 starter, teams, teamTimer, turnSeconds, teamNames and startingTeam
//     scoring:    { rules: RuleCard[] }
//     calculator: one of CalculatorCard
//
// Imports siblings by `.ts` names, as plain Node loads it.

import { CARD_BOUNDS } from '../../shared/cards.ts';
import { z } from 'zod';
import { isSpentLimit, onceMore } from './claude.ts';
import { BACKS_TIMEOUT_MS, claimsOf, keepBacked, unbackedIn, type Claim } from './cardBacks.ts';
import { COVERAGE_PROMPT_TOKENS, coverageBlock, tokensOf, uncitedSentences, type CitedPlace } from './cardCoverage.ts';
import { quoteAcross, quoteOf, sentencePages } from './cardSentences.ts';
import { normalCapitals } from './cardText.ts';
import { isTimedOut, type DraftReply, type WriteUpSource } from './writeUp.ts';
import { DraftRefused } from './writeUpRun.ts';
import { writingReport } from './writingCheck.ts';
import {
  DRAFT_KINDS,
  type CalculatorBody,
  type Drafted,
  type DraftKind,
  type Dropped,
  type SetupText,
  type Source,
} from './cardBodies.ts';
import { must } from '../../shared/must.ts';
import {
  parseCards,
  sourceShape,
  type HowtoAnswer,
  type Parsed,
  type ScoringAnswer,
  type SetupAnswer,
} from './cardShapes.ts';
import { CARD_SYSTEM, booksOf, cardBlocks, hasRulebook } from './cardPrompt.ts';
import { pagesOf } from './cardQuotes.ts';
import { howtoCard, scoringCard, setupCard } from './cardParts.ts';
import { calculatorCard } from './cardCalculator.ts';
import { CARD_TIMEOUT_MS, HOWTO_MAX, RULES_MAX } from './cardLimits.ts';
export { CARD_MODEL } from './cardLimits.ts';
export {
  CARD_SYSTEM,
  CARD_TOOLS,
  CHECK_TOOL,
  cardAnswerOf,
  hasRulebook,
  cardBlocks,
  cardPrompt,
  requestCards,
} from './cardPrompt.ts';
export { parseCards } from './cardShapes.ts';
export { pagesOf, sourceProblem, setupText, checkSources, playerCounts } from './cardQuotes.ts';
export { sourceFigures } from './cardCalculator.ts';

export { DRAFT_KINDS, type CalculatorBody, type Drafted, type DraftKind, type Dropped, type SetupText };

export { CARD_BOUNDS };

/**
 * Turns each cited sentence range in any `sources` list into its quote. A range off the page
 * gives '' and fails its check.
 */
function withQuotes<T>(value: T, books: readonly Map<number, string[]>[]): T {
  return fillQuotes(value, books) as T;
}

/** A source with its quote: the named sentences' words, on one page or two. */
function quoted(
  { book, page, endPage, first, last, quote }: z.infer<typeof sourceShape>,
  pages: ReadonlyMap<number, readonly string[]>,
): Source {
  // A source that names its own page as its end is a one-page source.
  if (endPage === page) return quoted({ book, page, first, last, quote }, pages);
  const at = { book, page, ...(endPage !== undefined && { endPage }) };
  if (first === undefined || last === undefined) return { ...at, quote };
  return {
    ...at,
    quote: endPage === undefined ? quoteOf(pages, page, first, last) : quoteAcross(pages, page, first, endPage, last),
  };
}

function fillQuotes(value: unknown, books: readonly Map<number, string[]>[]): unknown {
  if (Array.isArray(value)) return (value as unknown[]).map((item) => fillQuotes(item, books));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]): [string, unknown] => [
      key,
      key === 'sources' && Array.isArray(item)
        ? (item as z.infer<typeof sourceShape>[]).map((source) => quoted(source, books[source.book - 1] ?? new Map()))
        : fillQuotes(item, books),
    ]),
  );
}

/**
 * Claude's answer, read as untrusted input, as safe-to-store cards: plain short text, quotes
 * found on their pages. Failures go to `unsourced`; empty parts to `missing`.
 */
export function verifyCards(
  parsed: Exclude<Parsed, { refused: string }>,
  src: WriteUpSource,
  kinds: readonly DraftKind[],
): Drafted {
  const texts = booksOf(src);
  const books = texts.map(pagesOf);
  const answer = withQuotes(normalCapitals(parsed), texts.map(sentencePages));
  const unsourced: Dropped[] = [];
  const cards: Drafted['cards'] = {};
  const missing: DraftKind[] = [];
  // The setup card first: the scoring rules' counts are held to its counts.
  const setup = answer.setup ? setupCard(answer.setup, books, unsourced, src.players) : null;
  const counts = setup?.counts ?? null;
  const built = {
    setup: () => setup,
    scoring: () => answer.scoring && scoringCard(answer.scoring, books, unsourced, counts),
    howto: () => answer.howto && howtoCard(answer.howto, books, unsourced, counts),
    calculator: () => answer.calculator && calculatorCard(answer.calculator, books, unsourced),
  };
  for (const kind of kinds) {
    const card = built[kind]();
    if (card) Object.assign(cards, { [kind]: card });
    else missing.push(kind);
  }
  return { cards, unsourced, missing };
}

// ---------------------------------------------------------------------------
// Asking.

/** How the cards are asked for: Claude's reply for `src` and `kinds`, within `timeoutMs`. */
export type AskCards = (
  src: WriteUpSource,
  kinds: readonly DraftKind[],
  timeoutMs: number,
  draft?: string,
  coverage?: string,
) => Promise<DraftReply>;

/** The clock and the time Claude gets, each a seam for a test. */
export interface CardOptions {
  now?: () => number;
  /** The time all the requests together may take, retries included. */
  budgetMs?: number;
  /** The pass that has Claude say what each quote backs (cardBacks.ts); none, and no line is held to it. */
  askBacks?: AskBacks;
  /** Ask each part again with its first draft, to add what's missing; else the draft stands. */
  review?: boolean;
}

/** One request that has Claude say, for each claim, what its quote backs, within `timeoutMs`. */
export type AskBacks = (claims: readonly Claim[], timeoutMs: number) => Promise<DraftReply>;

const refusedAs = (
  code: DraftRefused['code'],
  status: DraftRefused['status'],
  message: string,
  line: string,
  extra?: { notice?: DraftRefused['notice']; cause?: unknown },
) => new DraftRefused(code, status, message, line, extra);

/** The options with the one deadline every request of this Generate shares. */
interface CardRun extends CardOptions {
  deadline: number;
}

/** Claude's reply, retried once at once if it failed for a moment, each other failure a refusal. */
async function askClaude(
  ask: AskCards,
  src: WriteUpSource,
  kinds: readonly DraftKind[],
  options: CardRun,
  { draft, coverage }: { draft?: string; coverage?: string | undefined } = {},
) {
  const now = options.now ?? Date.now;
  try {
    return await onceMore(() => ask(src, kinds, Math.max(0, options.deadline - now()), draft, coverage));
  } catch (err) {
    if (isSpentLimit(err)) {
      throw refusedAs(
        'SPEND_LIMIT',
        429,
        "Claude's spend cap is reached, so there are no drafts until it resets.",
        "No cards: Claude's spend cap is reached.",
        { notice: { message: 'cards: the Claude spend cap or credit is spent' } },
      );
    }
    if (isTimedOut(err)) {
      throw refusedAs(
        'MODEL_TIMEOUT',
        504,
        'Claude took too long to draft the cards. Try again.',
        'No cards: Claude took too long.',
      );
    }
    throw err;
  }
}

/**
 * The cards for `src` via `ask`, retrying Anthropic failures once within one budget. Throws
 * DraftRefused for no text, spent cap, refusal, timeout or bad answer; other errors pass.
 */
export async function cardsFrom(
  ask: AskCards,
  src: WriteUpSource,
  kinds: readonly DraftKind[],
  given: CardOptions = {},
): Promise<Drafted> {
  const options: CardRun = { ...given, deadline: (given.now ?? Date.now)() + (given.budgetMs ?? CARD_TIMEOUT_MS) };
  if (!hasRulebook(src)) {
    throw refusedAs(
      'NO_SOURCES',
      409,
      `${src.name} has no rulebook text to draft its cards from: find its rulebook first.`,
      'No cards: the game has no rulebook text.',
    );
  }
  // One request per part: together they can outgrow one answer (Castles of Burgundy hit max_tokens).
  // The first goes alone to cache the rulebook, readable once its response begins. It also stops
  // early on refusal or spent cap.
  const groups = kinds.map((k) => [k]);
  const ask1 = (group: DraftKind[]) => answerFor(ask, src, group, options);
  const drafts = [
    ...(await Promise.all(groups.slice(0, 1).map(ask1))),
    ...(await Promise.all(groups.slice(1).map(ask1))),
  ];
  // Every first draft is in before any review starts, so a review can be shown what no part's lines cite.
  const answers = options.review ? await reviewAll(ask, src, kinds, options, drafts) : drafts.map((d) => d.parsed);
  const parsed = Object.assign({}, ...answers) as Exclude<Parsed, { refused: string }>;
  const drafted = verifyCards(parsed, src, kinds);
  return options.askBacks ? backed(drafted, options.askBacks) : drafted;
}

/**
 * The draft without the lines whose quote states nothing they say (cardBacks.ts), what is left out listed
 * with the rest. Claude failing this pass keeps the draft as it is: the page check has passed every line.
 */
async function backed(drafted: Drafted, askBacks: AskBacks): Promise<Drafted> {
  const claims = claimsOf(drafted.cards);
  if (claims.length === 0) return drafted;
  let unbacked: Set<string>;
  try {
    unbacked = unbackedIn(await askBacks(claims, BACKS_TIMEOUT_MS), claims);
  } catch {
    return drafted;
  }
  const left = keepBacked(drafted.cards, unbacked, claims);
  return {
    cards: left.cards,
    unsourced: [...drafted.unsourced, ...left.dropped],
    missing: [...drafted.missing, ...left.missing],
  };
}

/** A part's first draft: the kinds it was for, Claude's text, and that text read. */
interface FirstDraft {
  kinds: readonly DraftKind[];
  text: string;
  parsed: Exclude<Parsed, { refused: string }>;
}

/** Claude's answer for `kinds`; a refusal, cut-off or non-card answer throws DraftRefused. */
async function answerFor(
  ask: AskCards,
  src: WriteUpSource,
  kinds: readonly DraftKind[],
  options: CardRun,
): Promise<FirstDraft> {
  const reply = await askClaude(ask, src, kinds, options);
  if (reply.stop === 'refusal') {
    throw refusedAs(
      'MODEL_REFUSED',
      502,
      `Claude declined to draft cards for ${src.name}. Try again.`,
      'No cards: Claude declined.',
      {
        notice: { message: 'cards: the model declined to draft', tags: { refusal_category: reply.refusal ?? 'none' } },
      },
    );
  }
  const parsed =
    reply.stop === 'end_turn' ? parseCards(reply.text, kinds) : { refused: `it stopped early (${reply.stop})` };
  if ('refused' in parsed) {
    throw refusedAs(
      'DRAFT_UNUSABLE',
      502,
      `Claude's cards for ${src.name} couldn't be used (${parsed.refused}). Draft again.`,
      `No cards: Claude's answer couldn't be used (${parsed.refused}).`,
      { cause: new Error(parsed.refused) },
    );
  }
  return { kinds, text: reply.text, parsed };
}

/** The part after Claude checks its draft and adds omissions; a bad second answer keeps the draft. */
async function reviewed(
  ask: AskCards,
  src: WriteUpSource,
  kinds: readonly DraftKind[],
  options: CardRun,
  {
    text,
    parsed,
    coverage,
  }: { text: string; parsed: Exclude<Parsed, { refused: string }>; coverage?: string | undefined },
): Promise<Exclude<Parsed, { refused: string }>> {
  try {
    const reply = await askClaude(ask, src, kinds, options, { draft: text, coverage });
    const again = reply.stop === 'end_turn' ? parseCards(reply.text, kinds) : null;
    return again && !('refused' in again) ? again : parsed;
  } catch {
    return parsed;
  }
}

/** Line limits and counts for parts shown what no line cites. */
const COVERED_PARTS = {
  howto: { name: 'HOWTO', max: HOWTO_MAX, lines: (a: HowtoAnswer) => a.lines.length },
  scoring: { name: 'SCORING', max: RULES_MAX, lines: (a: ScoringAnswer) => a.rules.length },
} as const;

/** Every place a line of `value` cites, found under any `sources` list. */
export function citedIn(value: unknown): CitedPlace[] {
  const found: CitedPlace[] = [];
  JSON.stringify(value, (key, item: unknown) => {
    if (key === 'sources' && Array.isArray(item)) found.push(...(item as CitedPlace[]));
    return item;
  });
  return found;
}

/**
 * Uncited sentences for How to play and Scoring; others can't be judged by it. Trimmed to the
 * prompt's room, none if rulebooks fill it.
 */
function coverageFor(
  src: WriteUpSource,
  kinds: readonly DraftKind[],
  drafts: readonly FirstDraft[],
): Map<DraftKind, string> {
  const texts = booksOf(src);
  const books = texts.map(sentencePages);
  const shared = cardBlocks(src, kinds)[0].length;
  const first = Object.assign({}, ...drafts.map((d) => d.parsed)) as Exclude<Parsed, { refused: string }>;
  const verified = verifyCards(first, src, kinds).cards;
  const entries = uncitedSentences(books, citedIn(verified));
  const covered = new Map<DraftKind, string>();
  for (const draft of drafts) {
    const [kind] = draft.kinds;
    if (kind !== 'howto' && kind !== 'scoring') continue;
    const part = COVERED_PARTS[kind];
    const answer = draft.parsed[kind];
    // What the review prompt holds without the list: the system text, the rulebooks, and the ask with the draft.
    const room =
      COVERAGE_PROMPT_TOKENS - tokensOf(CARD_SYSTEM.length + shared + cardBlocks(src, kinds, draft.text)[1].length);
    const block =
      answer && coverageBlock(entries, { name: part.name, max: part.max, lines: part.lines(answer as never) }, room);
    if (block) covered.set(kind, block);
  }
  return covered;
}

/** The parts whose lines can repeat one another's, in the order a repeat is kept: the earlier part keeps it. */
const REPEAT_ORDER = ['setup', 'scoring', 'howto'] as const;

/** A part's lines (its `lines`, or the scoring part's `rules`), each with the text and the sentences it cites. */
const linesOf = (part: unknown): { text: string; sources: z.infer<typeof sourceShape>[] }[] => {
  const body = part as { lines?: unknown[]; rules?: unknown[] } | undefined;
  return (body?.lines ?? body?.rules ?? []) as ReturnType<typeof linesOf>;
};

/**
 * The cited sentences as book.page.number. One crossing a page gives only its first there (page
 * length unknown) and 1 to `last` next.
 */
function citedSentences({ book, page, endPage, first = 1, last = 0 }: z.infer<typeof sourceShape>): string[] {
  const run = (on: number, from: number, to: number) =>
    Array.from({ length: Math.max(to - from + 1, 0) }, (_, i) => `${book}.${on}.${from + i}`);
  return endPage === undefined ? run(page, first, last) : [...run(page, first, first), ...run(endPage, 1, last)];
}

type Citer = { kind: DraftKind; text: string };

/** The lines of other parts that cite one of these sentences, each once. */
function earlierCiters(seen: ReadonlyMap<string, Citer[]>, keys: readonly string[], kind: DraftKind): Citer[] {
  const owners = new Map<string, Citer>();
  for (const key of keys) {
    for (const earlier of seen.get(key) ?? []) {
      if (earlier.kind !== kind) owners.set(`${earlier.kind}:${earlier.text}`, earlier);
    }
  }
  return [...owners.values()];
}

const repeatedNote = (lines: readonly string[]): string =>
  `Found by the code: lines of this part that cite a rulebook sentence that a line of an earlier part cites too. Where one only repeats the other's rule, remove it from this part (the earlier part keeps it); where it adds something of its own, keep it and leave the other alone.\n<repeated-citations>\n${lines.slice(0, 20).join('\n')}\n</repeated-citations>`;

/**
 * Lines citing a sentence an earlier part cites. Only the later part is told, so two reviews
 * can't both drop a rule. Not always repeats, so the review decides.
 */
export function repeatedCitations(parts: Partial<Record<DraftKind, unknown>>): Map<DraftKind, string> {
  const seen = new Map<string, Citer[]>();
  const found = new Map<DraftKind, string[]>();
  for (const kind of REPEAT_ORDER) {
    for (const line of linesOf(parts[kind])) {
      const keys = line.sources.flatMap(citedSentences);
      const notes = earlierCiters(seen, keys, kind).map(
        (earlier) =>
          `- "${line.text}" cites a sentence that this ${earlier.kind.toUpperCase()} line cites too: "${earlier.text}"`,
      );
      if (notes.length > 0) found.set(kind, [...(found.get(kind) ?? []), ...notes]);
      for (const key of keys) seen.set(key, [...(seen.get(key) ?? []), { kind, text: line.text }]);
    }
  }
  return new Map([...found].map(([kind, lines]) => [kind, repeatedNote(lines)]));
}

/** How many opening words two lines share to be listed as a likely set. */
const OPENING_WORDS = 3;

/** A line's first words, lower case, without bold marks or numbers: what lines of one set share. */
const openingOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/\*\*/g, '')
    .match(/\p{L}+/gu)
    ?.slice(0, OPENING_WORDS)
    .join(' ') ?? '';

/**
 * Lines of one part that open the same way, under the same counts, outcome, level, section and
 * turn phase. They are likely one set written as several lines. The review decides.
 */
export function siblingLines(part: unknown): string | undefined {
  const sets = new Map<string, string[]>();
  for (const line of linesOf(part)) {
    const fields = line as Record<string, unknown>;
    // A forgotten rule's phase is only its topic, so it keeps no lines apart.
    const names =
      fields.section === 'forget'
        ? ['counts', 'outcome', 'level', 'section']
        : ['counts', 'outcome', 'level', 'section', 'phase'];
    const apart = names.map((field) => fields[field] ?? null);
    const key = JSON.stringify([...apart, openingOf(line.text)]);
    sets.set(key, [...(sets.get(key) ?? []), line.text]);
  }
  const found = [...sets.values()]
    .filter((lines) => lines.length > 1)
    .map((lines) => lines.map((text) => `- ${text}`).join('\n'));
  return found.length === 0
    ? undefined
    : `Found by the code: sets of lines in this part that open with the same words. Where a set is one rule or one list of cases, write it as one line, as ONE LINE FOR ONE SET says, citing what its lines cited; where its lines are different rules, leave them.\n<same-opening>\n${found.slice(0, 12).join('\n\n')}\n</same-opening>`;
}

/** A line with no list past this many sentences or characters reads as a paragraph. */
const PARAGRAPH_SENTENCES = 2;
const PARAGRAPH_CHARS = 130;

/** Lines of one part written as paragraphs, for the review to lay out. */
export function paragraphLines(part: unknown): string | undefined {
  const long = linesOf(part)
    .map((line) => line.text)
    .filter(
      (text) =>
        !text.includes('\n') &&
        (text.length > PARAGRAPH_CHARS || (text.match(/[.!?](\s|$)/g)?.length ?? 0) > PARAGRAPH_SENTENCES),
    );
  return long.length === 0
    ? undefined
    : `Found by the code: lines written as paragraphs. Lay each out as LAY IT OUT says, or split it into short lines.\n<paragraphs>\n${long.map((text) => `- ${text}`).join('\n')}\n</paragraphs>`;
}

/** What the writing check finds in a part's first draft, for its review; nothing when every sentence is short enough. */
function writingFor(part: unknown): string | undefined {
  const { starter = [], startingTeam = [] } = (part ?? {}) as Partial<Pick<SetupAnswer, 'starter' | 'startingTeam'>>;
  const found = writingReport([...linesOf(part), ...starter, ...startingTeam].map((line) => line.text));
  return found === ''
    ? undefined
    : `Found by the code: lines of this draft with a sentence over the writing limits. Rewrite each one inside them, as WRITING and LISTS say, with every number, condition and exception kept.\n<long-lines>\n${found}\n</long-lines>`;
}

/** Other parts' lines, shown to a review so repeats across parts don't pass unseen. */
function othersFor(kind: DraftKind | undefined, drafts: readonly FirstDraft[]): string | undefined {
  const lines = drafts.flatMap((d) => {
    const [other] = d.kinds as [DraftKind];
    if (other === kind) return [];
    const part = d.parsed[other] as unknown as { lines?: { text: string }[]; rules?: { text: string }[] };
    // A calculator holds neither lines nor rules, so it adds nothing.
    const texts = (part.lines ?? part.rules ?? []).map((line) => `- ${line.text}`);
    return texts.length === 0 ? [] : [`${other.toUpperCase()}:`, ...texts];
  });
  return lines.length === 0
    ? undefined
    : `The card's other parts, already drafted. A line of this part that only says what one of these lines says is removed from this part, unless it fits here better and is removed from there:\n<other-parts>\n${lines.join('\n')}\n</other-parts>`;
}

/** Each draft after review; How to play and Scoring also see what no line cites. */
async function reviewAll(
  ask: AskCards,
  src: WriteUpSource,
  kinds: readonly DraftKind[],
  options: CardRun,
  drafts: readonly FirstDraft[],
): Promise<Exclude<Parsed, { refused: string }>[]> {
  // The list is an add-on: whatever fails in building it leaves the reviews as they were.
  let covered = new Map<DraftKind, string>();
  try {
    covered = coverageFor(src, kinds, drafts);
  } catch {
    // The plain reviews.
  }
  const review = (d: FirstDraft, others?: string, text = d.text, parsed = d.parsed) => {
    const [kind] = d.kinds as [DraftKind];
    const extra = [
      covered.get(kind),
      others,
      siblingLines(d.parsed[kind]),
      paragraphLines(d.parsed[kind]),
      writingFor(d.parsed[kind]),
    ].filter((part) => part !== undefined);
    return reviewed(ask, src, d.kinds, options, { text, parsed, coverage: extra.join('\n\n') || undefined });
  };
  const bodies = (parts: readonly Exclude<Parsed, { refused: string }>[]) =>
    Object.assign({}, ...parts) as Partial<Record<DraftKind, unknown>>;
  const repeats = repeatedCitations(bodies(drafts.map((d) => d.parsed)));
  // How to play goes last, seeing the others reviewed. Side by side, two reviews could each
  // drop a repeated rule from both cards.
  const lastIndex = drafts.findIndex((d) => d.kinds[0] === 'howto');
  const reviews = await Promise.all(
    drafts.map((d, i) =>
      i === lastIndex
        ? Promise.resolve(null)
        : review(d, d.kinds[0] === 'scoring' ? repeats.get('scoring') : undefined),
    ),
  );
  if (lastIndex === -1) return reviews as Exclude<Parsed, { refused: string }>[];
  const settled = drafts.map((d, i) => ({ ...d, parsed: reviews[i] ?? d.parsed }));
  const howtoRepeats = repeatedCitations(bodies(reviews.map((r, i) => r ?? must(drafts[i]).parsed))).get('howto');
  reviews[lastIndex] = await review(
    must(drafts[lastIndex]),
    [othersFor('howto', settled), howtoRepeats].filter((part) => part !== undefined).join('\n\n') || undefined,
  );
  return reviews as Exclude<Parsed, { refused: string }>[];
}
