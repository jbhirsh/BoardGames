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
  dealKingdom,
  KINGDOM_LIST,
  setsFor,
  SORT_LABELS,
  sortCards,
  type DominionSet,
  type KingdomCardInfo,
  type KingdomSort,
} from '../utils/kingdomCards';
import { CardCredit } from './CardPictures';
import { DiceIcon } from './Icons';
import KingdomCard, { cardCornerClass } from './KingdomCard';
import { tapTargetBorderedClass } from './sharedClasses';
import { menuRowClass } from './timerClasses';
import { must, present } from '../../shared/must.ts';

/**
 * The list in Dominion's Kingdom pop-up (`KingdomSheet`): tap whole cards, or deal ten (random or by
 * cost). Sort, Size and `onlyChosen` change the listing.
 */

const SETS: readonly { set: DominionSet; label: string }[] = [
  { set: 'base', label: 'Dominion' },
  { set: 'intrigue', label: 'Intrigue' },
];
const SORTS = Object.keys(SORT_LABELS) as KingdomSort[];

/** Words show from tablet up; phones use icons, with screen-reader words. */
const tileLabelClass = 'sr-only sm:not-sr-only';
const tileClass =
  'flex h-10 cursor-pointer flex-col items-center justify-center gap-1 rounded-control border px-0.5 py-1 text-center text-[12px] leading-[1.15] font-medium text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue sm:h-13.5';
const onClass = 'border-blue-tint/40 bg-blue-bg';
const offClass = 'border-border bg-bg2';
const menuClass =
  'absolute top-full z-10 mt-2 flex w-56 flex-col rounded-xl border border-border bg-surface p-1 shadow-(--shadow-md)';

function Glyph({ strokeWidth = '1.4', children }: { strokeWidth?: string; children: ReactNode }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** One choice in the Sort or Size menu, the one in use ticked. */
function MenuChoice({ on, label, onPick }: { on: boolean; label: string; onPick: () => void }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={on}
      onClick={onPick}
      className={`${menuRowClass} ${on ? 'bg-blue-bg' : ''}`}
    >
      <span>{label}</span>
      <span className="flex w-3.5 text-blue">
        {on && (
          <Glyph>
            <path d="M3 8.5l3.2 3L13 4.5" />
          </Glyph>
        )}
      </span>
    </button>
  );
}

/** A whole card to tap. Memoized, so a tap draws the card it changes and not all 52. */
const KingdomCardTile = memo(function KingdomCardTile({
  info,
  picture,
  picked,
  onToggle,
}: {
  info: KingdomCardInfo;
  picture: string | undefined;
  picked: boolean;
  /** Kept between renders, or every card is drawn again. */
  onToggle: (name: string) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${info.title}, costs ${info.cost}. ${info.does.join('. ')}`}
      aria-pressed={picked}
      onClick={() => onToggle(info.name)}
      className={`relative block cursor-pointer ${cardCornerClass} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${picked ? 'ring-3 ring-blue-fill' : ''}`}
    >
      <KingdomCard card={info} picture={picture} />
      {picked && (
        <span className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-blue-fill text-on-fill ring-2 ring-surface">
          <Glyph strokeWidth="2.2">
            <path d="M3.5 8.5l3 3L12.5 5" />
          </Glyph>
        </span>
      )}
    </button>
  );
});

/** A tile that opens a small menu under it. */
function MenuTile({
  label,
  menuLabel,
  side,
  icon,
  children,
}: {
  label: string;
  menuLabel: string;
  side: 'left' | 'right';
  icon: ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const { open, setOpen, wrap, button, id } = useMenu();
  const menu = useRef<HTMLDivElement>(null);
  const items = () => [...present(menu.current).querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  // Opening moves into the menu, on the chosen row if there is one; arrows then move along it.
  useEffect(() => {
    if (!open) return;
    const rows = items();
    must(rows.find((row) => row.getAttribute('aria-checked') === 'true') ?? rows[0]).focus();
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    const rows = items();
    const to = radioMove(e.key, rows.indexOf(document.activeElement as HTMLElement), rows.length);
    if (to === null) return;
    e.preventDefault();
    must(rows[to]).focus();
  };
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className={`${tileClass} ${tapTargetBorderedClass} w-full ${offClass}`}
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
  pictures,
  sort,
  onSort,
  onChange,
  onToggle,
  expansion,
  onlyChosen = false,
}: {
  /** The names of the picked cards. */
  picked: readonly string[];
  /** The cards' pictures by name, or null while they load. */
  pictures: ReadonlyMap<string, string> | null;
  sort: KingdomSort;
  onSort: (sort: KingdomSort) => void;
  onChange: (names: string[]) => void;
  /** A tap on a card. */
  onToggle: (name: string) => void;
  /** On Intrigue's page: both sets, with the chips to choose between them. Otherwise the base game alone, with no chips. */
  expansion: boolean;
  /** Only the picked cards in the list. */
  onlyChosen?: boolean;
}) {
  const [sets, setSets] = useState<ReadonlySet<DominionSet>>(new Set(setsFor(expansion)));
  const [large, setLarge] = useState(false);
  // "Game" only tells two sets apart, so it goes when one set is showing.
  const sorts = sets.size > 1 ? SORTS : SORTS.filter((key) => key !== 'set');
  const activeSort = sorts.includes(sort) ? sort : 'name';
  const shown = sortCards(
    KINGDOM_LIST.filter((c) => sets.has(c.set)),
    activeSort,
  );
  const listed = onlyChosen ? shown.filter((c) => picked.includes(c.name)) : shown;

  const toggleSet = (set: DominionSet) => {
    const next = new Set(sets);
    if (!next.delete(set)) next.add(set);
    setSets(next);
    onChange(picked.filter((n) => next.has(must(KINGDOM_LIST.find((c) => c.name === n)).set)));
  };
  // The cards' one handler, which taps with the picks as last drawn.
  const latest = useRef(onToggle);
  useLayoutEffect(() => {
    latest.current = onToggle;
  });
  const toggle = useCallback((name: string) => latest.current(name), []);

  return (
    <section className="flex flex-col gap-4" aria-label="Kingdom cards">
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
              <MenuChoice
                key={key}
                on={activeSort === key}
                label={SORT_LABELS[key]}
                onPick={() => {
                  onSort(key);
                  close();
                }}
              />
            ))
          }
        </MenuTile>
        <MenuTile
          label="Size"
          menuLabel="Card size"
          side="left"
          icon={
            <Glyph>
              <path d="M2.5 2.5h4.5v11H2.5zM9 2.5h4.5v11H9z" />
            </Glyph>
          }
        >
          {(close) =>
            [false, true].map((size) => (
              <MenuChoice
                key={String(size)}
                on={large === size}
                label={size ? 'Large cards' : 'Small cards'}
                onPick={() => {
                  setLarge(size);
                  close();
                }}
              />
            ))
          }
        </MenuTile>
        <MenuTile label="Deal 10" menuLabel="Deal 10" side="right" icon={<DiceIcon />}>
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
                  onChange(dealKingdom(shown, even, Math.random));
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
          onClick={() => onChange([])}
          className={`${tileClass} ${tapTargetBorderedClass} ${offClass}`}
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
        className={`grid ${large ? 'grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4' : 'grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3'}`}
      >
        {listed.map((info) => (
          <KingdomCardTile
            key={info.name}
            info={info}
            picture={pictures?.get(info.name)}
            picked={picked.includes(info.name)}
            onToggle={toggle}
          />
        ))}
      </div>
      {onlyChosen && listed.length === 0 && (
        <p className="py-4 text-center text-[14px] text-text2">Nothing chosen yet</p>
      )}
      <CardCredit />
    </section>
  );
}
