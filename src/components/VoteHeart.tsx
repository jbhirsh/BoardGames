import type { MouseEvent } from 'react';
import { VoteHeartIcon } from './Icons';
import { tapTargetClass } from './sharedClasses';

interface Props {
  itemName: string;
  voteCount: number;
  voted: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** `art`: over a card's box art; `line`: on a list line or row. */
  where: 'art' | 'line';
  className?: string;
}

const baseClass =
  'inline-flex h-6 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border [transition:background_0.15s,border-color_0.15s,color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-not-allowed disabled:opacity-50';
// Over the art the pill is backed with the card's surface so it reads on any cover.
const placeClass = {
  art: 'bg-surface/90 backdrop-blur-[4px]',
  line: 'relative z-1 bg-transparent',
} as const;

/**
 * A wishlist vote heart, filled once voted. Fixed 32×24 like the arrow so columns don't zigzag;
 * count capped at 99. 44px phone tap (tapTargetClass). Named "Vote for X (3 votes)" for voice
 * control.
 */
export default function VoteHeart({ itemName, voteCount, voted, onClick, disabled, where, className = '' }: Props) {
  const plural = voteCount === 1 ? 'vote' : 'votes';
  return (
    <button
      type="button"
      className={`${baseClass} ${placeClass[where]} ${tapTargetClass} ${className} ${voted ? 'border-vote bg-vote text-on-fill' : 'border-vote/60 text-vote'}`}
      aria-pressed={voted}
      onClick={onClick}
      disabled={disabled}
    >
      {/* Named by what it shows: the count is the visible text, so the words around it are read, not hidden. */}
      {voteCount > 0 && voteCount <= 99 ? (
        <span className="flex items-center gap-1 text-[12px] leading-none font-medium tabular-nums">
          <span className="sr-only">{`${voted ? 'Voted' : 'Vote'} for ${itemName} (`}</span>
          <VoteHeartIcon filled={voted} size={12} />
          {voteCount} <span className="sr-only">{`${plural})`}</span>
        </span>
      ) : (
        <>
          {/* No count, or one cut to 99: the name says it in full. */}
          <span className="sr-only">
            {`${voted ? 'Voted' : 'Vote'} for ${itemName}`}
            {/* Disabled with no count: the counts are unknown, not zero. */}
            {!(disabled && voteCount === 0) && ` (${voteCount} ${plural})`}
          </span>
          {voteCount > 0 ? (
            <span
              aria-hidden="true"
              className="flex items-center gap-1 text-[12px] leading-none font-medium tabular-nums"
            >
              <VoteHeartIcon filled={voted} size={12} />
              99
            </span>
          ) : (
            <span aria-hidden="true" className="-translate-y-px">
              <VoteHeartIcon filled={voted} />
            </span>
          )}
        </>
      )}
    </button>
  );
}
