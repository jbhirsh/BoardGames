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
import { entered, fieldPoints, pressKey, sumText, timesOf, type PadKey, type PadValues } from '../utils/pad';
import { rowRules } from '../utils/rowRules';
import { num, showScore } from '../utils/scoreInput';
import PadIcon, { TrainCars } from './PadIcon';
import RowRulesSheet from './RowRulesSheet';
import { ScoreIcon } from './ScoreIcons';
import ScoreKeys from './ScoreKeys';
import { TEAM_TEXT } from './timerClasses';
import { must, present } from '../../shared/must.ts';

/** A column of the sheet: a player, or the whole table. */
export interface Seat {
  id: number;
  name: string;
  values: PadValues;
  /** The `holder` rows this player holds the card of. */
  holds: readonly string[];
  total: number;
  /** Their place, "1st", once the game is scored. */
  place?: string;
  won?: boolean;
}

/** A square: its row and its column. */
export interface Square {
  row: number;
  seat: number;
}

/** Between the open square and the keys under it, in px. */
const KEYS_GAP = 12;

/** How much of a square the keys are over, or would be once it's scrolled to. Beside the sheet they never are. */
function covered(keys: HTMLElement, square: HTMLElement): number {
  const over = keys.getBoundingClientRect();
  const { left, bottom } = square.getBoundingClientRect();
  return over.left <= left ? Math.max(0, bottom - over.top) : 0;
}

const ringClass = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue';
/** The names column stays put while a big table's columns scroll under it. */
const pinnedClass = 'sticky left-0 bg-bg';

/** A longer row name than this, with no short one, takes more lines and a wider column. */
const LONG_NAME = 9;
/** About a letter's width in a player's name, and the widest a column gets for one, in the sheet's ems. */
const LETTER = 0.55;
const WIDEST = 6;
/** The most players whose totals are drawn large. */
const FEW = 3;

/** What a tap is for itself, so it isn't one on empty space. */
const PRESSABLE = 'a, button, input, summary, [data-testid="score-keys"]';

/** A row's picture and its short name; a route's cars go under its name. */
function RowName({
  field,
  opens,
  picture,
  wide,
}: {
  field: PadField;
  opens: boolean;
  picture?: ReactNode;
  wide: boolean;
}) {
  const name = (
    <span
      className={`min-w-0 text-[14px] leading-[calc(10/7)] font-medium wrap-break-word text-text ${opens ? 'underline decoration-text3 decoration-dotted underline-offset-4' : ''}`}
    >
      {field.short ?? field.label}
    </span>
  );
  if (field.cars)
    return (
      <span className="flex flex-col gap-1">
        {name}
        <TrainCars count={field.cars} />
      </span>
    );
  return (
    <span className={`flex min-w-0 items-center ${wide ? 'gap-1.5' : 'gap-1'}`}>
      {(picture || field.icon) && (
        <span className="grid size-7 flex-none place-items-center">
          {picture ?? (field.icon && <PadIcon icon={field.icon} />)}
        </span>
      )}
      {name}
    </span>
  );
}

/** What a square shows: its points, a count for a row only another uses, or nothing yet. */
function shown(field: PadField, seat: Seat): string | null {
  if (field.input === 'holder') return seat.holds.includes(field.id) ? String(must(field.points).each) : null;
  const text = entered(field, seat.values);
  if (field.doubles) return num(text) ? `×${timesOf(field, seat.values)}` : text || null;
  if (field.counted) return text || null;
  const points = fieldPoints(field, seat.values);
  if (field.input === 'set') return points ? String(points) : null;
  return text === '' ? null : showScore(points);
}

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
    const square = cell.current;
    if (!square) return;
    (hasPanel ? present(keys.current) : square).focus({ preventScroll: true });
    const hidden = docked ? covered(present(keys.current), square) : 0;
    if (hidden) window.scrollBy(0, Math.min(hidden + KEYS_GAP, present(sheet.current).getBoundingClientRect().top));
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
    const { key } = e;
    const move = (to: Square | null) => {
      if (to && seats[to.seat]) go(to);
    };
    const up = below(at.row, -1);
    const down = below(at.row);
    if (key === 'Enter') onward();
    else if (key === 'Escape') {
      // The review sheet around a preview would close on it too.
      e.stopPropagation();
      go(null);
    } else if (key === 'ArrowUp') move(up === null ? null : { ...at, row: up });
    else if (key === 'ArrowDown') move(down === null ? null : { ...at, row: down });
    else if (key === 'ArrowLeft') move({ ...at, seat: at.seat - 1 });
    else if (key === 'ArrowRight') move({ ...at, seat: at.seat + 1 });
    else if (present(field).input === 'tick' || present(field).input === 'holder') return;
    else if (key === 'Backspace') press('delete');
    else if (
      /^\d$/.test(key) ||
      (present(field).input === 'tickets' && !present(field).cards && /^[+-]$/.test(key)) ||
      (present(field).negative && key === '-')
    )
      press(key as PadKey);
    else return;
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
  const Head = onPick ? 'button' : 'span';
  return (
    // A screen tall while the keys are at its foot: room to bring the sheet to the top.
    <div
      ref={whole}
      data-score-sheet={inline ? undefined : ''}
      className={`relative ${docked ? 'max-[1344px]:min-h-svh' : ''}`}
    >
      <div
        ref={sheet}
        className={`relative scrollbar-none overflow-auto text-[16px] [&::-webkit-scrollbar]:hidden ${docked ? (hasPanel ? 'max-[1344px]:max-h-[calc(100svh-var(--panel))]' : 'max-[1344px]:max-h-[calc(100svh-184px-10em-env(safe-area-inset-bottom,0px))]') : ''}`}
      >
        <table className="w-full table-fixed border-separate border-spacing-0" style={{ minWidth: width }}>
          <caption className="sr-only">Scores by category</caption>
          <colgroup>
            <col style={{ width: `${nameWidth}em` }} />
            {seats.map((s) => (
              <col key={s.id} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <td className={`${pinnedClass} top-0 z-3 p-0 align-bottom`}>
                <button
                  type="button"
                  aria-label="New game"
                  onClick={onNew}
                  className={`mb-1 grid size-11 cursor-pointer items-center rounded-control text-text2 ${ringClass}`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4.75 4v5h5M5.35 9A7.5 7.5 0 1 1 4.45 13" />
                  </svg>
                </button>
              </td>
              {seats.map((s, i) => {
                const lit = isLit(s, i);
                return (
                  <th key={s.id} scope="col" className="sticky top-0 z-2 h-20 bg-bg p-0 font-normal">
                    <Head
                      {...(onPick && { type: 'button', 'aria-pressed': lit, onClick: () => onPick(i) })}
                      className={`flex size-full flex-col items-center justify-end gap-1 rounded-t-panel px-0.5 pt-3 ${few ? 'pb-3' : 'pb-4'} ${lit ? 'bg-surface' : ''} ${onPick ? `cursor-pointer ${ringClass}` : ''}`}
                    >
                      <span
                        className={`max-w-full text-center text-[14px] leading-[calc(10/7)] font-semibold wrap-break-word ${TEAM_TEXT[i % TEAM_TEXT.length]}`}
                        data-lint-input
                      >
                        {names[i]}
                        {s.won && (
                          <ScoreIcon
                            kind="winner"
                            className="ml-1 inline-block size-3.5 fill-current align-[-2px] text-crown"
                          />
                        )}
                      </span>
                      <span
                        data-testid="player-total"
                        className={`leading-none font-bold tabular-nums ${few ? 'text-[30px]' : 'text-[22px]'} ${lit ? 'text-text' : 'text-text2'}`}
                      >
                        {showScore(s.total)}
                      </span>
                    </Head>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {fields.map((f, r) => (
              <tr key={f.id}>
                <th scope="row" className={`${pinnedClass} z-1 h-11 p-0 text-left font-normal`} aria-label={f.label}>
                  {must(own.get(f.id)).length > 0 || worth(f) ? (
                    <button
                      type="button"
                      aria-label={`${f.short ?? f.label}, how it scores`}
                      aria-haspopup="dialog"
                      onClick={() => setAbout(f)}
                      className={`flex min-h-11 w-full cursor-pointer items-center rounded-control py-1 text-left ${ringClass}`}
                    >
                      <RowName field={f} picture={pictures?.[f.id]} wide={pictures !== undefined} opens />
                    </button>
                  ) : (
                    <RowName field={f} picture={pictures?.[f.id]} wide={pictures !== undefined} opens={false} />
                  )}
                </th>
                {seats.map((s, i) => {
                  const here = at?.row === r && at.seat === i;
                  const lit = isLit(s, i);
                  const text = shown(f, s);
                  const foot = r === fields.length - 1 && !s.place;
                  const said = `${text ?? 'Empty'}, ${f.label}, ${s.name}`;
                  const mark = text ?? <span className={`size-1 rounded-full ${here ? 'bg-on-fill' : 'bg-border2'}`} />;
                  return (
                    <td key={s.id} className={`h-11 p-0 ${lit ? 'bg-surface' : ''} ${foot ? 'rounded-b-panel' : ''}`}>
                      {f.input === 'set' ? (
                        <span
                          role="img"
                          aria-label={`${said}, worked out`}
                          className="grid h-11 place-items-center text-[16px] text-text2 tabular-nums"
                        >
                          {mark}
                        </span>
                      ) : (
                        <button
                          type="button"
                          ref={here ? cell : undefined}
                          aria-pressed={here}
                          aria-label={said}
                          onClick={() => go(here ? null : { row: r, seat: i })}
                          onKeyDown={here && !panel ? typed : undefined}
                          className={`grid h-11 w-full cursor-pointer scroll-mt-[calc(40px+3em)] scroll-mb-3 place-items-center rounded-control text-[16px] tabular-nums ${ringClass} ${here ? 'active bg-blue-fill font-semibold text-on-fill' : f.counted ? 'text-text2' : 'text-text'}`}
                          style={{ scrollMarginLeft: `${nameWidth}em` }}
                        >
                          {mark}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {seats.some((s) => s.place) && (
            <tfoot>
              <tr>
                <th scope="row" className={`${pinnedClass} h-11 p-0 text-left text-[14px] font-medium text-text2`}>
                  Place
                </th>
                {seats.map((s, i) => (
                  <td
                    key={s.id}
                    className={`h-11 rounded-b-panel p-0 text-center text-[14px] text-text2 ${isLit(s, i) ? 'bg-surface' : ''}`}
                  >
                    {s.place}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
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
