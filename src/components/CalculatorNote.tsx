import type { NoteCalculator } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { customCalculatorIssueUrl } from '../utils/toolIdeaIssue';
import { pillBaseClass } from './editRowParts';
import OpenIssueLink from './OpenIssueLink';
import Notice from './Notice';
import ScoringRules from './ScoringRules';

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
  link = true,
}: {
  game: string;
  slug?: string;
  calculator: NoteCalculator;
  ruleLines: readonly RuleLine[];
  /** The Open issue pill under the reason; false where the caller puts the link elsewhere. */
  link?: boolean;
}) {
  return (
    <>
      <Notice tone="info">
        <span className="block">{calculator.type === 'none' ? calculator.why : calculator.reason}</span>
      </Notice>
      {calculator.type === 'needs-custom' && link && (
        <OpenIssueLink
          href={customCalculatorIssueUrl(game, calculator.reason, calculator.sources[0]?.page)}
          className={`${pillBaseClass} mt-3 self-end`}
        />
      )}
      {ruleLines.length > 0 && <ScoringRules slug={slug} lines={ruleLines} />}
    </>
  );
}
