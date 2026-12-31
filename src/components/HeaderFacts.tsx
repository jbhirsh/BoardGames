import type { ReactNode } from 'react';
import type { KeywordId } from '../data/types';
import { ClockIcon, UserIcon } from './Icons';
import KeywordTiles from './KeywordTiles';
import { HEADER_PILLS, headerFactClass } from './sharedClasses';

/**
 * Tinted-header facts, placed alike by pop-up and pages: FactPills and
 * KeywordsLine's tiles.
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

/** The keywords' tiles (KeywordTiles), or nothing where there are none. */
export function KeywordsLine({
  kw = [],
  expansion,
  draw,
}: {
  kw?: readonly KeywordId[] | undefined;
  expansion?: boolean;
  draw?: boolean;
}) {
  return <KeywordTiles keywords={kw} expansion={expansion} draw={draw} />;
}
