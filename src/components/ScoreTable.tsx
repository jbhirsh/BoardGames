import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { entered, fieldPoints, pressKey, sumText, timesOf, type PadKey } from '../utils/pad';
import { rowRules } from '../utils/rowRules';
import { num, showScore } from '../utils/scoreInput';
import RowRulesSheet from './RowRulesSheet';
import ScoreKeys from './ScoreKeys';
import { must, present } from '../../shared/must.ts';
import { SheetBody, SheetHead, SheetPlaces, type Seat, type Square, type Zooms } from './ScoreSheetParts';
import { fitInTab } from './fitInTab';

export type { Seat, Square };

/** Between the open square and the keys under it, in px. */
const KEYS_GAP = 12;

/** How much of a square the keys are over, or would be once it's scrolled to. Beside the sheet they never are. */
function covered(keys: HTMLElement, square: HTMLElement): number {
  const over = keys.getBoundingClientRect();
  const { left, bottom } = square.getBoundingClientRect();
  return over.left <= left ? Math.max(0, bottom - over.top) : 0;
}

/** A longer row name than this, with no short one, takes more lines and a wider column. */
const LONG_NAME = 9;
/** About a letter's width in a player's name, and the widest a column gets for one, in the sheet's ems. */
const LETTER = 0.55;
const WIDEST = 6;
/** The most players whose totals are drawn large. */
const FEW = 3;

/** What a key pressed on the open square does, or null when it is nothing of the sheet's. */
function sheetKey(
  key: string,
  field: PadField,
): 'next' | 'close' | 'up' | 'down' | 'left' | 'right' | { press: PadKey } | null {
  const moves = {
    Enter: 'next',
    Escape: 'close',
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  } as const;
  if (Object.hasOwn(moves, key)) return moves[key as keyof typeof moves];
  if (field.input === 'tick' || field.input === 'holder') return null;
  if (key === 'Backspace') return { press: 'delete' };
  const signed = (field.input === 'tickets' && !field.cards && /^[+-]$/.test(key)) || (field.negative && key === '-');
  return /^\d$/.test(key) || signed ? { press: key as PadKey } : null;
}

/** With the keys at the foot, the sheet takes what they or its panel leave of a phone's screen. */
function dockedClass(docked: boolean, hasPanel: boolean): string {
  if (!docked) return '';
  return hasPanel
    ? 'max-[1344px]:max-h-[calc(100svh-var(--panel))]'
    : 'max-[1344px]:max-h-[calc(100svh-184px-10em-env(safe-area-inset-bottom,0px))]';
}

/** What a tap is for itself, so it isn't one on empty space. */
const PRESSABLE = 'a, button, input, summary, [data-testid="score-keys"]';

/**
 * The score sheet: players across, what scores down. A tapped square opens its keys (ScoreKeys).
 * Next goes down the column, then to the next player. With a `panel` (Azul's), it opens that, which
 * says where Next goes.
 */
export default function ScoreTable({
  fields,
  seats,
  unit,
  rules,
  open,
  onOpen,
  onValue,
  onHold,
  onDone,
  onNew,
  inline = false,
  panel,
  pictures,
  zooms,
  picked,
  onPick,
}: {
  fields: readonly PadField[];
  seats: readonly Seat[];
  /** What the points are called: "VP". */
  unit: string;
  /** The game's Scoring Rules, which each row's name opens its own lines of. */
  rules: { lines: readonly RuleLine[]; slug: string; part?: string };
  /** The square being filled in. */
  open: Square | null;
  onOpen: (square: Square | null) => void;
  /** These three are the keys', so a sheet with a `panel` needs none. */
  onValue?: (seat: number, id: string, text: string) => void;
  onHold?: (seat: number, id: string, held: boolean) => void;
  /** Past the last square. */
  onDone?: () => void;
  onNew: () => void;
  /** Inside a pop-up: the keys sit under the sheet, not at the foot of the screen. */
  inline?: boolean;
  /** Fills in the open square, in place of the keys: Azul's wall. It takes the focus while it's open. */
  panel?: { keys: ReactNode; ref: RefObject<HTMLDivElement | null> };
  /** Pictures that change with the game, by row id, in place of a row's icon. */
  pictures?: Readonly<Record<string, ReactNode>>;
  /** The rows whose picture opens a closer look. */
  zooms?: Zooms;
  /** The column highlighted while no square is open. The winners' when absent. */
  picked?: number;
  /** Makes each player's name a button that highlights their column. */
  onPick?: (seat: number) => void;
}) {
  const whole = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const cell = useRef<HTMLButtonElement>(null);
  const ownKeys = useRef<HTMLDivElement>(null);
  const keys = panel?.ref ?? ownKeys;
  // A digit replaces what a square just opened had.
  const [fresh, setFresh] = useState(true);
  const [about, setAbout] = useState<PadField | null>(null);
  const at = open && fields[open.row] && seats[open.seat] ? open : null;
  const field = at && must(fields[at.row]);
  const seat = at && must(seats[at.seat]);
  const isOpen = at !== null;
  const docked = isOpen && !inline;
  const row = at?.row;
  const column = at?.seat;
  const hasPanel = panel !== undefined;
  const litColumn = column ?? picked;
  const isLit = (s: Seat, i: number) => (litColumn === undefined ? s.won === true : litColumn === i);

  // The sheet above a panel takes what the panel leaves of a phone's screen.
  useLayoutEffect(() => {
    if (!docked || !hasPanel) return;
    const [above, below] = [present(sheet.current), present(keys.current)];
    const fit = () => above.style.setProperty('--panel', `${below.offsetHeight}px`);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(below);
    return () => ro.disconnect();
  }, [docked, hasPanel, row, column, keys]);

  // The sheet stays where it is when the keys open, unless they would cover the square. Then it moves up by just
  // enough, never past the top of the screen.
  useEffect(() => {
    const table = present(sheet.current);
    const square = cell.current;
    if (!square) {
      table.style.maxHeight = '';
      return;
    }
    (hasPanel ? present(keys.current) : square).focus({ preventScroll: true });
    const tab = square.closest('[data-helper-panel]');
    if (tab) fitInTab(tab, table, present(keys.current));
    else {
      const hidden = docked ? covered(present(keys.current), square) : 0;
      if (hidden) window.scrollBy(0, Math.min(hidden + KEYS_GAP, table.getBoundingClientRect().top));
    }
    (square as Partial<Element>).scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (!hasPanel) return;
    // A panel takes the focus with it when it closes, so its square has it back.
    return () => {
      if (document.activeElement === document.body) square.focus({ preventScroll: true });
    };
  }, [row, column, docked, hasPanel, keys]);

  // A tap on empty space closes the keys. A scroll ends in no pointerup. iOS sends no click for a tap on what
  // can't be pressed.
  useEffect(() => {
    if (!isOpen) return;
    const tapped = (e: PointerEvent) => {
      const over = [...document.querySelectorAll('[role="dialog"]')].some((d) => !d.contains(whole.current));
      if (over || (e.target as Element).closest(PRESSABLE)) return;
      onOpen(null);
    };
    document.addEventListener('pointerup', tapped);
    return () => document.removeEventListener('pointerup', tapped);
  }, [isOpen, onOpen]);

  // The open square hears Escape itself, but not while a panel has the focus.
  useEffect(() => {
    if (!isOpen || !hasPanel) return;
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) onOpen(null);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [isOpen, hasPanel, onOpen]);

  const go = (next: Square | null) => {
    setFresh(true);
    onOpen(next);
  };
  /** The next row down with something to enter, or null at the foot of the column. */
  const below = (from: number, step = 1): number | null => {
    for (let r = from + step; fields[r]; r += step) if (must(fields[r]).input !== 'set') return r;
    return null;
  };
  const next = (): Square | null => {
    const down = below(present(at).row);
    if (down !== null) return { ...present(at), row: down };
    return present(at).seat + 1 < seats.length ? { row: present(below(-1)), seat: present(at).seat + 1 } : null;
  };
  const onward = () => {
    const to = next();
    go(to);
    if (!to) must(onDone)();
  };
  const press = (key: PadKey) => {
    must(onValue)(
      present(at).seat,
      present(field).id,
      pressKey(present(field), entered(present(field), present(seat).values), key, fresh),
    );
    setFresh(false);
  };
  const choose = (n: number) => {
    if (present(field).input === 'holder') must(onHold)(present(at).seat, present(field).id, n === 1);
    else must(onValue)(present(at).seat, present(field).id, String(n));
  };

  const typed = (e: KeyboardEvent) => {
    if (!at || e.metaKey || e.ctrlKey || e.altKey) return;
    const act = sheetKey(e.key, present(field));
    if (act === null) return;
    const move = (to: Square | null) => {
      if (to && seats[to.seat]) go(to);
    };
    const up = below(at.row, -1);
    const down = below(at.row);
    if (act === 'next') onward();
    else if (act === 'close') {
      // The review sheet around a preview would close on it too.
      e.stopPropagation();
      go(null);
    } else if (act === 'up') move(up === null ? null : { ...at, row: up });
    else if (act === 'down') move(down === null ? null : { ...at, row: down });
    else if (act === 'left') move({ ...at, seat: at.seat - 1 });
    else if (act === 'right') move({ ...at, seat: at.seat + 1 });
    else press(act.press);
    e.preventDefault();
  };

  const own = rowRules(fields, rules.lines);
  /** What one is worth, for a row the rules have no line about. */
  const worth = (f: PadField) => sumText(f, {}, unit);
  const few = seats.length <= FEW;
  const long = fields.some((f) => (f.short ?? f.label).length > LONG_NAME);
  // In ems, so larger text gets wider columns, and the sheet scrolls sideways once they don't fit.
  const nameWidth = long ? 9 : 7;
  const names = seats.map((s) => (few ? s.name : s.name.replace(/^Player (?=\d)/, 'P')));
  // A name wraps between its words, so a column is as wide as the longest one.
  const letters = Math.max(...names.flatMap((n) => n.split(/\s/)).map((w) => w.length));
  const seatWidth = Math.min(WIDEST, Math.max(few ? 4 : 2.75, letters * LETTER));
  const width = `${nameWidth + seats.length * seatWidth}em`;
  return (
    // A screen tall while the keys are at its foot: room to bring the sheet to the top.
    <div
      ref={whole}
      data-score-sheet={inline ? undefined : ''}
      className={`relative ${docked ? 'max-[1344px]:min-h-svh' : ''}`}
    >
      <div
        ref={sheet}
        className={`relative scrollbar-none overflow-auto text-[16px] [&::-webkit-scrollbar]:hidden ${dockedClass(docked, hasPanel)}`}
      >
        <table className="w-full table-fixed border-separate border-spacing-0" style={{ minWidth: width }}>
          <caption className="sr-only">Scores by category</caption>
          <colgroup>
            <col style={{ width: `${nameWidth}em` }} />
            {seats.map((s) => (
              <col key={s.id} />
            ))}
          </colgroup>
          <SheetHead seats={seats} names={names} few={few} isLit={isLit} onPick={onPick} onNew={onNew} />
          <SheetBody
            fields={fields}
            seats={seats}
            own={own}
            worth={worth}
            onAbout={setAbout}
            pictures={pictures}
            zooms={zooms}
            at={at}
            isLit={isLit}
            cell={cell}
            nameWidth={nameWidth}
            onSquare={go}
            onKeyDown={panel ? undefined : typed}
          />
          {seats.some((s) => s.place) && <SheetPlaces seats={seats} isLit={isLit} />}
        </table>
      </div>
      {panel?.keys}
      {field && !panel && (
        <ScoreKeys
          key={field.id}
          field={field}
          player={present(seat).name}
          values={present(seat).values}
          unit={unit}
          held={present(seat).holds.includes(field.id)}
          result={
            field.doubles
              ? `×${timesOf(field, present(seat).values)}`
              : showScore(
                  field.counted
                    ? num(entered(field, present(seat).values))
                    : fieldPoints(field, present(seat).values, present(seat).holds.includes(field.id)),
                )
          }
          last={next() === null}
          onKey={press}
          onChoose={choose}
          onNext={onward}
          inline={inline}
          ref={ownKeys}
        />
      )}
      {about && (
        <RowRulesSheet
          field={about}
          worth={worth(about)}
          lines={must(own.get(about.id))}
          slug={rules.slug}
          part={rules.part}
          onClose={() => setAbout(null)}
        />
      )}
    </div>
  );
}
