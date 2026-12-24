// Odd drafts to check before approving (#517), for scripts/odd-cards.ts or one draft. Flags:
//
// - no game-end rule
// - a calculator whose quote lacks its figure
// - a scoreboard without target or rounds
// - a missing calculator
// - lines left out

import { missingFigure } from './cardNumbers.ts';
import { sourceFigures, type Drafted, type DraftKind, type Dropped } from './cardDraft.ts';

/** What is odd about a draft's parts, one line each; none for a draft with nothing to look at. */
export function oddDrafts(
  cards: Drafted['cards'],
  unsourced: readonly Dropped[],
  asked: readonly DraftKind[] = ['setup', 'scoring', 'calculator', 'howto'],
): string[] {
  const odd: string[] = [];
  if (asked.includes('scoring') && !cards.scoring) odd.push('no scoring rules');
  if (cards.scoring && !cards.scoring.rules.some((r) => r.end || r.outcome))
    odd.push('the scoring rules never say when the game ends');
  if (asked.includes('calculator') && !cards.calculator) odd.push('no calculator');
  const calc = cards.calculator;
  if (calc && (calc.type === 'scoreboard' || calc.type === 'teams' || calc.type === 'hands')) {
    const missing = missingFigure(
      calc.sources.map((s) => s.quote),
      sourceFigures(calc, false),
    );
    if (missing !== null) odd.push(`the calculator's quote never states ${missing}`);
    if (calc.type === 'scoreboard' && calc.target === null && calc.rounds === null)
      odd.push('the scoreboard has no target and no rounds, so nothing ends it');
  }
  const dropped = unsourced.map((u) => `${u.kind} line left out (${u.reason}): ${u.text}`);
  return [...odd, ...dropped];
}
