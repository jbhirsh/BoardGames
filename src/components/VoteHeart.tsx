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
  'inline-flex h-6 min-w-6 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full border px-1.5 text-[12px] font-bold tabular-nums [transition:background_0.15s,border-color_0.15s,color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-not-allowed disabled:opacity-50';
// Over the art the pill is backed with the card's surface so it reads on any cover.
const placeClass = {
  art: 'bg-surface/90 backdrop-blur-[4px]',
  line: 'relative z-1 bg-transparent',
} as const;

/**
 * A wishlist game's vote: a small empty heart, and the count once there is
 * one; filled once this viewer has voted. Drawn 24px, with a
 * 44px tap area on a phone (tapTargetClass). Named as the Vote button was
 * ("Vote for X (3 votes)"), so a voice-control user can say what they see.
 */
export default function VoteHeart({ itemName, voteCount, voted, onClick, disabled, where, className = '' }: Props) {
  const plural = voteCount === 1 ? 'vote' : 'votes';
  return (
    <button
      type="button"
      className={`${baseClass} ${placeClass[where]} ${tapTargetClass} ${className} ${voted ? 'border-vote bg-vote text-on-fill' : 'border-vote/60 text-vote'}`}
      aria-label={`${voted ? 'Voted' : 'Vote'} for ${itemName} (${voteCount} ${plural})`}
      aria-pressed={voted}
      onClick={onClick}
      disabled={disabled}
    >
      <VoteHeartIcon filled={voted} />
      {voteCount > 0 && <span>{voteCount}</span>}
    </button>
  );
}
