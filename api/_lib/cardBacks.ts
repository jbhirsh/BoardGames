// Does a card line's quote back what the line says? (#517) The quote check proves the words are on the
// rulebook's page; this one proves they are about the line. One cheap Claude Haiku request per Generate,
// with no rulebook in it, only each line beside its own quote, asks which specific part of the line the
// quote states (a number, a condition, an action). A quote that backs nothing specific (a real sentence
// about another rule, a heading, filler) leaves its line out, and a part left with no line is left out.
//
//   - claimsOf() lists every cited line of the drafted parts, each with an id; keepBacked() leaves out
//     the ids the answer names and renumbers what is left.
//   - The pass fails open: an answer that can't be read, or an id it leaves out, keeps the line (the
//     page check has already passed it), so a hiccup never costs the owner a draft.
//   - A line citing several quotes is asked about each: a quote that backs nothing goes alone, and the
//     line goes when none of its quotes backs it.
//   - A calculator's sources (a scoreboard's, a team game's) are not asked about: it is cited for its
//     figures, which cardDraft.ts holds to its quote, nor are a hands calculator's rules (JSON, not
//     words). Its own parts (a category, a kind) are.
// Imports only writeUp.ts of its siblings, and the types of cardBodies.ts.

import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type {
  CalculatorBody,
  Drafted,
  DraftKind,
  Dropped,
  PlainPointKind,
  SetupLineCard,
  Source,
} from './cardBodies.ts';
import { replyOf, WRITE_UP_MODEL, type DraftReply } from './writeUp.ts';

/** The reason a line leaves the draft when its quote states nothing the line says. */
export const UNBACKED = 'its quote does not state anything the line says';

/** One quote cited for a line, with what the line says: a line citing three quotes makes three claims. */
export interface Claim {
  /** The claim's own id: the line's, then the quote's place in its sources. */
  id: string;
  /** The line's id, as the stored parts name it (`setup:s1`). */
  line: string;
  /** The part of the card the line is in. */
  kind: DraftKind;
  /** What the line says, as plain words. */
  text: string;
  quote: string;
}

/** The one plain kind of point a team turn brings when the rulebook names no kinds: no source. */
export const PLAIN_POINT_KIND: PlainPointKind = {
  id: 'points',
  label: 'Points',
  note: '1 point each',
  points: 1,
  to: 'self',
  sources: [],
};

const plain = (text: string) => text.replaceAll('**', '');
const spoken = (line: SetupLineCard) => line.text.map((p) => (typeof p === 'string' ? p : p.n)).join('');

/** The claims of one line: one for each quote it cites. */
const claimsFor = (kind: DraftKind, line: string, text: string, sources: readonly Source[]): Claim[] =>
  sources.map((s, i) => ({ id: `${line}#${i}`, line, kind, text, quote: s.quote }));

/** Every cited quote of the drafted parts' lines, each with an id. */
export function claimsOf(cards: Drafted['cards']): Claim[] {
  const claims: Claim[] = [];
  for (const l of cards.setup?.lines ?? []) claims.push(...claimsFor('setup', `setup:${l.id}`, spoken(l), l.sources));
  for (const r of cards.scoring?.rules ?? [])
    claims.push(...claimsFor('scoring', `scoring:${r.id}`, plain(r.text), r.sources));
  for (const l of cards.howto?.lines ?? [])
    claims.push(...claimsFor('howto', `howto:${l.id}`, plain(l.text), l.sources));
  const calc = cards.calculator;
  if (calc?.type === 'sheet') {
    for (const c of calc.categories) {
      const rate = c.rate ? `${c.rate.count} for ${c.rate.points} points` : c.held ? `held ${c.held}` : 'typed in';
      claims.push(...claimsFor('calculator', `calc:${c.id}`, `${c.label}: ${rate}`, c.sources));
    }
  } else if (calc?.type === 'teams') {
    // The sources of a scoreboard, teams or hands calculator are held to its figures instead
    // (cardDraft.ts), and a hands rule is JSON no quote's words can echo: neither is asked about.
    for (const k of calc.kinds)
      claims.push(...claimsFor('calculator', `calc:${k.id}`, `${k.label}: ${k.note}`, k.sources));
  }
  return claims;
}

/**
 * The lines of `list` kept: a source whose claim is unbacked goes alone, and a line whose every
 * source goes leaves (a line with none, the owner's, stays). Numbered again from 1 with `prefix`.
 */
const kept = <T extends { id: string; sources: Source[] }>(
  list: readonly T[],
  claim: string,
  unbacked: ReadonlySet<string>,
  prefix: string,
) =>
  list
    .map((x) => ({ ...x, sources: x.sources.filter((_, i) => !unbacked.has(`${claim}:${x.id}#${i}`)) }))
    .filter((x, i) => x.sources.length > 0 || list[i].sources.length === 0)
    .map((x, i) => ({ ...x, id: `${prefix}${i + 1}` }));

/** The calculator without its unbacked claims, or null when what is left backs nothing. */
function calculatorKept(calc: CalculatorBody, unbacked: ReadonlySet<string>): CalculatorBody | null {
  if (calc.type === 'sheet') {
    const categories = kept(calc.categories, 'calc', unbacked, 'c');
    return categories.length > 0 ? { ...calc, categories } : null;
  }
  if (calc.type === 'teams') {
    const sourced = kept(calc.kinds, 'calc', unbacked, 'k');
    return { ...calc, kinds: sourced.length > 0 ? sourced : [PLAIN_POINT_KIND] };
  }
  return calc;
}

/**
 * The parts without the quotes whose claim id is in `unbacked`, and without the lines left with
 * none. A part left with no line, a sheet with no
 * category, is gone
 * (and in `missing`); a team game left with no kind has the one plain kind again.
 */
export function keepBacked(
  cards: Drafted['cards'],
  unbacked: ReadonlySet<string>,
  claims: readonly Claim[],
): { cards: Drafted['cards']; dropped: Dropped[]; missing: DraftKind[] } {
  const lines = new Map<string, Claim[]>();
  for (const c of claims) lines.set(c.line, [...(lines.get(c.line) ?? []), c]);
  const dropped: Dropped[] = [...lines.values()]
    .filter((cs) => cs.every((c) => unbacked.has(c.id)))
    .map((cs) => ({ kind: cs[0].kind, text: cs[0].text, reason: UNBACKED }));
  const out: Drafted['cards'] = {};
  const gone = (kind: DraftKind) => missing.push(kind);
  const missing: DraftKind[] = [];
  if (cards.setup) {
    const lines = kept(cards.setup.lines, 'setup', unbacked, 's');
    if (lines.length > 0) out.setup = { ...cards.setup, levels: lines.some((l) => l.level !== null), lines };
    else gone('setup');
  }
  if (cards.scoring) {
    const rules = kept(cards.scoring.rules, 'scoring', unbacked, 'r');
    if (rules.length > 0) out.scoring = { rules };
    else gone('scoring');
  }
  if (cards.howto) {
    const lines = kept(cards.howto.lines, 'howto', unbacked, 'h');
    if (lines.length > 0) out.howto = { lines };
    else gone('howto');
  }
  const calc = cards.calculator;
  if (calc) {
    const left = calculatorKept(calc, unbacked);
    if (left) out.calculator = left;
    else gone('calculator');
  }
  return { cards: out, dropped, missing };
}

// ---------------------------------------------------------------------------
// Asking.

/** How long the pass may take: after the draft's own 40 s, inside the function's 60 s. */
export const BACKS_TIMEOUT_MS = 12_000;
const BACKS_MAX_TOKENS = 8192;

const BACKS_SYSTEM =
  'You check that a rulebook quote backs the line of a game card it is cited for. Each item has an id, the line, and the quote. ' +
  'For every item answer its id and "backs": at most six words of the line, copied from it, that the quote itself states: a specific number, condition or action. ' +
  'A line that says what its quote says, in the same or other words, is backed: copy a few of its words. ' +
  'Answer an empty string only when the quote says nothing the line says: it is about another rule or another number, a heading, a general description of the game, or filler. ' +
  'Use only the quote: never what you know of the game, and never the rest of the rulebook.';

/** The schema of the answer: each item's id and what its quote backs. */
export const BACKS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { id: { type: 'string' }, backs: { type: 'string' } },
        required: ['id', 'backs'],
      },
    },
  },
  required: ['items'],
} as const;

/** One request on `client`, timing out after `timeoutMs` (rounded down to a whole millisecond). */
export async function requestBacks(
  client: Anthropic,
  claims: readonly Claim[],
  { timeoutMs }: { timeoutMs: number },
): Promise<DraftReply> {
  const response = await client.messages.create(
    {
      model: WRITE_UP_MODEL,
      max_tokens: BACKS_MAX_TOKENS,
      system: BACKS_SYSTEM,
      // A short judgement for each line: thinking would cost ten times the answer.
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: BACKS_SCHEMA } },
      messages: [{ role: 'user', content: JSON.stringify(claims.map(({ id, text, quote }) => ({ id, text, quote }))) }],
    },
    { timeout: Math.floor(timeoutMs) },
  );
  return replyOf(response);
}

/** The words of `text` that carry its meaning: four letters or more, with a plural, "-ed" or "-ing" taken off. */
const contentWords = (text: string): string[] =>
  Array.from(text.toLowerCase().matchAll(/[a-z]{4,}/g), (m) => m[0].replace(/(?:ing|ed|s)$/, ''));

/** The share of a line's words that its quote has too, from which a line counts as its quote's echo. */
const ECHO = 0.6;

/**
 * Whether the line is mostly the quote's own words: a line that restates its quote backs itself,
 * whatever a quick answer of Claude's said (it has once left a verbatim line blank). A line with no
 * word of four letters has none to echo.
 */
function echoes(claim: Claim): boolean {
  const words = contentWords(claim.text);
  const quote = new Set(contentWords(claim.quote));
  return words.length > 0 && words.filter((w) => quote.has(w)).length >= ECHO * words.length;
}

const answerShape = z.object({ items: z.array(z.object({ id: z.string(), backs: z.string() })) });

/**
 * The ids the answer says back nothing, bar a line that echoes its quote; none for an answer that stopped
 * early or isn't the items asked about. Throws for text that is not JSON, which cardDraft.ts's
 * pass answers by keeping the draft.
 */
export function unbackedIn(reply: DraftReply, claims: readonly Claim[]): Set<string> {
  if (reply.stop !== 'end_turn') return new Set();
  const parsed = answerShape.safeParse(JSON.parse(reply.text));
  if (!parsed.success) return new Set();
  const asked = new Map(claims.map((c) => [c.id, c]));
  return new Set(
    parsed.data.items
      .filter((i) => i.backs.trim() === '' && asked.has(i.id) && !echoes(asked.get(i.id) as Claim))
      .map((i) => i.id),
  );
}
