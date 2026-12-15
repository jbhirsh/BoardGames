import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { customCalculatorIssueUrl } from '../utils/toolIdeaIssue';
import { pillClass } from './editRowParts';
import OpenIssueLink from './OpenIssueLink';
import Notice from './Notice';
import ScoringRules from './ScoringRules';

type Note = Extract<CalculatorJson, { type: 'none' | 'needs-custom' }>;

/**
 * What a game with no playable Score Calculator shows in its place (#517):
 * for `none` a line saying why (a co-op, a game that keeps its own score),
 * for `needs-custom` the reason no generic calculator fits and an Open issue link,
 * which opens GitHub's new-issue page with the game and the reason already
 * filled in (the site never writes to GitHub, and needs no token); then the
 * game's Scoring Rules, folded as on every pad.
 */
export default function CalculatorNote({
  game,
  slug,
  calculator,
  ruleLines,
}: {
  game: string;
  slug?: string;
  calculator: Note;
  ruleLines: readonly RuleLine[];
}) {
  return (
    <>
      <Notice tone="info">
        <span className="block">{calculator.type === 'none' ? calculator.why : calculator.reason}</span>
      </Notice>
      {calculator.type === 'needs-custom' && (
        <OpenIssueLink
          icons={false}
          href={customCalculatorIssueUrl(game, calculator.reason, calculator.source?.page)}
          className={`${pillClass} mt-3 self-end`}
        />
      )}
      {ruleLines.length > 0 && <ScoringRules slug={slug} lines={ruleLines} />}
    </>
  );
}
