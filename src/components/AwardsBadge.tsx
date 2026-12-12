import { useLayoutEffect, useRef, useState } from 'react';
import type { Award } from '../data/types';
import { honoursSummary, splitHonours } from '../utils/honours';
import Popover from './Popover';
import { LaurelIcon, RosetteIcon } from './Icons';
import { detailHeadingClass, detailSectionClass, pillShapeClass, pillTapClass, tapTargetClass } from './sharedClasses';

/** A trophy tooltip's lines, in the pills' own type: the laurel and its wins, the ribbon and its nominations. */
const tipClass = 'flex items-center gap-1.5 text-[14px] font-semibold whitespace-nowrap';

const winsText = (n: number) => `${n} ${n === 1 ? 'win' : 'wins'}`;
const nominationsText = (n: number) => `${n} ${n === 1 ? 'nomination' : 'nominations'}`;

/** What a trophy's tooltip shows: the wins with the laurel, the other honours with the ribbon. */
function Tip({ wins, others }: { wins: number; others: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      {wins > 0 && (
        <p className={`${tipClass} text-award-fg`}>
          <LaurelIcon size={18} />
          {winsText(wins)}
        </p>
      )}
      {others > 0 && (
        <p className={`${tipClass} text-text2`}>
          <RosetteIcon size={16} />
          {nominationsText(others)}
        </p>
      )}
    </div>
  );
}

/** How many of the other honours an open card, row or line shows before "N more". */
const OTHERS_SHOWN = 3;

/** How many wins an open card, row or line shows before "+N more". */
const WINS_SHOWN = 5;

/** The sizes a win's name steps down through to stay on one line, before it wraps (the tiles stay two to a row). */
const TILE_SIZES = ['text-[14px]', 'text-[12px]'];

/** A season such as "2011/2012" at the front of a name, shown on the year pill ("2011/12") instead of in the name. */
const LEADING_SEASON = /^(\d{4})\/(?:\d{2})?(\d{2})\s+(\S.*)$/;

/** What a tile shows as its year and its name: the honour's own year, or else a season its name starts with, split off. */
function tileParts(award: Award): { year: string | undefined; name: string } {
  if (award.year !== undefined) return { year: String(award.year), name: award.name };
  const season = LEADING_SEASON.exec(award.name);
  return season ? { year: `${season[1]}/${season[2]}`, name: season[3] } : { year: undefined, name: award.name };
}

/** One honour in an open card (a win in gold with a laurel, anything else in silver with the rosette the pills use): the laurel always in the same place with its year on a pill across it, then the name on one line (smaller if it must be, then wrapped). */
function AwardTile({ award, win }: { award: Award; win: boolean }) {
  const { year, name: label } = tileParts(award);
  const tile = useRef<HTMLLIElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const li = tile.current;
    const el = name.current;
    if (!li || !el) return;
    const fit = () => {
      el.classList.remove(...TILE_SIZES);
      el.classList.add('whitespace-nowrap');
      el.classList.remove('whitespace-normal');
      const over = () => el.scrollWidth > el.clientWidth;
      const size = TILE_SIZES.find((s) => {
        el.classList.remove(...TILE_SIZES);
        el.classList.add(s);
        return !over();
      });
      if (size) return;
      el.classList.replace('whitespace-nowrap', 'whitespace-normal');
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(li.parentElement ?? li);
    return () => ro.disconnect();
  }, [label]);
  return (
    <li
      ref={tile}
      className={`flex min-w-0 items-center gap-3 rounded-lg border px-3 py-2 [&:last-child:nth-child(odd)]:col-span-2 [&:last-child:nth-child(odd)]:justify-center [&:last-child:nth-child(odd)]:text-center ${win ? 'border-gold/35 bg-gold/12 text-award-fg' : 'border-border bg-bg2 text-text2'}`}
    >
      <span className="relative inline-flex w-10 shrink-0 justify-center pb-3">
        {win ? <LaurelIcon /> : <RosetteIcon size={22} />}
        {year !== undefined && (
          <span
            className={`absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full border bg-surface px-1.5 text-[12px] leading-4 font-semibold tabular-nums ${win ? 'border-gold/45 text-award-fg' : 'border-border-hover text-text2'}`}
          >
            {year}
          </span>
        )}
      </span>
      <span className="min-w-0">
        <span ref={name} className="block overflow-hidden text-[14px] font-bold whitespace-nowrap text-text">
          {label}
        </span>
        {!win && <span className="block text-[12px]">{award.result}</span>}
      </span>
    </li>
  );
}

/** The "+N" that stands in the grid's last cell, a tile the size of the others, opening the rest. */
function MoreTile({ more, onClick }: { more: number; onClick: () => void }) {
  return (
    <li className="flex min-w-0">
      <button
        type="button"
        className="flex min-h-full w-full cursor-pointer items-center justify-center rounded-lg border border-dashed border-border-hover px-3 py-2 text-[14px] font-bold text-blue hover:border-blue-tint/50 hover:bg-blue-bg focus-visible:outline-2 focus-visible:outline-blue"
        onClick={onClick}
      >
        +{more} more
      </button>
    </li>
  );
}

/** Honours as tiles: the first few, the last cell of the grid a "+N more" tile for the rest, so a long list doesn't drown the card. */
function CappedTiles({ awards, win, limit }: { awards: Award[]; win: boolean; limit: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? awards : awards.slice(0, limit);
  const more = awards.length - shown.length;
  return (
    <ul className="awards-list mt-1.5 grid grid-cols-2 gap-2">
      {shown.map((a) => (
        <AwardTile key={`${a.name}-${a.year}-${a.result}`} award={a} win={win} />
      ))}
      {more > 0 && <MoreTile more={more} onClick={() => setAll(true)} />}
    </ul>
  );
}

/** The nominations and other placings, three at first, so many nominations don't drown a game's wins. */
function OtherHonours({ others }: { others: Award[] }) {
  return (
    <>
      <h3 className={`${detailHeadingClass} mt-3`}>Nominations · {others.length}</h3>
      <CappedTiles awards={others} win={false} limit={OTHERS_SHOWN} />
    </>
  );
}

/**
 * The Awards section of an open card or list row: the wins in full, under a
 * heading, then the other honours (nominations, placings). Nothing for an
 * entry with none.
 */
export function AwardsSection({ awards = [] }: { awards?: Award[] }) {
  const { wins, others } = splitHonours(awards);
  if (awards.length === 0) return null;
  return (
    <div className={`${detailSectionClass} row-awards`}>
      {wins.length > 0 && (
        <>
          <h3 className={detailHeadingClass}>Awards · {wins.length}</h3>
          <CappedTiles awards={wins} win limit={WINS_SHOWN} />
        </>
      )}
      {others.length > 0 && <OtherHonours others={others} />}
    </div>
  );
}

function Trophy({ count, iconOnly }: { count: number; iconOnly: boolean }) {
  return (
    <>
      <span className="text-[12px] leading-none" aria-hidden="true">
        🏆
      </span>
      {!iconOnly && <span className="tabular-nums">{count}</span>}
    </>
  );
}

const awardsButtonBaseClass = `inline-flex cursor-pointer items-center gap-1 [transition:background_0.2s,border-color_0.2s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`;

/**
 * The sticker's tap area: 44px on a phone (tapTargetClass), where nothing
 * else is near it on the art, and the pills' own from sm: up, where
 * tapTargetClass stops.
 */
const stickerTapClass = `${tapTargetClass} sm:relative sm:after:absolute sm:after:-inset-x-0.5 sm:after:-inset-y-0.75 sm:after:content-['']`;

/** The gold trophy pill, deeper while hovered or open. */
function awardsButtonClass(open: boolean, tap: string, shape: string): string {
  return `${awardsButtonBaseClass} ${shape} ${tap} ${open ? 'border-gold/65 bg-gold/24' : 'border-gold/40 bg-gold/12 hover:border-gold/65 hover:bg-gold/24'}`;
}

/** The grey pill of a game with honours but no wins, in the keyword pills' border and fill. */
function honoursButtonClass(open: boolean, tap: string, shape: string): string {
  return `${awardsButtonBaseClass} ${shape} ${tap} ${open ? 'border-border-hover bg-surface' : 'border-border bg-bg2 hover:border-border-hover'}`;
}

interface Props {
  itemName: string;
  awards?: Award[];
  /** On a card's art (stickerClass): a 44px tap on a phone, the pills' own area from sm: up. */
  sticker?: boolean;
  /** Just the trophy or rosette, its count left to the button's name. */
  iconOnly?: boolean;
}

/**
 * A game's honours as a pill that opens their list (hover on a pointer, tap
 * on touch): a gold trophy counting the wins, its list the wins and one
 * quiet line counting the rest by result, or, for a game with honours but
 * no wins, a grey pill with a rosette and their count, its name saying both
 * ("6 honours (Nominated 6 times)") and its list's heading what they are.
 * Renders nothing for a game with none.
 */
export default function AwardsBadge({ itemName, awards = [], sticker = false, iconOnly = false }: Props) {
  const { wins, others } = splitHonours(awards);
  if (awards.length === 0) return null;
  const rest = honoursSummary(others);
  const tap = sticker ? stickerTapClass : pillTapClass;
  // On a card's art the trophy or rosette alone is a 24px circle, the size of the owner's pencil beside it.
  const shape = sticker && iconOnly ? 'size-6 justify-center rounded-full border p-0' : pillShapeClass;
  if (wins.length === 0) {
    // A rosette and the count, as small as the trophy, so a row's badges
    // keep to its description's width (#324); the name carries the count it
    // shows, then what they are, and the list's heading the words.
    const count = `${others.length} ${others.length === 1 ? 'honor' : 'honors'}`;
    return (
      <Popover
        className={`inline-flex font-sans text-[12px] font-semibold whitespace-nowrap text-text2`}
        buttonClassName={(open) => honoursButtonClass(open, tap, shape)}
        label={`${itemName}: ${count} (${rest}), show which`}
        title={`${itemName}: ${rest}`}
        quiet
        trigger={
          <>
            <RosetteIcon />
            {!iconOnly && <span className="tabular-nums">{others.length}</span>}
          </>
        }
      >
        <Tip wins={0} others={others.length} />
      </Popover>
    );
  }
  const label = `${wins.length} ${wins.length === 1 ? 'award' : 'awards'}`;
  return (
    <Popover
      className={`awards inline-flex font-sans text-[12px] font-semibold whitespace-nowrap text-award-fg`}
      buttonClassName={(open) => awardsButtonClass(open, tap, shape)}
      label={`${itemName}: ${label}, show which`}
      title={`${itemName}: ${label}`}
      quiet
      trigger={<Trophy count={wins.length} iconOnly={iconOnly} />}
    >
      <Tip wins={wins.length} others={others.length} />
    </Popover>
  );
}

/**
 * The mark on a list row's art, top left: a gold trophy for a game with wins,
 * a grey rosette for one with only honours, no count. A picture with a name
 * ("2 wins", "6 honours"), as the row itself opens the list of them.
 */
export function ListBadge({
  itemName,
  awards = [],
  onOpen,
}: {
  itemName: string;
  awards?: Award[];
  /** What a click does: the row's own, opening the pop-up, whose write-up lists them all. */
  onOpen: () => void;
}) {
  const { wins, others } = splitHonours(awards);
  if (awards.length === 0) return null;
  const won = wins.length > 0;
  const n = won ? wins.length : others.length;
  const count = `${n} ${won ? (n === 1 ? 'win' : 'wins') : n === 1 ? 'honor' : 'honors'}`;
  return (
    <Popover
      className="absolute -top-1.5 -left-1.5 z-10 font-sans text-[12px] font-normal text-text2"
      buttonClassName={() =>
        `relative grid size-5 cursor-pointer place-items-center rounded-full border text-[12px] leading-none shadow-(--shadow-md) after:absolute after:-inset-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${won ? 'border-gold/60 bg-surface' : 'border-border-hover bg-surface text-text2'}`
      }
      label={`${itemName}: ${count}`}
      title={`${itemName}: ${count}`}
      quiet
      activate={{ onClick: onOpen, expanded: false, controls: '' }}
      trigger={
        won ? (
          <span aria-hidden="true" className="grid size-full place-items-center rounded-full bg-gold/12 text-award-fg">
            {/* The same gold trophy as a card's badge, so a win reads alike in the grid and the list. */}
            <span className="text-[12px] leading-none">🏆</span>
          </span>
        ) : (
          <RosetteIcon />
        )
      }
    >
      <Tip wins={wins.length} others={others.length} />
    </Popover>
  );
}
