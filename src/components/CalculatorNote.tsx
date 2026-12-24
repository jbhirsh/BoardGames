import type { NoteCalculator } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { customCalculatorIssueUrl } from '../utils/toolIdeaIssue';
import { pillBaseClass } from './editRowParts';
import OpenIssueLink from './OpenIssueLink';
import Notice from './Notice';
import ScoringRules from './ScoringRules';

/**
 * Replaces an unplayable Score Calculator (#517): `none` says why; `needs-custom`
 * gives the reason and a prefilled issue link. The site never writes to GitHub.
 * Scoring Rules follow, folded.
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
