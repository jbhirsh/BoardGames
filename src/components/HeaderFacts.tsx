import type { ReactNode } from 'react';
import type { KeywordId } from '../data/types';
import { ClockIcon, UserIcon } from './Icons';
import KeywordRow from './KeywordRow';
import { HEADER_PILLS, headerFactClass } from './sharedClasses';

/**
 * Tinted-header facts, placed alike by pop-up and pages: FactPills and
 * one-line KeywordsLine ("+N").
 */
export function FactPills({
  players,
  dur,
  difficulty,
  className = '',
}: {
  players?: string;
  dur?: string;
  /** The difficulty's bars (DifficultyMeta), where the game has them. */
  difficulty?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap content-end gap-x-3 gap-y-1 ${className}`} style={HEADER_PILLS}>
      {players && (
        <span className={headerFactClass}>
          <UserIcon /> {players}
        </span>
      )}
      {dur && (
        <span className={headerFactClass}>
          <ClockIcon /> {dur}
        </span>
      )}
      {difficulty}
    </div>
  );
}

export function KeywordsLine({
  lead,
  kw,
  className = '',
}: {
  /** A pill that leads the keywords. */
  lead?: ReactNode;
  kw?: readonly KeywordId[] | undefined;
  className?: string;
}) {
  if (!lead && !kw?.length) return null;
  return (
    <div className={`flex items-start gap-1 ${className}`} style={HEADER_PILLS}>
      {lead}
      {kw?.length ? <KeywordRow keywords={kw} spread plain className="min-w-0 flex-1" /> : null}
    </div>
  );
}
