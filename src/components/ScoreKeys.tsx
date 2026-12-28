import type { ReactNode, Ref } from 'react';
import type { PadField } from '../data/pads';
import { choicesOf, entered, sumText, type PadKey, type PadValues } from '../utils/pad';

const keyClass =
  'grid min-h-11 cursor-pointer place-items-center rounded-control tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue active:brightness-90';
const plainClass = 'bg-bg3 text-[22px] font-medium text-text';

const signClass = 'grid-flow-col justify-center gap-1 bg-bg3 text-[14px] font-medium text-text';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function Mark({ d, className = '' }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`size-6 ${className}`}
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
 * takes only a few numbers has a key for each. A number waits for Next, the last key of either.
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
  const text = entered(field, values);
  const chosen = field.input === 'holder' ? Number(held) : text === '' && !yesNo ? null : Number(text);
  // The signs a row takes, over the digits.
  const more = field.input === 'tickets' && !field.cards;
  // Four or more numbers take two lines, and Next what is left of the second.
  const six = choices?.length === 6;
  const columns = six ? 'grid-cols-4' : 'grid-cols-3';
  const wide = six || choices?.length === 4;
  const next = (
    <Key className={`bg-blue-fill text-[16px] font-semibold text-on-fill ${wide ? 'col-span-2' : ''}`} onPress={onNext}>
      {last ? 'Done' : 'Next'}
    </Key>
  );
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
        <div className={`grid gap-2 ${choices.length < 4 ? 'auto-cols-fr grid-flow-col' : columns}`}>
          {choices.map((n) => (
            <Key
              key={n}
              pressed={n === chosen}
              className={`${plainClass} ${n === chosen ? 'ring-2 ring-blue ring-inset' : ''}`}
              onPress={() => onChoose(n)}
            >
              {yesNo && n ? `+${field.points!.each}` : n}
            </Key>
          ))}
          {next}
        </div>
      ) : (
        <>
          {(more || field.negative) && (
            <div className="mb-2 grid auto-cols-fr grid-flow-col gap-2">
              {more && (
                <Key name="Ticket made" className={signClass} onPress={() => onKey('+')}>
                  <Mark className="-ml-1 text-ok-fg" d="M5 12h14M12 5v14" />
                  Made
                </Key>
              )}
              <Key name={more ? 'Ticket missed' : undefined} className={signClass} onPress={() => onKey('-')}>
                <Mark className="-ml-1 text-error-fg" d="M5 12h14" />
                {more ? 'Missed' : 'Below zero'}
              </Key>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            {DIGITS.map((key) => (
              <Key key={key} className={plainClass} onPress={() => onKey(key)}>
                {key}
              </Key>
            ))}
            <Key name="Delete" className="text-text2" onPress={() => onKey('delete')}>
              <Mark d="M9.5 5h11v14h-11l-6-7zM12.5 9.5l5 5m0-5l-5 5" />
            </Key>
            <Key className={plainClass} onPress={() => onKey('0')}>
              0
            </Key>
            {next}
          </div>
        </>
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
