// The score sheet's head, rows and places (ScoreTable.tsx).
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import type { PadField } from '../data/pads';
import type { PadValues } from '../utils/pad';
import { entered, fieldPoints, timesOf } from '../utils/pad';
import { num, showScore } from '../utils/scoreInput';
import PadIcon, { TrainCars } from './PadIcon';
import { ScoreIcon } from './ScoreIcons';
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

const ringClass = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue';
/** The names column stays put while a big table's columns scroll under it. */
const pinnedClass = 'sticky left-0 bg-bg';

/** A row's picture and its short name; a route's cars go under its name. */
function RowName({
  field,
  opens,
  picture,
  wide,
  bare,
}: {
  field: PadField;
  opens: boolean;
  picture?: ReactNode;
  wide: boolean;
  /** Its picture is a button of its own, drawn beside it. */
  bare: boolean;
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
      {!bare && (picture || field.icon) && (
        <span className={`grid size-7 flex-none place-items-center ${wide ? 'mr-2.5' : ''}`}>
          {picture ?? (field.icon && <PadIcon icon={field.icon} />)}
        </span>
      )}
      {name}
    </span>
  );
}

/** The rows whose picture is a button, by row id: what it is called, and opening it from the picture. */
export type Zooms = Readonly<Record<string, { label: string; open: (picture: Element) => void }>>;

/** A row's name, after its picture where that's a button of its own (44px, the picture at its left). */
function RowHead({
  zoom,
  picture,
  children,
}: {
  zoom: Zooms[string] | undefined;
  picture: ReactNode;
  children: ReactNode;
}) {
  if (!zoom) return children;
  return (
    <span className="flex items-center">
      <button
        type="button"
        aria-label={zoom.label}
        aria-haspopup="dialog"
        onClick={(e) => zoom.open(present(e.currentTarget.firstElementChild))}
        className={`flex size-11 flex-none cursor-pointer items-center rounded-control ${ringClass}`}
      >
        <span className="grid size-7 place-items-center">{picture}</span>
      </button>
      {children}
    </span>
  );
}

/** A row's name: a button for how it scores, where `onAbout` says there is something to say. */
function RowRules({
  field,
  onAbout,
  picture,
  wide,
  bare,
}: {
  field: PadField;
  onAbout: ((f: PadField) => void) | undefined;
  picture: ReactNode;
  wide: boolean;
  bare: boolean;
}) {
  const name = <RowName field={field} picture={picture} wide={wide} bare={bare} opens={onAbout !== undefined} />;
  if (!onAbout) return name;
  return (
    <button
      type="button"
      aria-label={`${field.short ?? field.label}, how it scores`}
      aria-haspopup="dialog"
      onClick={() => onAbout(field)}
      className={`flex min-h-11 w-full min-w-0 cursor-pointer items-center rounded-control py-1 text-left ${ringClass}`}
    >
      {name}
    </button>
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

function SheetCell({
  field,
  seat,
  i,
  r,
  at,
  lit,
  foot,
  cell,
  nameWidth,
  onSquare,
  onKeyDown,
}: {
  field: PadField;
  seat: Seat;
  i: number;
  r: number;
  at: Square | null;
  lit: boolean;
  foot: boolean;
  cell: RefObject<HTMLButtonElement | null>;
  nameWidth: number;
  onSquare: (square: Square | null) => void;
  onKeyDown: ((e: KeyboardEvent) => void) | undefined;
}) {
  const here = at?.row === r && at.seat === i;
  const text = shown(field, seat);
  const said = `${text ?? 'Empty'}, ${field.label}, ${seat.name}`;
  const mark = text ?? <span className={`size-1 rounded-full ${here ? 'bg-on-fill' : 'bg-border2'}`} />;
  return (
    <td className={`h-11 p-0 ${lit ? 'bg-surface' : ''} ${foot ? 'rounded-b-panel' : ''}`}>
      {field.input === 'set' ? (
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
          onClick={() => onSquare(here ? null : { row: r, seat: i })}
          onKeyDown={here ? onKeyDown : undefined}
          className={`grid h-11 w-full cursor-pointer scroll-mt-[calc(40px+3em)] scroll-mb-3 place-items-center rounded-control text-[16px] tabular-nums ${ringClass} ${here ? 'active bg-blue-fill font-semibold text-on-fill' : field.counted ? 'text-text2' : 'text-text'}`}
          style={{ scrollMarginLeft: `${nameWidth}em` }}
        >
          {mark}
        </button>
      )}
    </td>
  );
}

export function SheetBody({
  fields,
  seats,
  own,
  worth,
  onAbout,
  pictures,
  zooms,
  at,
  isLit,
  cell,
  nameWidth,
  onSquare,
  onKeyDown,
}: {
  fields: readonly PadField[];
  seats: readonly Seat[];
  own: ReadonlyMap<string, readonly unknown[]>;
  worth: (f: PadField) => string;
  onAbout: (f: PadField) => void;
  pictures: Readonly<Record<string, ReactNode>> | undefined;
  zooms: Zooms | undefined;
  at: Square | null;
  isLit: (s: Seat, i: number) => boolean;
  cell: RefObject<HTMLButtonElement | null>;
  nameWidth: number;
  onSquare: (square: Square | null) => void;
  onKeyDown: ((e: KeyboardEvent) => void) | undefined;
}) {
  return (
    <tbody>
      {fields.map((f, r) => (
        <tr key={f.id}>
          <th scope="row" className={`${pinnedClass} z-1 h-11 p-0 text-left font-normal`} aria-label={f.label}>
            <RowHead zoom={zooms?.[f.id]} picture={pictures?.[f.id]}>
              <RowRules
                field={f}
                onAbout={must(own.get(f.id)).length > 0 || worth(f) ? onAbout : undefined}
                picture={pictures?.[f.id]}
                wide={pictures !== undefined}
                bare={zooms?.[f.id] !== undefined}
              />
            </RowHead>
          </th>
          {seats.map((s, i) => (
            <SheetCell
              key={s.id}
              field={f}
              seat={s}
              i={i}
              r={r}
              at={at}
              lit={isLit(s, i)}
              foot={r === fields.length - 1 && !s.place}
              cell={cell}
              nameWidth={nameWidth}
              onSquare={onSquare}
              onKeyDown={onKeyDown}
            />
          ))}
        </tr>
      ))}
    </tbody>
  );
}

export function SheetHead({
  seats,
  names,
  few,
  isLit,
  onPick,
  onNew,
}: {
  seats: readonly Seat[];
  names: readonly string[];
  /** Few enough players for their totals to be drawn large. */
  few: boolean;
  isLit: (s: Seat, i: number) => boolean;
  onPick: ((seat: number) => void) | undefined;
  onNew: () => void;
}) {
  const Head = onPick ? 'button' : 'span';
  return (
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
  );
}

export function SheetPlaces({ seats, isLit }: { seats: readonly Seat[]; isLit: (s: Seat, i: number) => boolean }) {
  return (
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
  );
}
