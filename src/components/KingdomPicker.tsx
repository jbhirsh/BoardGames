import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useMenu } from '../hooks/useMenu';
import { radioMove } from '../utils/radioMove';
import {
  KINGDOM_SIZE,
  dealKingdom,
  KINGDOM_LIST,
  setsFor,
  SORT_LABELS,
  sortCards,
  type DominionSet,
  type KingdomCardInfo,
  type KingdomSort,
  type Pill,
} from '../utils/kingdomCards';
import { DiceIcon } from './Icons';
import KingdomFullDialog from './KingdomFullDialog';
import { AttackIcon, CostCoin, KingdomPill, PillRow } from './KingdomPills';
import { setupClass } from './scorePadClasses';
import { menuRowClass } from './timerClasses';

/**
 * Dominion's Kingdom picker on the setup card: tap ten, or deal (random or by
 * cost). The pad scores scoring picks. Sort, View and `onlyChosen` change the
 * listing.
 */

const SETS: readonly { set: DominionSet; label: string }[] = [
  { set: 'base', label: 'Dominion' },
  { set: 'intrigue', label: 'Intrigue' },
];
const SORTS = Object.keys(SORT_LABELS) as KingdomSort[];
/** What each card shows: its icons, its words, or the icons with their words beside them. */
type KingdomView = 'icons' | 'words' | 'both';
const VIEWS: readonly { view: KingdomView; label: string }[] = [
  { view: 'icons', label: 'Icons' },
  { view: 'words', label: 'Descriptions' },
  { view: 'both', label: 'Icons + descriptions' },
];

/** Words show from tablet up; phones use icons, with screen-reader words. */
const tileLabelClass = 'sr-only sm:not-sr-only';
const tileClass =
  'flex h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-control border px-0.5 py-1 text-center text-[12px] leading-[1.15] font-medium text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue sm:h-13.5';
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

/** "trash", "card" and "Action" as pill icons; words stay for screen readers. */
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

/** The least space, in px, between two pills sharing a line. */
const MERGE_GAP = 16;

/** A card's pills as authored: its rows, joined into one when they all fit on a line. */
function ShortBody({ info }: { info: KingdomCardInfo }) {
  const body = useRef<HTMLDivElement>(null);
  const mergeable = info.rows.length > 1 && pillsOf(info).filter((p) => !p.count).length > 1;
  const [merged, setMerged] = useState(mergeable);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!merged) return;
    // Joined rows keep to one line only if no pill wraps and there is air between them.
    const pills = [...body.current!.querySelectorAll<HTMLElement>('[role="img"]')];
    const used = pills.reduce((sum, p) => sum + p.getBoundingClientRect().width, 0);
    const fits =
      pills.every((p) => p.offsetTop === pills[0]!.offsetTop) &&
      used + (pills.length - 1) * MERGE_GAP <= body.current!.clientWidth;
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
        <div className="flex w-full flex-wrap items-center justify-evenly gap-1">
          {info.rows.map((row, i) => (
            <PillRow key={i} row={row} />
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
        <span className="w-full text-center text-[14px] leading-5 text-text dark:text-text2">
          <NoteText text={info.note} />
        </span>
      )}
    </div>
  );
}

/** Pills right-aligned and sentences left-aligned on a middle line, each centered. */
function LongBody({ info }: { info: KingdomCardInfo }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3">
      <div className="grid w-full grid-cols-[minmax(max-content,1fr)_minmax(0,1fr)] items-center gap-x-2 gap-y-3">
        {pillsOf(info).map((p) => (
          <div key={p.label} className="contents">
            <div className="flex justify-end">
              <KingdomPill pill={p} />
            </div>
            <div className="text-[14px] leading-5 text-text dark:text-text2">{p.label}</div>
          </div>
        ))}
      </div>
      {info.note && (
        <span className="max-w-full text-center text-[14px] leading-5 text-balance text-text dark:text-text2">
          <NoteText text={info.note} />
        </span>
      )}
    </div>
  );
}

/** Each pill's sentence on its own line, with no pills. */
function WordsBody({ info }: { info: KingdomCardInfo }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-2">
      {pillsOf(info).map((p) => (
        <p key={p.label} className="text-[14px] leading-5 text-text dark:text-text2">
          {p.label}
        </p>
      ))}
      {info.note && (
        <p className="text-[14px] leading-5 text-text dark:text-text2">
          <NoteText text={info.note} />
        </p>
      )}
    </div>
  );
}

/** Memoized, so a tap draws the card it changes and not all 52. */
const KingdomCardTile = memo(function KingdomCardTile({
  info,
  picked,
  view,
  onToggle,
}: {
  info: KingdomCardInfo;
  picked: boolean;
  view: KingdomView;
  /** Kept between renders, or every card is drawn again. */
  onToggle: (name: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      data-lint-ok="same-size: Jess 2026-12-15 asked that cards in one grid row share a height, rows may differ"
      onClick={() => onToggle(info.name)}
      className={`box-border flex min-w-0 cursor-pointer flex-col gap-2 rounded-control border px-2.25 py-2.75 text-left text-text ${spanClass(info, view)} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue dark:text-text/80 ${picked ? 'border-blue/70 bg-blue-bg ring-1 ring-blue/70' : offClass}`}
    >
      <span className="flex items-start gap-2 text-[14px] font-medium">
        <span className="mr-auto">
          {info.name}
          {info.attack && <AttackIcon />}
        </span>
        <CostCoin cost={info.cost} />
      </span>
      {view === 'both' ? (
        <LongBody info={info} />
      ) : view === 'words' ? (
        <WordsBody info={info} />
      ) : (
        <ShortBody info={info} />
      )}
    </button>
  );
});

/** Icon view columns: two where a phone pill is too wide; four-pill rows always. */
const spanClass = (info: KingdomCardInfo, view: KingdomView): string => {
  if (view !== 'icons') return '';
  if (info.wide) return 'col-span-2';
  return pillsOf(info).some((p) => p.wide) ? 'col-span-2 sm:col-span-1' : '';
};

/** A tile that opens a small menu under it; `on` highlights it (Deal 10 while a deal stands). */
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
  const menu = useRef<HTMLDivElement>(null);
  const items = () => [...menu.current!.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  // Opening moves into the menu, on the chosen row if there is one; arrows then move along it.
  useEffect(() => {
    if (!open) return;
    const rows = items();
    (rows.find((row) => row.getAttribute('aria-checked') === 'true') ?? rows[0]).focus();
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    const rows = items();
    const to = radioMove(e.key, rows.indexOf(document.activeElement as HTMLElement), rows.length);
    if (to === null) return;
    e.preventDefault();
    rows[to].focus();
  };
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
        <span className={tileLabelClass}>{label}</span>
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          tabIndex={-1}
          onKeyDown={onKeyDown}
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
  expansion = false,
  onlyChosen = false,
}: {
  /** The names of the picked cards. */
  picked: readonly string[];
  onChange: (names: string[]) => void;
  /** On Intrigue's page: both sets, with the chips to choose between them. Otherwise the base game alone, with no chips. */
  expansion?: boolean;
  /** Only the picked cards in the list. */
  onlyChosen?: boolean;
}) {
  const [sets, setSets] = useState<ReadonlySet<DominionSet>>(new Set(setsFor(expansion)));
  const [sort, setSort] = useState<KingdomSort>('name');
  const [view, setView] = useState<KingdomView>('both');
  const [dealt, setDealt] = useState(false);
  const [full, setFull] = useState(false);
  // "Game" only tells two sets apart, so it goes when one set is showing.
  const sorts = sets.size > 1 ? SORTS : SORTS.filter((key) => key !== 'set');
  const activeSort = sorts.includes(sort) ? sort : 'name';
  const shown = sortCards(
    KINGDOM_LIST.filter((c) => sets.has(c.set)),
    activeSort,
  );
  const inPlay = picked.filter((n) => shown.some((c) => c.name === n));
  const listed = onlyChosen ? shown.filter((c) => inPlay.includes(c.name)) : shown;

  const toggleSet = (set: DominionSet) => {
    const next = new Set(sets);
    if (!next.delete(set)) next.add(set);
    setSets(next);
    setDealt(false);
    onChange(picked.filter((n) => next.has(KINGDOM_LIST.find((c) => c.name === n)!.set)));
  };
  const toggleCard = (name: string) => {
    setDealt(false);
    if (!picked.includes(name) && inPlay.length >= KINGDOM_SIZE) {
      setFull(true);
      return;
    }
    onChange(picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name]);
  };
  // The cards' one handler, which taps with the picks as last drawn.
  const toggle = useRef(toggleCard);
  useLayoutEffect(() => {
    toggle.current = toggleCard;
  });
  const onToggle = useCallback((name: string) => toggle.current(name), []);
  const deal = (evenCosts: boolean) => {
    setDealt(true);
    onChange(dealKingdom(shown, evenCosts, Math.random));
  };

  return (
    <section className={setupClass} aria-label="Kingdom cards">
      {full && <KingdomFullDialog onClose={() => setFull(false)} />}
      {expansion && (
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
      )}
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
            sorts.map((key) => (
              <button
                key={key}
                type="button"
                role="menuitemradio"
                aria-checked={activeSort === key}
                onClick={() => {
                  setSort(key);
                  close();
                }}
                className={`${menuRowClass} ${activeSort === key ? 'bg-blue-bg' : ''}`}
              >
                <span>{SORT_LABELS[key]}</span>
                <span className="flex w-3.5 text-blue">
                  {activeSort === key && (
                    <Glyph>
                      <path d="M3 8.5l3.2 3L13 4.5" />
                    </Glyph>
                  )}
                </span>
              </button>
            ))
          }
        </MenuTile>
        <MenuTile
          label="View"
          menuLabel="Show cards as"
          side="left"
          icon={
            <Glyph>
              <path d="M2.5 4h11M2.5 8h11M2.5 12h7" />
            </Glyph>
          }
        >
          {(close) =>
            VIEWS.map(({ view: key, label }) => (
              <button
                key={key}
                type="button"
                role="menuitemradio"
                aria-checked={view === key}
                onClick={() => {
                  setView(key);
                  close();
                }}
                className={`${menuRowClass} ${view === key ? 'bg-blue-bg' : ''}`}
              >
                <span>{label}</span>
                <span className="flex w-3.5 text-blue">
                  {view === key && (
                    <Glyph>
                      <path d="M3 8.5l3.2 3L13 4.5" />
                    </Glyph>
                  )}
                </span>
              </button>
            ))
          }
        </MenuTile>
        <MenuTile label="Deal 10" menuLabel="Deal 10" side="right" on={dealt && picked.length > 0} icon={<DiceIcon />}>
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
            <path d="M2.5 8a5.5 5.5 0 1 0 1.8-4.07M2.5 2.5v3h3" />
          </Glyph>
          <span className={tileLabelClass}>Clear choices</span>
        </button>
      </div>
      <div
        role="group"
        aria-label="Cards"
        className={`grid gap-2 ${view === 'icons' ? 'grid-flow-dense grid-cols-2 2xl:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}
      >
        {listed.map((info) => (
          <KingdomCardTile
            key={info.name}
            info={info}
            picked={inPlay.includes(info.name)}
            view={view}
            onToggle={onToggle}
          />
        ))}
      </div>
      {onlyChosen && listed.length === 0 && (
        <p className="py-4 text-center text-[14px] text-text2">Nothing chosen yet</p>
      )}
    </section>
  );
}
