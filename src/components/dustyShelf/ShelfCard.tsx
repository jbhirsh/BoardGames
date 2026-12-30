import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { rulebooks } from '../../utils/rulebooks';
import { dustNote, type ShelfGame } from '../../utils/playStats';
import { ClockIcon, UserIcon } from '../Icons';
import { present } from '../../../shared/must.ts';

interface Props {
  item: ShelfGame;
  /** "Never logged", "Last played 5 days ago". */
  when: string;
  /** The log's first day, if it has one. */
  since: string | undefined;
  /** Where the card's pointer sits under the box, in px from the card's left. */
  arrow: number;
  tonight: boolean;
  onTonight: () => void;
  onClose: () => void;
}

/** The card a dusted-off box opens under its shelf: when it was last played, and what to do about it. */
export default function ShelfCard({ item, when, since, arrow, tonight, onTonight, onClose }: Props) {
  const { game, dust } = item;
  const ref = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  // A box near the foot of the screen opens its card below it, and the card takes the focus.
  useEffect(() => {
    (present(ref.current) as Partial<Element>).scrollIntoView?.({ block: 'nearest' });
    present(dialog.current).focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      ref={ref}
      className="relative z-5 scroll-my-3 bg-(image:--shelf-back) px-2 pt-4.5 pb-3 shadow-(--shadow-shelf-bay)"
    >
      <div
        ref={dialog}
        role="dialog"
        aria-label={game.name}
        tabIndex={-1}
        className="relative animate-shelf-card rounded-panel bg-surface px-4 pt-3.5 pb-4 shadow-(--shadow-shelf-card) focus-visible:outline-2 focus-visible:outline-blue"
      >
        <svg
          className="absolute -top-2.75 h-3 w-6.5 fill-surface"
          viewBox="0 0 26 12"
          aria-hidden="true"
          style={{ left: arrow }}
        >
          <path d="M0 12C7 12 9 0 13 0s6 12 13 12z" />
        </svg>
        <div className="flex items-start justify-between gap-1.5">
          <h2 className="mt-0.75 min-w-0 text-[22px] leading-[1.2] font-bold tracking-[-0.3px] wrap-break-word text-dark">
            {game.name}
          </h2>
          <button
            type="button"
            aria-label={`Close ${game.name}`}
            onClick={onClose}
            className="-mt-2 -mr-2.5 grid size-11 flex-none cursor-pointer place-items-center rounded-control text-text2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
          >
            <svg className="size-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <p className={`text-[16px] leading-tight font-semibold ${dust === 0 ? 'text-ok-fg' : 'text-gold-text'}`}>
          {when}
        </p>
        <p className="mt-1.75 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-text2 [&_svg]:size-4 [&_svg]:flex-none">
          <span className="inline-flex items-center gap-1.5">
            <UserIcon />
            {game.players} {game.players === '1' ? 'player' : 'players'}
          </span>
          {game.dur && (
            <span className="inline-flex items-center gap-1.5">
              <ClockIcon />
              {game.dur}
            </span>
          )}
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            aria-pressed={tonight}
            onClick={onTonight}
            className={`min-h-12 flex-1 cursor-pointer rounded-control px-3 text-[16px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tonight ? 'bg-blue-bg text-blue' : 'bg-blue-fill text-on-fill can-hover:hover:bg-blue-fill-hover'}`}
          >
            {tonight ? 'On for tonight' : 'Play it tonight'}
          </button>
          {rulebooks(game).length > 0 && (
            <Link
              to={`/rules/${game.slug}`}
              className="flex min-h-12 flex-none items-center rounded-control border border-border bg-bg2 px-4.5 text-[16px] font-semibold text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            >
              Rules
            </Link>
          )}
        </div>
        <p className="mt-2.75 text-[14px] leading-[1.35] text-text2">{dustNote(dust, since)}</p>
      </div>
    </div>
  );
}
