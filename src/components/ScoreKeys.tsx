import type { ReactNode, Ref } from 'react';
import type { PadField } from '../data/pads';
import { choicesOf, entered, sumText, type PadKey, type PadValues } from '../utils/pad';
import KeysFrame from './KeysFrame';
import { keyClass, nextKeyClass } from './scorePadClasses';
import { must } from '../../shared/must.ts';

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

/** A key for each number a row takes, then Next. `each` is what a yes is worth, where the row asks one. */
function ChoiceKeys({
  choices,
  chosen,
  columns,
  each,
  onChoose,
  children,
}: {
  choices: readonly number[];
  chosen: number | null;
  columns: string;
  each: number | undefined;
  onChoose: (n: number) => void;
  children: ReactNode;
}) {
  return (
    <div className={`grid gap-2 ${choices.length < 4 ? 'auto-cols-fr grid-flow-col' : columns}`}>
      {choices.map((n) => (
        <Key
          key={n}
          pressed={n === chosen}
          className={`${plainClass} ${n === chosen ? 'ring-2 ring-blue ring-inset' : ''}`}
          onPress={() => onChoose(n)}
        >
          {each !== undefined && n ? `+${each}` : n}
        </Key>
      ))}
      {children}
    </div>
  );
}

/** The digits, Delete and Next, under the signs the row takes: a ticket made or missed, or below zero. */
function NumberKeys({
  more,
  negative,
  onKey,
  children,
}: {
  more: boolean;
  negative: boolean | undefined;
  onKey: (key: PadKey) => void;
  children: ReactNode;
}) {
  return (
    <>
      {(more || negative) && (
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
        {children}
      </div>
    </>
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
    <Key className={`${nextKeyClass} ${wide ? 'col-span-2' : ''}`} onPress={onNext}>
      {last ? 'Done' : 'Next'}
    </Key>
  );
  return (
    <KeysFrame
      ref={ref}
      label={`${field.label}, ${player}`}
      title={field.label}
      sum={sumText(field, values, unit)}
      result={result}
      inline={inline}
    >
      {choices ? (
        <ChoiceKeys
          choices={choices}
          chosen={chosen}
          columns={columns}
          each={yesNo ? must(field.points).each : undefined}
          onChoose={onChoose}
        >
          {next}
        </ChoiceKeys>
      ) : (
        <NumberKeys more={more} negative={field.negative} onKey={onKey}>
          {next}
        </NumberKeys>
      )}
    </KeysFrame>
  );
}
