// Does a card line's quote back it (#517)? One Claude Sonnet request per Generate, with no
// rulebook, asks what specific part each quote states. Unbacked lines and empty parts go.
//
// Fails open: an unreadable answer or omitted id keeps the line, as the page check passed it.
// Imports only writeUp.ts and cardBodies.ts types.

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
import { must } from '../../shared/must.ts';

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

/** The setup card's sentences beside its steps. */
const FACTS = ['starter', 'startingTeam'] as const;

/**
 * Every cited quote of the drafted lines, categories and kinds, each asked alone. A calculator's
 * own sources are held to figures instead (cardDraft.ts). Hands rules aren't asked: they're JSON
 * that no quote's words echo.
 */
export function claimsOf(cards: Drafted['cards']): Claim[] {
  const claims: Claim[] = [];
  for (const l of cards.setup?.lines ?? []) claims.push(...claimsFor('setup', `setup:${l.id}`, spoken(l), l.sources));
  for (const fact of FACTS) {
    const f = cards.setup?.[fact];
    if (f) claims.push(...claimsFor('setup', `setup:${fact}`, f.text, f.sources));
  }
  for (const r of cards.scoring?.rules ?? [])
    claims.push(...claimsFor('scoring', `scoring:${r.id}`, plain(r.text), r.sources));
  for (const l of cards.howto?.lines ?? [])
    claims.push(...claimsFor('howto', `howto:${l.id}`, plain(l.text), l.sources));
  claims.push(...calculatorClaims(cards.calculator));
  return claims;
}

function calculatorClaims(calc: Drafted['cards']['calculator']): Claim[] {
  if (calc?.type === 'sheet')
    return calc.categories.flatMap((c) => {
      const rate = c.rate ? `${c.rate.count} for ${c.rate.points} points` : c.held ? `held ${c.held}` : 'typed in';
      return claimsFor('calculator', `calc:${c.id}`, `${c.label}: ${rate}`, c.sources);
    });
  if (calc?.type === 'teams')
    return calc.kinds.flatMap((k) =>
      claimsFor('calculator', `calc:${k.id}`, k.note ? `${k.label}: ${k.note}` : k.label, k.sources),
    );
  return [];
}

/**
 * The kept lines of `list`: unbacked sources go alone, and a line losing all goes (owner's
 * sourceless lines stay). Renumbered with `prefix`.
 */
const kept = <T extends { id: string; sources: Source[] }>(
  list: readonly T[],
  claim: string,
  unbacked: ReadonlySet<string>,
  prefix: string,
) =>
  list
    .map((x) => ({ ...x, sources: x.sources.filter((_, i) => !unbacked.has(`${claim}:${x.id}#${i}`)) }))
    .filter((x, i) => x.sources.length > 0 || must(list[i]).sources.length === 0)
    .map((x, i) => ({ ...x, id: `${prefix}${i + 1}` }));

type Setup = NonNullable<Drafted['cards']['setup']>;

/** The setup part without its unbacked lines and facts, or null when no line is left. */
function setupKept(card: Setup, unbacked: ReadonlySet<string>): Setup | null {
  const lines = kept(card.lines, 'setup', unbacked, 's');
  if (lines.length === 0) return null;
  const setup = { ...card, levels: lines.some((l) => l.level !== null), lines };
  for (const fact of FACTS) {
    const f = setup[fact];
    if (!f) continue;
    const sources = f.sources.filter((_, i) => !unbacked.has(`setup:${fact}#${i}`));
    if (sources.length > 0) setup[fact] = { ...f, sources };
    else Reflect.deleteProperty(setup, fact);
  }
  return setup;
}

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
 * The parts without `unbacked` quotes or sourceless lines. Empty parts go (listed in
 * `missing`); a team game with no kind regains the plain one.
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
    .map((cs) => ({ kind: must(cs[0]).kind, text: must(cs[0]).text, reason: UNBACKED }));
  const out: Drafted['cards'] = {};
  const missing: DraftKind[] = [];
  /** Keeps what is left of a drafted part, or lists it as gone. */
  const keep = <K extends DraftKind>(kind: K, left: Drafted['cards'][K] | null) => {
    if (left) out[kind] = left;
    else missing.push(kind);
  };
  if (cards.setup) keep('setup', setupKept(cards.setup, unbacked));
  if (cards.scoring) {
    const rules = kept(cards.scoring.rules, 'scoring', unbacked, 'r');
    keep('scoring', rules.length > 0 ? { rules } : null);
  }
  if (cards.howto) {
    const lines = kept(cards.howto.lines, 'howto', unbacked, 'h');
    keep('howto', lines.length > 0 ? { lines } : null);
  }
  if (cards.calculator) keep('calculator', calculatorKept(cards.calculator, unbacked));
  return { cards: out, dropped, missing };
}

// ---------------------------------------------------------------------------
// Asking.

/** How long the pass may take, after the draft's own budget (cardDraft.ts's CARD_TIMEOUT_MS). */
export const BACKS_TIMEOUT_MS = 30_000;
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
 * Whether the line is mostly its quote's words, so backs itself whatever Claude said. It once
 * left a verbatim line blank.
 */
function echoes(claim: Claim): boolean {
  const words = contentWords(claim.text);
  const quote = new Set(contentWords(claim.quote));
  return words.length > 0 && words.filter((w) => quote.has(w)).length >= ECHO * words.length;
}

const answerShape = z.object({ items: z.array(z.object({ id: z.string(), backs: z.string() })) });

/**
 * The ids saying nothing, bar echoing lines; none for an early stop or wrong items. Throws on
 * non-JSON, and cardDraft.ts keeps the draft.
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
