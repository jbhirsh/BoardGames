import type { ReactNode, Ref } from 'react';
import type { PadField } from '../data/pads';
import { choicesOf, entered, sumText, type PadKey, type PadValues } from '../utils/pad';

const keyClass =
  'grid min-h-12 cursor-pointer place-items-center rounded-control text-[22px] font-medium tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue active:brightness-90';
const plainClass = 'bg-bg3 text-text';
const filledClass = 'bg-blue-fill text-on-fill';

/** The digits where a phone has them; 0 takes the row under them. */
const DIGITS = [
  { key: '1', at: 'col-start-1 row-start-1' },
  { key: '2', at: 'col-start-2 row-start-1' },
  { key: '3', at: 'col-start-3 row-start-1' },
  { key: '4', at: 'col-start-1 row-start-2' },
  { key: '5', at: 'col-start-2 row-start-2' },
  { key: '6', at: 'col-start-3 row-start-2' },
  { key: '7', at: 'col-start-1 row-start-3' },
  { key: '8', at: 'col-start-2 row-start-3' },
  { key: '9', at: 'col-start-3 row-start-3' },
  { key: '0', at: 'col-span-3 col-start-1 row-start-4' },
] as const;

function Mark({ d }: { d: string }) {
  return (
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
      <path d={d} />
    </svg>
  );
}

function Key({
  name,
  className,
  pressed,
  onPress,
  children,
}: {
  /** What it's called, for a key that draws a mark. */
  name?: string;
  className: string;
  pressed?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={pressed}
      className={`${keyClass} ${className}`}
      // Keeps focus on the open square, so it still takes typing after a click here.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
    >
      {children}
    </button>
  );
}

/**
 * The keys for one square of the score sheet, under its name, its sum and its points. A row that
 * takes only a few numbers has a key for each, and one tap fills the square and moves on.
 */
export default function ScoreKeys({
  field,
  player,
  values,
  unit,
  held,
  result,
  last,
  onKey,
  onChoose,
  onNext,
  inline,
  ref,
}: {
  field: PadField;
  /** Whose square it is. */
  player: string;
  values: PadValues;
  /** What the points are called. */
  unit: string;
  /** Whether this player holds a `holder`'s card. */
  held: boolean;
  /** What the square comes to: its points, or what it multiplies the others by. */
  result: string;
  /** The sheet's last square, whose Next is Done. */
  last: boolean;
  onKey: (key: PadKey) => void;
  onChoose: (n: number) => void;
  onNext: () => void;
  /** Inside a pop-up: under the sheet, not at the foot of the screen. */
  inline: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  const choices = choicesOf(field);
  const yesNo = field.input === 'tick' || field.input === 'holder';
  const chosen = field.input === 'holder' ? Number(held) : Number(entered(field, values));
  const signs =
    field.input === 'tickets' && !field.cards
      ? { more: 'Ticket made', less: 'Ticket missed' }
      : field.negative
        ? { less: 'Below zero' }
        : null;
  // Next takes the column's keys the row has no use for.
  const nextAt = signs?.more ? 'row-start-4' : signs ? 'row-span-2 row-start-3' : 'row-span-3 row-start-2';
  const keys = (
    <div
      ref={ref}
      role="group"
      aria-label={`${field.label}, ${player}`}
      data-testid="score-keys"
      className={`border-border bg-surface px-4 pt-3 ${inline ? 'mt-3 rounded-panel border pb-4' : 'rounded-t-[22px] border-t pb-[calc(16px+env(safe-area-inset-bottom,0px))] shadow-(--shadow-md) max-[1344px]:fixed max-[1344px]:inset-x-0 max-[1344px]:bottom-0 max-[1344px]:z-20 max-[1344px]:px-[max(16px,calc(50%-200px))] min-[1344px]:sticky min-[1344px]:top-4 min-[1344px]:rounded-panel min-[1344px]:border min-[1344px]:pb-4'}`}
    >
      <div className="mb-3 flex min-h-11 items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold text-text">{field.label}</span>
          <span className="block text-[14px] text-text2 tabular-nums">{sumText(field, values, unit)}</span>
        </span>
        <output className="text-[30px] leading-none font-bold text-text tabular-nums">{result}</output>
      </div>
      {choices ? (
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          {choices.map((n) => (
            <Key
              key={n}
              pressed={n === chosen}
              className={n === chosen ? filledClass : plainClass}
              onPress={() => onChoose(n)}
            >
              {yesNo && n ? `+${field.points!.each}` : n}
            </Key>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-4 grid-rows-4 gap-2">
          {DIGITS.map(({ key, at }) => (
            <Key key={key} className={`${plainClass} ${at}`} onPress={() => onKey(key)}>
              {key}
            </Key>
          ))}
          <Key name="Delete" className={`${plainClass} col-start-4 row-start-1`} onPress={() => onKey('delete')}>
            <Mark d="M9 5h11v14H9l-6-7zM12 9.5l5 5m0-5l-5 5" />
          </Key>
          {signs?.more && (
            <Key name={signs.more} className="col-start-4 row-start-2 bg-bg3 text-ok-fg" onPress={() => onKey('+')}>
              <Mark d="M5 12h14M12 5v14" />
            </Key>
          )}
          {signs && (
            <Key
              name={signs.less}
              className={`col-start-4 bg-bg3 text-error-fg ${signs.more ? 'row-start-3' : 'row-start-2'}`}
              onPress={() => onKey('-')}
            >
              <Mark d="M5 12h14" />
            </Key>
          )}
          <Key name={last ? 'Done' : 'Next'} className={`${filledClass} col-start-4 ${nextAt}`} onPress={onNext}>
            <Mark d={last ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14m-6-6l6 6 6-6'} />
          </Key>
        </div>
      )}
    </div>
  );
  // In the page's empty margin where it has room, so the sheet's columns never make way for the keys.
  return inline ? (
    keys
  ) : (
    <div className="min-[1344px]:absolute min-[1344px]:inset-y-0 min-[1344px]:left-full min-[1344px]:ml-4 min-[1344px]:w-70">
      {keys}
    </div>
  );
}
