import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { customCalculatorIssueUrl } from '../utils/toolIdeaIssue';
import ExternalLink from './ExternalLink';
import { GitHubIcon, OutArrowIcon } from './Icons';
import Notice from './Notice';
import ScoringRules from './ScoringRules';
import { tapTargetClass } from './sharedClasses';

type Note = Extract<CalculatorJson, { type: 'none' | 'needs-custom' }>;

/**
 * What a game with no playable Score Calculator shows in its place (#517):
 * for `none` a line saying why (a co-op, a game that keeps its own score),
 * for `needs-custom` the reason no generic calculator fits and an Open issue link,
 * which opens GitHub's new-issue page with the game and the reason already
 * filled in (the site never writes to GitHub, and needs no token); then the
 * game's Scoring Rules, open, since they are all there is.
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
        <ExternalLink
          href={customCalculatorIssueUrl(game, calculator.reason, calculator.source?.page)}
          className={`mt-3 inline-flex h-8 w-30 cursor-pointer items-center justify-center gap-1.5 self-end rounded-full border border-border px-3 text-[14px] text-dark ${tapTargetClass} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`}
        >
          <GitHubIcon />
          Open issue
          <OutArrowIcon />
        </ExternalLink>
      )}
      {ruleLines.length > 0 && <ScoringRules slug={slug} lines={ruleLines} />}
    </>
  );
}
