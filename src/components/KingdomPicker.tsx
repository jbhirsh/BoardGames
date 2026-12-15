import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useMenu } from '../hooks/useMenu';
import {
  dealKingdom,
  KINGDOM_LIST,
  SORT_LABELS,
  sortCards,
  type DominionSet,
  type KingdomCardInfo,
  type KingdomSort,
  type Pill,
} from '../utils/kingdomCards';
import { DiceIcon } from './Icons';
import { AttackIcon, CostCoin, KingdomPill, PillRow } from './KingdomPills';
import { setupClass, setupTitleClass } from './scorePadClasses';
import { menuRowClass } from './timerClasses';

/**
 * The Dominion pad's Kingdom panel: all 52 Kingdom cards of the base game
 * and Intrigue as little cards, tapped to pick the ten in this game's
 * Supply, or dealt at random (any ten, or spread over the cost bands). The
 * panel holds picks only; the pad scores the picked cards that score
 * points. Sort and Long description change how the cards are listed.
 */

const SETS: readonly { set: DominionSet; label: string }[] = [
  { set: 'base', label: 'Dominion' },
  { set: 'intrigue', label: 'Intrigue' },
];
const SORTS = Object.keys(SORT_LABELS) as KingdomSort[];

const tileClass =
  'flex h-13.5 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-control border px-0.5 py-1 text-center text-[12px] leading-[1.15] font-medium text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';
const onClass = 'border-blue-tint/40 bg-blue-bg';
const offClass = 'border-border bg-bg2';
const menuClass =
  'absolute top-full z-10 mt-2 flex w-56 flex-col rounded-xl border border-border bg-surface p-1 shadow-(--shadow-md)';

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const pillsOf = (c: KingdomCardInfo): Pill[] => c.rows.flat().filter((p): p is Pill => typeof p !== 'string');

/** A note's words "trash", "card" and "Action" drawn as the icons the pills use (the words stay for a screen reader). */
function NoteText({ text }: { text: string }) {
  return (
    <>
      {text.split(/\b(trash|cards?|Actions?)\b/).map((part, i) => {
        const word = /^(trash|cards?|Actions?)$/.test(part);
        if (!word) return part;
        const icon = part === 'trash' ? 'trash' : part.startsWith('card') ? 'card' : 'action';
        return (
          <span key={i} className="mx-px inline-block align-[-3px]">
            <span className="sr-only">{part}</span>
            <KingdomPill pill={{ label: '', tokens: [{ icon }] }} bare />
          </span>
        );
      })}
    </>
  );
}

/** A card's pills as authored: its rows, joined into one when they all fit on a line. */
function ShortBody({ info }: { info: KingdomCardInfo }) {
  const body = useRef<HTMLDivElement>(null);
  const mergeable = info.rows.length > 1 && pillsOf(info).filter((p) => !p.count).length > 1;
  const [merged, setMerged] = useState(mergeable);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!merged) return;
    // Joined rows keep to one line only if no pill is cut off or wraps.
    const pills = [...body.current!.querySelectorAll<HTMLElement>('[role="img"]')];
    const fits = pills.every((p) => p.scrollWidth <= p.clientWidth + 0.5 && p.getBoundingClientRect().height <= 22);
    if (!fits) setMerged(false);
  }, [merged, width]);
  // A wider or narrower card may fit what did not, or not what did: join again and look again.
  useLayoutEffect(() => {
    if (!mergeable) return;
    let last = body.current!.clientWidth;
    const ro = new ResizeObserver(([entry]) => {
      const next = Math.round(entry!.contentRect.width);
      if (next === last) return;
      last = next;
      setMerged(true);
      setWidth(next);
    });
    ro.observe(body.current!);
    return () => ro.disconnect();
  }, [mergeable]);
  return (
    <div ref={body} className="flex flex-1 flex-col items-center justify-center gap-2">
      {merged ? (
        <div className="flex w-full flex-wrap items-center justify-center gap-1">
          {info.rows.map((row, i) => (
            <PillRow key={i} row={row} merge />
          ))}
        </div>
      ) : (
        info.rows.map((row, i) => (
          <div key={i} className="flex w-full flex-wrap items-center justify-center gap-1">
            <PillRow row={row} />
          </div>
        ))
      )}
      {info.note && (
        <span className="w-full text-center text-[12px] leading-4 text-text2">
          <NoteText text={info.note} />
        </span>
      )}
    </div>
  );
}

/** Each pill with its sentence beside it, the pills right-aligned and the sentences fitted to their words so the block centers. */
function LongBody({ info }: { info: KingdomCardInfo }) {
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    grid.current!.querySelectorAll<HTMLElement>('[data-sentence]').forEach((s) => {
      s.style.width = 'auto';
      const range = document.createRange();
      range.selectNodeContents(s);
      s.style.width = `${Math.ceil(range.getBoundingClientRect().width)}px`;
    });
  }, []);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2">
      <div ref={grid} className="grid grid-cols-[max-content_minmax(0,max-content)] items-center gap-x-2.5 gap-y-1.5">
        {pillsOf(info).map((p) => (
          <div key={p.label} className="contents">
            <div className="flex justify-end">
              <KingdomPill pill={p} long />
            </div>
            <div data-sentence className="max-w-37.5 text-[12px] leading-4 text-balance text-text2">
              {p.label}
            </div>
          </div>
        ))}
      </div>
      {info.note && (
        <span className="max-w-full text-center text-[12px] leading-4 text-balance text-text2">
          <NoteText text={info.note} />
        </span>
      )}
    </div>
  );
}

function KingdomCardTile({
  info,
  picked,
  long,
  onToggle,
}: {
  info: KingdomCardInfo;
  picked: boolean;
  long: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      data-lint-ok="same-size: Jess 2026-12-15 asked that cards in one grid row share a height, rows may differ"
      onClick={onToggle}
      className={`box-border flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-control border p-2.25 text-left text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${picked ? 'border-blue/70 bg-blue-bg ring-1 ring-blue/70' : offClass}`}
    >
      <span className="flex items-start gap-1.5 text-[14px] font-medium">
        <span className="mr-auto">
          {info.name}
          {info.attack && <AttackIcon />}
        </span>
        <CostCoin cost={info.cost} />
      </span>
      {long ? <LongBody info={info} /> : <ShortBody info={info} />}
    </button>
  );
}

/** A tile that opens a small menu under it; `on` highlights it (Random 10 while a deal stands). */
function MenuTile({
  label,
  menuLabel,
  side,
  icon,
  on,
  children,
}: {
  label: string;
  menuLabel: string;
  side: 'left' | 'right';
  icon: ReactNode;
  on?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const { open, setOpen, wrap, button, id } = useMenu();
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-pressed={on}
        onClick={() => setOpen(!open)}
        className={`${tileClass} w-full ${on ? onClass : offClass}`}
      >
        {icon}
        <span>{label}</span>
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          aria-label={menuLabel}
          className={`${menuClass} ${side === 'left' ? 'left-0' : 'right-0'}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export default function KingdomPicker({
  picked,
  onChange,
}: {
  /** The names of the picked cards. */
  picked: readonly string[];
  onChange: (names: string[]) => void;
}) {
  const [sets, setSets] = useState<ReadonlySet<DominionSet>>(new Set(['base', 'intrigue']));
  const [sort, setSort] = useState<KingdomSort>('name');
  const [long, setLong] = useState(false);
  const [dealt, setDealt] = useState(false);
  const shown = sortCards(
    KINGDOM_LIST.filter((c) => sets.has(c.set)),
    sort,
  );
  const inPlay = picked.filter((n) => shown.some((c) => c.name === n));

  const toggleSet = (set: DominionSet) => {
    const next = new Set(sets);
    if (!next.delete(set)) next.add(set);
    setSets(next);
    setDealt(false);
    onChange(picked.filter((n) => next.has(KINGDOM_LIST.find((c) => c.name === n)!.set)));
  };
  const toggleCard = (name: string) => {
    setDealt(false);
    onChange(picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name]);
  };
  const deal = (evenCosts: boolean) => {
    setDealt(true);
    onChange(dealKingdom(shown, evenCosts, Math.random));
  };

  return (
    <section className={setupClass} aria-labelledby="sc-kingdom-title">
      <div className="flex items-baseline justify-between gap-2.5">
        <h2 className={setupTitleClass} id="sc-kingdom-title">
          Kingdom cards
        </h2>
        <span className="text-[12px] font-medium text-text2" aria-live="polite">
          {inPlay.length} of 10
        </span>
      </div>
      <div role="group" aria-label="Sets" className="grid grid-cols-2 gap-2">
        {SETS.map(({ set, label }) => (
          <button
            key={set}
            type="button"
            aria-pressed={sets.has(set)}
            onClick={() => toggleSet(set)}
            className={`min-h-11 cursor-pointer rounded-control border text-[14px] font-medium text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${sets.has(set) ? onClass : offClass}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Choices" className="grid grid-cols-4 gap-2">
        <MenuTile
          label="Sort"
          menuLabel="Sort by"
          side="left"
          icon={
            <Glyph>
              <path d="M5 13V3M5 3L2.5 5.5M5 3l2.5 2.5M11 3v10M11 13l-2.5-2.5M11 13l2.5-2.5" />
            </Glyph>
          }
        >
          {(close) =>
            SORTS.map((key) => (
              <button
                key={key}
                type="button"
                role="menuitemradio"
                aria-checked={sort === key}
                onClick={() => {
                  setSort(key);
                  close();
                }}
                className={`${menuRowClass} ${sort === key ? 'bg-blue-bg' : ''}`}
              >
                <span>{SORT_LABELS[key]}</span>
                <span className="flex w-3.5 text-blue">
                  {sort === key && (
                    <Glyph>
                      <path d="M3 8.5l3.2 3L13 4.5" />
                    </Glyph>
                  )}
                </span>
              </button>
            ))
          }
        </MenuTile>
        <button type="button" onClick={() => setLong(!long)} className={`${tileClass} ${offClass}`}>
          <Glyph>
            <path d="M2.5 4h11M2.5 8h11M2.5 12h7" />
          </Glyph>
          <span>{long ? 'Short description' : 'Long description'}</span>
        </button>
        <MenuTile
          label="Random 10"
          menuLabel="Random 10"
          side="right"
          on={dealt && picked.length > 0}
          icon={<DiceIcon />}
        >
          {(close) =>
            (
              [
                ['Any cards', 'Pick any 10', false],
                ['Even costs', 'Spread across 2, 3, 4, 5 and 6+ coins', true],
              ] as const
            ).map(([label, hint, even]) => (
              <button
                key={label}
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  deal(even);
                }}
                className="flex min-h-11 w-full cursor-pointer flex-col items-start justify-center rounded-lg px-1.5 py-1 text-left"
              >
                <span className="text-[14px] text-text">{label}</span>
                <span className="text-[12px] text-text2">{hint}</span>
              </button>
            ))
          }
        </MenuTile>
        <button
          type="button"
          onClick={() => {
            setDealt(false);
            onChange([]);
          }}
          className={`${tileClass} ${offClass}`}
        >
          <Glyph>
            <path d="M4 4l8 8M12 4l-8 8" />
          </Glyph>
          <span>Clear choices</span>
        </button>
      </div>
      <div
        role="group"
        aria-label="Cards"
        className={`grid gap-2 ${long ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}
      >
        {shown.map((info) => (
          <KingdomCardTile
            key={info.name}
            info={info}
            picked={inPlay.includes(info.name)}
            long={long}
            onToggle={() => toggleCard(info.name)}
          />
        ))}
      </div>
    </section>
  );
}
