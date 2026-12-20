import type { ChangeEvent, CSSProperties } from 'react';
import { LockIcon } from './Icons';
import {
  fieldClass,
  fieldInputClass,
  labelClass,
  labelNoteClass,
  labelTextClass,
  notesClass,
  numberInputClass,
  pointsClass,
  rowClass,
} from './scorePadClasses';

interface Props {
  id: string;
  /** The unit shown inside the box; without one the box is a bare input. */
  unit?: string;
  value: string;
  /** The box's border, a category's colour (a CSS colour: a token, or 7 Wonders' own). */
  color?: string;
  negative?: boolean;
  /** More text for the box's description, after its unit: a converted field's points. */
  describedBy?: string;
  label?: string;
  /** A bare box's width class, where it isn't the usual 80px (w-20). */
  width?: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

/**
 * A score pad's number box, with its unit inside in muted text that screen
 * readers get as the box's description. A phone opens its number pad for
 * it; a box that takes a minus asks for the number-and-punctuation
 * keyboard instead (no inputMode), whose minus key the number pad lacks, or a
 * ± button beside it (SignButton). With a unit, the box is a
 * wrapper holding the score's input, as wide as its text, then a space and
 * the unit: "7 coins" reads as one line of text centred in the box. --chars
 * sizes the input where the browser can't size it to its text
 * (scorePadClasses.ts' fieldClass).
 */
export default function ScoreInput({
  id,
  unit,
  value,
  color,
  negative = false,
  describedBy,
  label,
  width = 'w-20',
  onChange,
}: Props) {
  const input = (
    <input
      id={id}
      className={`${unit ? fieldInputClass : `${numberInputClass} ${width}`} focus:placeholder:opacity-0`}
      type="number"
      inputMode={negative ? undefined : 'numeric'}
      pattern={negative ? undefined : '[0-9]*'}
      min={negative ? undefined : 0}
      placeholder="0"
      aria-label={label}
      aria-describedby={[unit && `${id}-unit`, describedBy].filter(Boolean).join(' ') || undefined}
      value={value}
      onChange={onChange}
      style={
        unit
          ? ({ '--chars': Math.max(1, value.length) } as CSSProperties)
          : color
            ? ({ '--box-color': color } as CSSProperties)
            : undefined
      }
    />
  );
  if (!unit) return input;
  return (
    <label className={fieldClass} style={color ? ({ '--box-color': color } as CSSProperties) : undefined}>
      {input}{' '}
      <span className="sc-unit pointer-events-none text-text3" id={`${id}-unit`} aria-hidden="true">
        {unit}
      </span>
    </label>
  );
}

interface CountProps {
  id: string;
  label: string;
  /** What one is worth, under the label: "6 VP each". */
  worth: string;
  /** What's counted, inside the box: "cards", "routes". */
  unit: string;
  value: string;
  /** The row's points, beside the label: "= 24 VP". */
  points: string;
  /** More classes for the row: a rule above it. */
  className?: string;
  onChange: (text: string) => void;
}

/**
 * A row of a pad that counts things (cards, routes): the name, what one is
 * worth and what they come to (a quiet line under the name on a phone),
 * then the box. The worth and points are out
 * of the box's name and in its description, as 7 Wonders' Treasury has.
 */
export function CountRow({ id, label, worth, unit, value, points, className = '', onChange }: CountProps) {
  return (
    <div className={`${rowClass} ${className}`}>
      <label className={labelClass} htmlFor={id}>
        <span className={labelTextClass}>
          {label}
          <span className={notesClass}>
            <span className={labelNoteClass} id={`${id}-worth`} aria-hidden="true">
              {worth}
            </span>
            <span className={`${labelNoteClass} ${pointsClass}`} id={`${id}-pts`} aria-hidden="true">
              {points}
            </span>
          </span>
        </span>
      </label>
      <ScoreInput
        id={id}
        unit={unit}
        value={value}
        describedBy={`${id}-worth ${id}-pts`}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** The ± beside a box that can go below zero, off until there's a number to flip. */
export function SignButton({ label, value, onFlip }: { label: string; value: number; onFlip: () => void }) {
  return (
    <button
      type="button"
      className="size-11 cursor-pointer rounded-control border border-border bg-bg2 text-[22px] font-semibold text-text2 hover:not-disabled:bg-bg3 hover:not-disabled:text-text disabled:cursor-default disabled:opacity-45"
      aria-label={label}
      title={value === 0 ? 'Type the number first' : undefined}
      disabled={value === 0}
      onClick={onFlip}
    >
      &plusmn;
    </button>
  );
}

/**
 * A box the pad works out (a rate's points): drawn as a score box but grey,
 * dashed and with a padlock, so it never reads as a field to type in.
 * Its text is the box's whole name to a screen reader.
 */
export function LockedField({ id, text, label }: { id: string; text: string; label: string }) {
  return (
    <span
      id={id}
      role="img"
      aria-label={`${label}: ${text}, worked out`}
      className={`${fieldClass} flex min-h-11 items-center justify-center gap-2 border-dashed bg-bg2 text-text2`}
    >
      <LockIcon className="size-3.5 flex-none" />
      <span className="tabular-nums">{text}</span>
    </span>
  );
}
