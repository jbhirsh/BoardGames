import type { ReactNode } from 'react';
import type { Award, Filterable, KeywordId } from '../data/types';
import { useFilterDispatch } from '../context/useFilter';
import { budgetFor } from '../utils/filterGames';
import { difficultyOf } from '../utils/difficulty';
import { durationCategory } from '../utils/duration';
import DurationPill from './DurationPill';
import KeywordRow from './KeywordRow';
import AwardsBadge, { ListBadge } from './AwardsBadge';
import ArrivingPill from './ArrivingPill';
import DifficultyMeta from './DifficultyMeta';
import { ClockIcon, UserIcon } from './Icons';
import { VoteCount } from './VoteHeart';
import { cellClass, nameClass } from './tableClasses';
import { metaClass, pillTapClass } from './sharedClasses';

interface CellsProps {
  name: string;
  /** Controls over the art (a game's version pager). */
  artOverlay?: ReactNode;
  /** The box art, 52px left of the name, with the honours' mark on its corner; a wishlist entry has none. */
  img?: string;
  /** The owner's pencil, over the art's corner. */
  edit?: ReactNode;
  players: string;
  /** The play time; the duration pill is left out when it is unknown (empty). */
  dur?: string;
  /** A wishlist game's votes, after its time. */
  votes?: number;
  /** The play time in minutes, which the pill's colour and time filter are chosen by. */
  mins: number;
  /** One-line description, shown in the description column and under the name on phones. */
  short: string;
  kw: KeywordId[];
  awards?: Award[];
  /**
   * The collection's difficulty column, after duration (`GamesTableHead`'s
   * `difficulty`); left out entirely when undefined, as in the wishlist. `null` keeps
   * the cell but leaves it empty (a version shown in its game's row has no weight
   * of its own), so the columns after it stay under their headers.
   */
  difficulty?: Pick<Filterable, 'weight' | 'subgames'> | null;
  /** Any list-specific cell, slotted in before the actions cell to match `GamesTableHead`. */
  extra?: ReactNode;
  /** A game on its way: the owner's arrival text, shown as a pill under the name. */
  arriving?: string;
  /** The row's pop-up is open. */
  isOpen: boolean;
  /** Opens the pop-up: a tap on the row does too (its `<tr>`), this is the name's button for a keyboard. */
  onToggle: () => void;
  /** The small Play at the right edge, for a game with a rulebook. */
  play?: ReactNode;
}

/**
 * The collapsed cells both list views share, in the order `GamesTableHead`
 * lays out its columns. Rendered inside the list's own `<tr>`, which carries
 * the row click and any data attributes.
 */
export default function TableRowCells({
  name,
  img,
  artOverlay,
  edit,
  players,
  dur,
  votes = 0,
  mins,
  short,
  kw,
  awards,
  difficulty,
  extra,
  arriving,
  isOpen,
  onToggle,
  play,
}: CellsProps) {
  const dispatch = useFilterDispatch();
  const budget = budgetFor(mins);
  const label = difficulty ? difficultyOf(difficulty) : null;
  // The add-ons tag and, for a game with no art to carry its mark, the award count close the description, on its last
  // line when there is room, so the name column holds only names. They go
  // in the description column and again in the copy folded under the name
  // for narrow widths; CSS shows one of the two. A plain space comes
  // before them, so if they wrap they start flush on their own line.
  const badges = (
    <span className="row-badges whitespace-nowrap *:align-[1px] empty:hidden [&>*+*]:ml-1.5">
      {!img && <AwardsBadge itemName={name} awards={awards} />}
    </span>
  );

  return (
    <>
      <td className={`col-name ${cellClass(isOpen)} ${nameClass}`}>
        <div className="flex items-center gap-3">
          {img && (
            <span className="group/art relative isolate shrink-0">
              <img
                className="block size-18 rounded-control border border-border bg-art-matte object-contain filter-(--art-dim)"
                src={img}
                alt=""
                loading="lazy"
              />
              <ListBadge itemName={name} awards={awards} onOpen={onToggle} />
              {edit}
              {artOverlay}
            </span>
          )}
          {!img && edit && <span className="relative size-0 shrink-0">{edit}</span>}
          <div className="col-name-wrap flex min-w-0 flex-col gap-0.75">
            <button
              type="button"
              className="cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
              data-focus-target="item"
              aria-haspopup="dialog"
              aria-expanded={isOpen}
              aria-label={`More about ${name}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
            >
              <span className={`col-name ${nameClass}`}>{name}</span>
            </button>
            {/* Folded under the name where the description column is gone. */}
            <span className="mobile-short block font-sans text-[12px] leading-[1.35] font-normal whitespace-normal text-text2 xl:hidden">
              {short} {badges}
            </span>
          </div>
        </div>
      </td>
      <td
        className={`col-hide col-players-h col-players ${cellClass(isOpen)} hidden text-[12px] whitespace-nowrap text-text2 lg:table-cell`}
      >
        {players && (
          <span className={metaClass}>
            <UserIcon /> {players}
          </span>
        )}
      </td>
      <td className={cellClass(isOpen)}>
        {dur && (
          <DurationPill
            cat={durationCategory(mins)}
            className={`row-dur inline-flex items-center gap-1 rounded-[20px] px-2.5 py-0.75 text-[12px] font-medium tracking-[0.4px] whitespace-nowrap [transition:background_0.15s,color_0.15s,border-color_0.15s,transform_0.12s] ${pillTapClass} ${budget ? 'cursor-pointer can-hover:hover:transform-[scale(1.05)] can-hover:hover:border-blue-tint/30 can-hover:hover:bg-blue-bg can-hover:hover:text-blue' : ''}`}
            label={dur}
            icon={<ClockIcon />}
            budget={budget}
            // A game longer than every budget has none to filter to.
            onClick={budget ? () => dispatch({ type: 'SET_DURATION', payload: budget }) : undefined}
          />
        )}
        {votes > 0 && (
          <span className="ml-2 inline-flex align-middle">
            <VoteCount count={votes} />
          </span>
        )}
      </td>
      {difficulty !== undefined && (
        <td
          className={`col-hide col-diff ${cellClass(isOpen)} hidden text-[12px] whitespace-nowrap text-text2 2xl:table-cell`}
        >
          {/* The column header names it, so the cell needn't. */}
          {difficulty === null ? null : label ? (
            <DifficultyMeta item={difficulty} bars />
          ) : (
            // BoardGameGeek doesn't rate a few party games. A dash says so,
            // where an empty cell read as something that failed to render.
            <>
              <span className="diff-none text-text3" aria-hidden="true">
                –
              </span>
              <span className="sr-only">Not rated on BoardGameGeek</span>
            </>
          )}
        </td>
      )}
      <td
        className={`col-hide col-short ${cellClass(isOpen)} hidden text-[12px] leading-[1.45] wrap-break-word text-text2 xl:table-cell`}
      >
        {short} {badges}
      </td>
      <td className={`col-hide col-tags col-kw ${cellClass(isOpen)} hidden sm:table-cell`}>
        {/* w-0 with min-w-full: the row fills whatever width the Keywords column is given, and adds none of its own to it. */}
        <div className="w-0 min-w-full">
          <KeywordRow tiny grid keywords={kw} className="w-full" />
        </div>
      </td>
      {extra}
      <td className={`col-actions ${cellClass(isOpen)} w-7 text-center whitespace-nowrap`}>
        {arriving === undefined ? (
          play
        ) : (
          <span className="relative inline-flex">
            {play}
            <ArrivingPill corner={!!play} name={name} arriving={arriving} />
          </span>
        )}
      </td>
    </>
  );
}
