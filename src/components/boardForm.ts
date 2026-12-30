// The scoreboard pad's round form (ScoreboardPad.tsx): its draft, what it scores and its fields.
import type { CalculatorJson } from '../data/gameCards';
import type { RoundPick } from '../data/sheetPads';
import { WENT_OUT, handIssue, moonScores, moonShooter, namedIn, pickScores } from '../utils/generatedPads';
import { num } from '../utils/scoreInput';
import { must } from '../../shared/must.ts';

/** A scoreboard card, with what its game asks of a round beyond it (data/pads.ts, specFromScoreboard). */
export type Scoreboard = Extract<CalculatorJson, { type: 'scoreboard' }> & { picks?: readonly RoundPick[] };

export interface BoardDraft {
  boxes: string[];
  out: number | null;
  moon: number;
  named: (number | null)[];
}

export const blankBoard = (count: number): BoardDraft => ({
  boxes: Array<string>(count).fill(''),
  out: null,
  moon: -1,
  named: [],
});

/** A saved round's scores as the form's draft, for editing it. */
export function boardDraftOf(rules: Scoreboard, round: number[], picks: readonly RoundPick[] | undefined): BoardDraft {
  const shooter = rules.handTotal?.moon ? moonShooter(round, rules.handTotal.points) : null;
  return {
    boxes: round.map((n) => (shooter !== null || n === WENT_OUT ? '' : String(n))),
    out: rules.wentOut && round.includes(WENT_OUT) ? round.indexOf(WENT_OUT) : null,
    moon: shooter ?? -1,
    named: picks ? namedIn(picks, round) : [],
  };
}

/** Whether every answer the round needs is in: with who-went-out a blank hand counts zero. */
export function boardComplete(rules: Scoreboard, draft: BoardDraft, picks: readonly RoundPick[] | undefined): boolean {
  if (picks) return picks.every((_, k) => (draft.named[k] ?? null) !== null);
  if (rules.wentOut) return draft.out !== null;
  // A set-total hand needs one box filled.
  if (rules.handTotal) return draft.moon >= 0 || draft.boxes.some((d) => d !== '');
  return draft.boxes.every((d) => d !== '');
}

/** What the form's title says beside the round: what is typed, or left of the hand's total. */
export function boardAside(rules: Scoreboard, draft: BoardDraft): string | undefined {
  // Whoever went out has no box: what was typed there before they were picked is scored by nobody.
  const typed = draft.boxes.reduce((sum, d, i) => sum + (i === draft.out ? 0 : num(d)), 0);
  if (rules.wentOut) return typed === 0 ? undefined : `+${typed} pts`;
  const left = rules.handTotal && draft.moon < 0 && typed > 0 && typed < rules.handTotal.points;
  return left ? `${must(rules.handTotal).points - typed} pts left` : undefined;
}

/** The round's scores from the draft. */
export function boardRound(
  rules: Scoreboard,
  draft: BoardDraft,
  picks: readonly RoundPick[] | undefined,
  players: number,
): number[] {
  if (picks) return pickScores(picks, draft.named, players);
  if (draft.moon >= 0) return moonScores(players, draft.moon, must(rules.handTotal).points);
  return draft.boxes.map((d, i) => (i === draft.out ? WENT_OUT : num(d)));
}

/** What a full hand's numbers are wrong by, when the hand has a set total. */
export function boardIssue(rules: Scoreboard, draft: BoardDraft): string | null {
  return rules.handTotal && draft.moon < 0 ? handIssue(draft.boxes, rules.handTotal) : null;
}
