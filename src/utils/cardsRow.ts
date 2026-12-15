// What the edit sheet's "Setup and score" row and the review sheet say of a
// game's cards (#517), from the parts as the owner has them. Pure.
import {
  CARD_KINDS,
  type CalculatorJson,
  type CardKind,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';

/** One saved part, as these helpers need it. */
export interface PartView {
  kind: CardKind;
  status: 'draft' | 'approved';
  card: SetupCardJson | ScoringJson | CalculatorJson | null;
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
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a part holds, in a few words (a readable part: a card the page can't read has none). */
export function partSummary(kind: CardKind, card: NonNullable<PartView['card']>): string {
  if (kind === 'setup') return plural((card as SetupCardJson).lines.length, 'step');
  if (kind === 'scoring') return plural((card as ScoringJson).rules.length, 'rule');
  const calc = card as CalculatorJson;
  switch (calc.type) {
    case 'scoreboard':
      return 'Scoreboard, a total over rounds';
    case 'sheet':
      return `Score sheet, ${plural(calc.categories.length, 'category', 'categories')}`;
    case 'teams':
      return 'Two teams, a turn at a time';
    case 'none':
      return 'No calculator, rules card only';
    case 'needs-custom':
      return 'Needs a custom calculator';
  }
}

/** How a part stands in the review sheet: its colour, the mark before its words and the words. */
export interface PartStatus {
  tone: 'plain' | 'ok' | 'warn';
  mark: 'check' | 'alert' | 'diamond' | null;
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
  if (kind === 'calculator')
    return (part.card as CalculatorJson).type === 'needs-custom'
      ? { tone: 'plain', mark: 'diamond', text: summary }
      : { tone: 'plain', mark: null, text: `${approved ? 'Approved: ' : ''}${summary}` };
  if (left > 0)
    return {
      tone: 'warn',
      mark: 'alert',
      text: `${approved ? 'Approved: ' : 'Written: '}${summary}, ${plural(left, 'quote')} not found`,
    };
  return {
    tone: 'ok',
    mark: 'check',
    text: approved ? `Approved: ${summary}` : `Written: ${summary}, all quotes found`,
  };
}

/** What a scoreboard card sets, one fact a line, for its preview. */
export function scoreboardFacts(card: Extract<CalculatorJson, { type: 'scoreboard' }>): string[] {
  const facts = [
    card.rounds !== null
      ? `Ends after ${plural(card.rounds, 'round')}`
      : card.target !== null
        ? `Ends at ${card.target}`
        : 'Has no end of its own',
    card.direction === 'low' ? 'The lowest total wins' : 'The highest total wins',
  ];
  if (card.start !== 0) facts.push(`Everyone starts at ${card.start}`);
  if (card.negatives) facts.push('A round can score below zero');
  return facts;
}
