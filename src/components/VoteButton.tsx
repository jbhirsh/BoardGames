import type { MouseEvent } from 'react';
import { tapTargetClass } from './sharedClasses';

interface Props {
  itemName: string;
  voteCount: number;
  voted: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** A phone's line, short of room: the heart and the count, the verb left to the accessible name. */
  compact?: boolean;
  /**
   * A card footer too narrow for pencil, bin and full Vote (#324): heart and count, footer-button
   * height.
   */
  /** In a list row's vote column, where it takes no tap area beyond its box. */
  inTable?: boolean;
}

const voteBaseClass =
  'vote-btn inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border text-[12px] font-bold whitespace-nowrap [transition:background_0.15s,border-color_0.15s,color_0.15s] disabled:cursor-not-allowed disabled:opacity-50';
// Placement: phone line (compact, above the tap area), list vote column, or card footer.
const lineClass = `vote-btn--compact relative z-1 h-8.5 min-w-[3.6em] px-2.5 text-[14px] ${tapTargetClass}`;
const tableClass = 'min-w-[8.4em] px-3';
const cardClass = `min-w-[8.4em] px-3 max-sm:min-w-[8em] max-sm:px-2.5 ${tapTargetClass}`;
// An invisible widest label (data-widest) holds width in any font as votes land. Minimum widths
// only fit Mac and iPhone fonts.
const reserveClass =
  'inline-flex flex-col items-center after:invisible after:h-0 after:overflow-hidden after:content-[attr(data-widest)]';

/**
 * The verb always shows, so it reads as an action. The accessible name starts with the visible
 * word, for voice control. Size holds as votes land. `compact` on phone lines: "♡ 2".
 */
export default function VoteButton({
  itemName,
  voteCount,
  voted,
  onClick,
  disabled,
  compact = false,
  inTable = false,
}: Props) {
  const short = compact;
  const plural = voteCount === 1 ? 'vote' : 'votes';
  const verb = voted ? 'Voted' : 'Vote';
  return (
    <button
      type="button"
      className={`${voteBaseClass} ${compact ? lineClass : inTable ? tableClass : cardClass} ${voted ? 'vote-btn--on border-vote bg-vote text-on-fill hover:not-disabled:border-vote-hover hover:not-disabled:bg-vote-hover' : 'border-vote bg-vote/10 text-text hover:not-disabled:bg-vote/18'}`}
      aria-label={`${verb} for ${itemName} (${voteCount} ${plural})`}
      aria-pressed={voted}
      onClick={onClick}
      disabled={disabled}
    >
      <span className={`text-[14px] leading-none ${voted ? 'text-on-fill' : 'text-vote'}`} aria-hidden="true">
        {voted ? '♥' : '♡'}
      </span>
      {/* No count until there is one: "Vote · 0" says nobody cares. */}
      {short ? (
        voteCount > 0 && <span className="vote-label tabular-nums">{voteCount}</span>
      ) : (
        <span
          className={`vote-label tabular-nums ${reserveClass}`}
          data-widest={`Voted · ${voted ? voteCount : voteCount + 1}`}
        >
          {voteCount > 0 ? `${verb} · ${voteCount}` : verb}
        </span>
      )}
    </button>
  );
}
