import PickerSheet from './PickerSheet';
import { tapTargetClass } from './sharedClasses';

interface Stepper {
  /** What the number is ("Fewest"). */
  label: string;
  value: number;
  /** How far one tap moves it. */
  step: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

interface Props {
  title: string;
  /** The two numbers, side by side: the low end, then the high end. */
  low: Stepper;
  high: Stepper;
  onClose: () => void;
}

const roundClass = `flex size-7 flex-none cursor-pointer items-center justify-center rounded-full bg-bg text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40 ${tapTargetClass}`;

function Column({ stepper }: { stepper: Stepper }) {
  const { label, value, step, min, max, onChange } = stepper;
  return (
    <div className="flex flex-col items-center gap-3" role="group" aria-label={label}>
      <span className="text-[12px] font-medium text-text2">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={roundClass}
          aria-label={`Less ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4">
            <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <output
          className="w-10 text-center text-[36px] leading-none font-semibold text-dark tabular-nums"
          aria-live="polite"
        >
          {value}
        </output>
        <button
          type="button"
          className={roundClass}
          aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4">
            <path d="M3.5 8h9M8 3.5v9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/**
 * The small sheet behind the players and minutes chips (#456): two numbers
 * side by side, each with a minus and a plus, with the low end never over the
 * high one (the caller keeps them in step). Nothing here saves; the form's
 * Save does.
 */
export default function StepperSheet({ title, low, high, onClose }: Props) {
  return (
    <PickerSheet title={title} onClose={onClose}>
      <div className="flex items-start justify-between gap-1 py-2">
        <Column stepper={low} />
        <span className="mt-10 text-[14px] text-text2" aria-hidden="true">
          to
        </span>
        <Column stepper={high} />
      </div>
    </PickerSheet>
  );
}
