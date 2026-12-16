// What the edit sheet's "Setup and score" row and the review sheet say of a
// game's cards (#517), from the parts as the owner has them. Pure.
import {
  CARD_KINDS,
  type CalculatorJson,
  type PlayableCalculator,
  type CardKind,
  type HowtoJson,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';
import { rateNote } from './generatedPads';

/** One saved part, as these helpers need it. */
export interface PartView {
  kind: CardKind;
  status: 'draft' | 'approved';
  card: SetupCardJson | ScoringJson | CalculatorJson | HowtoJson | null;
}

/** Where the row stands: nothing drafted, a draft waiting, all that exists approved, or a game that needs a calculator written. */
export type RowState = 'none' | 'draft' | 'approved' | 'custom';

/** The calculator, if the game needs a custom one (a draft or an approved card says so). */
export function customOf(parts: readonly PartView[]): Extract<CalculatorJson, { type: 'needs-custom' }> | null {
  const card = parts.find((p) => p.kind === 'calculator')?.card;
  return card && 'type' in card && card.type === 'needs-custom'
    ? (card as Extract<CalculatorJson, { type: 'needs-custom' }>)
    : null;
}

/**
 * A draft waiting is what the owner must act on, so it comes first; then a
 * game that needs a custom calculator (its row opens an issue); then
 * approved; then nothing.
 */
export function rowState(parts: readonly PartView[]): RowState {
  if (parts.some((p) => p.status === 'draft')) return 'draft';
  if (customOf(parts)) return 'custom';
  return parts.length > 0 ? 'approved' : 'none';
}

/**
 * The parts with no card at all (nothing was sourced for them, or the owner
 * discarded them): what Generate can still ask Claude for without replacing
 * a draft the owner is reviewing or touching an approved part.
 */
export function missingKinds(parts: readonly PartView[]): CardKind[] {
  return CARD_KINDS.filter((kind) => !parts.some((p) => p.kind === kind));
}

/** The part's name as the app calls it. */
export const PART_NAMES: Record<CardKind, string> = {
  setup: 'Setup',
  scoring: 'Scoring Rules',
  calculator: 'Score Calculator',
  howto: 'How to play',
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a part holds, in a few words (a readable part: a card the page can't read has none). */
export function partSummary(kind: CardKind, card: NonNullable<PartView['card']>): string {
  if (kind === 'setup') return plural((card as SetupCardJson).lines.length, 'step');
  if (kind === 'scoring') return plural((card as ScoringJson).rules.length, 'rule');
  if (kind === 'howto') return plural((card as HowtoJson).lines.length, 'line');
  const calc = card as CalculatorJson;
  switch (calc.type) {
    case 'scoreboard':
      return 'Scoreboard';
    case 'sheet':
      return 'Score sheet';
    case 'teams':
      return 'Two teams';
    case 'categories':
      return 'Categories to win';
    case 'hands':
      return 'Scored by the hand';
    case 'none':
      return 'No calculator';
    case 'needs-custom':
      return 'Needs a custom calculator';
  }
}

/** How a part stands in the review sheet: its colour, the mark before its words and the words. */
export interface PartStatus {
  tone: 'plain' | 'ok' | 'warn';
  mark: 'check' | 'alert' | 'diamond' | 'dot' | null;
  text: string;
}

/**
 * The line under a part's name in the review sheet, folded: whether the part
 * was written (a part with no card, or one the page can't read, was not), how
 * much is in it and how many lines were dropped for a quote not found on its
 * page (`left`, known only for the run that drafted them: a stored line has
 * always been checked). A game that needs a custom calculator says so, in
 * the same line.
 */
export function partStatus(kind: CardKind, part: PartView | undefined, left: number): PartStatus {
  if (!part) return { tone: 'warn', mark: 'alert', text: 'Not written' };
  if (!part.card) return { tone: 'warn', mark: 'alert', text: 'Not written: unreadable, discard it' };
  const summary = partSummary(kind, part.card);
  const approved = part.status === 'approved';
  const label = approved ? 'Approved' : 'Draft';
  // A draft waits for the owner (amber dot); an approved part is done (green check).
  const state = approved ? ({ tone: 'ok', mark: 'check' } as const) : ({ tone: 'warn', mark: 'dot' } as const);
  if (kind === 'calculator') {
    const type = (part.card as CalculatorJson).type;
    if (type === 'needs-custom') return { tone: 'plain', mark: 'diamond', text: summary };
    return { ...state, text: `${label}: ${summary}` };
  }
  if (left > 0)
    return { tone: 'warn', mark: 'alert', text: `${label}: ${summary}, ${plural(left, 'quote')} not found` };
  return { ...state, text: `${label}: ${summary}` };
}

/** One value a calculator is given: what it is, where it comes from, and the rulebook page that says so. */
export interface CalcInput {
  text: string;
  /** Whether the scoring rules give the value, or the players type it. */
  fromRules: boolean;
  /** A line under it where the rulebook's words don't say it all: a rate worked out, or who types it. */
  note: string | null;
  /** The page the rulebook says it on, for a value the card holds. */
  page: number | null;
  /** The rulebook's own words for it, as the card holds them. */
  quote: string | null;
}

const FROM_RULES = 'From the scoring rules';
const TYPED = 'Typed in by the players';

/** A value the rules give, with the rulebook's words for it; with none (a score sheet's winner), the note says it is the rules'. */
const given = (text: string, page: number | null, quote: string | null, note: string | null = null): CalcInput => ({
  text,
  fromRules: true,
  note: note ?? (quote === null ? FROM_RULES : null),
  page,
  quote,
});
const typed = (text: string): CalcInput => ({ text, fromRules: false, note: TYPED, page: null, quote: null });

/**
 * What a playable calculator is given, a line each, for the review sheet's
 * Inputs: the values the card holds from the scoring rules (a scoreboard's
 * end, who wins and start, a score sheet's categories, a team game's turn)
 * and what the players type in, so the owner sees what is worked out and what
 * is left to the table.
 */
export function calculatorInputs(card: PlayableCalculator, seats?: { min: number; max: number }): CalcInput[] {
  // The seats a scoreboard or a score sheet offers: the setup card's counts, else two to six (data/gameCards.ts seatsOf).
  const players: CalcInput = {
    text: `Number of players, ${seats ? `${seats.min} to ${seats.max}` : '2 to 6'}`,
    fromRules: false,
    note: seats
      ? 'Chosen by the players, within the setup card’s counts'
      : 'Chosen by the players; no setup card, so 2 to 6',
    page: null,
    quote: null,
  };
  if (card.type === 'scoreboard') {
    const { page, quote } = card.source;
    return [
      given(
        card.rounds !== null
          ? `Ends after ${plural(card.rounds, 'round')}`
          : card.targetByCount !== null
            ? `Ends at ${card.targetByCount.map((t) => `${t.target} with ${plural(t.players, 'player')}`).join(', ')}`
            : card.target !== null
              ? `Ends at ${card.target}`
              : 'Has no end of its own',
        page,
        quote,
      ),
      given(card.direction === 'low' ? 'The lowest total wins' : 'The highest total wins', page, quote),
      given(`Everyone starts at ${card.start}`, page, quote),
      given(card.negatives ? 'A round can score below zero' : 'A round cannot score below zero', page, quote),
      players,
      typed('Players’ names'),
      typed('Each player’s score, every round'),
    ];
  }
  if (card.type === 'categories')
    return [
      given(`Win by one card from each of ${card.categories.join(', ')}`, card.source.page, card.source.quote),
      given(`${card.minPlayers} to ${card.maxPlayers} players`, card.source.page, card.source.quote),
      typed('Players’ names'),
      typed('The categories each player has won a card from'),
    ];
  if (card.type === 'hands')
    return [
      ...card.inputs.map((i) => typed(i.label)),
      ...card.rules.map((r) => given(`Rule ${r.id}`, r.page, r.quote, r.quote === null ? 'The pad’s own' : null)),
      ...card.counters.map((c) => given(`${c.label}: at ${c.at}, ${c.points} points`, null, null)),
      players,
      typed('Players’ names'),
    ];
  if (card.type === 'sheet')
    return [
      ...card.categories.map((c): CalcInput =>
        c.rate
          ? given(c.label, c.page, c.quote, rateNote({ ...c, rate: c.rate }))
          : c.held !== null
            ? given(c.label, c.page, c.quote, `${c.held} ${c.held === 1 ? 'pt' : 'pts'} to the player who holds it`)
            : { text: c.label, fromRules: false, note: TYPED, page: c.page, quote: c.quote },
      ),
      given(card.direction === 'low' ? 'The lowest total wins' : 'The highest total wins', null, null),
      players,
      typed('Players’ names'),
    ];
  return [
    card.turnSeconds === null
      ? {
          text: 'A turn lasts a minute',
          fromRules: false,
          note: 'Not in the scoring rules, so a minute',
          page: null,
          quote: null,
        }
      : given(`A turn lasts ${plural(card.turnSeconds, 'second')}`, card.source.page, card.source.quote),
    ...card.kinds.map((k) =>
      k.page === null ? typed(`${k.label}: ${k.note}`) : given(`${k.label}: ${k.note}`, k.page, k.quote),
    ),
    typed('Teams’ names'),
    typed('Points each turn'),
  ];
}
