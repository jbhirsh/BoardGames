import type { ChangeEvent, CSSProperties } from 'react';
import { fieldClass, fieldInputClass, numberInputClass } from './scorePadClasses';

interface Props {
  id: string;
  /** The unit shown inside the box; without one the box is a bare input. */
  unit?: string;
  value: string;
  negative?: boolean;
  label?: string;
  /** A bare box's width class, where it isn't the usual 80px (w-20). */
  width?: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

/**
 * A score pad's number box, unit muted inside and read as description. Phones open the number pad.
 * Minus boxes use the punctuation keyboard (no inputMode), since number pads lack minus.
 */
export default function ScoreInput({ id, unit, value, negative = false, label, width = 'w-20', onChange }: Props) {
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
      aria-describedby={unit && `${id}-unit`}
      value={value}
      onChange={onChange}
      style={unit ? ({ '--chars': Math.max(1, value.length) } as CSSProperties) : undefined}
    />
  );
  if (!unit) return input;
  return (
    <label className={fieldClass}>
      {input}{' '}
      <span className="sc-unit pointer-events-none text-text3" id={`${id}-unit`} aria-hidden="true">
        {unit}
      </span>
    </label>
  );
}
