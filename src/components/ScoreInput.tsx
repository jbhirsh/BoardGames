import type { ChangeEvent, CSSProperties } from 'react';
import { LockIcon } from './Icons';
import {
  fieldClass,
  fieldInputClass,
  labelClass,
  labelNoteClass,
  labelTextClass,
  lockedClass,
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
 * A score pad's number box, unit muted inside and read as description. Phones open the number pad.
 * Minus boxes use the punctuation keyboard (no inputMode), since number pads lack minus.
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
 * A counting row: name, worth and total (quiet line on phones), then box. Worth and points are
 * description, not name, as in 7 Wonders' Treasury.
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

/**
 * A worked-out box: grey, dashed, padlocked, never looking typeable. Its text is its whole
 * accessible name.
 */
export function LockedField({ id, text, label }: { id: string; text: string; label: string }) {
  return (
    <span
      id={id}
      role="img"
      aria-label={`${label}: ${text}, worked out`}
      className={`${lockedClass} flex min-h-11 items-center justify-center gap-2 border-dashed bg-bg2 px-2 text-text2`}
    >
      <LockIcon className="size-3.5 flex-none" />
      <span className="tabular-nums">{text}</span>
    </span>
  );
}
