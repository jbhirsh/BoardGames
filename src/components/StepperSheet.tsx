import PickerSheet from './PickerSheet';
import Stepper from './Stepper';

interface StepperProps {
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
  low: StepperProps;
  high: StepperProps;
  onClose: () => void;
}

function Column({ stepper }: { stepper: StepperProps }) {
  const { label, value, step, min, max, onChange } = stepper;
  return (
    <div className="flex flex-col items-center gap-3" role="group" aria-label={label}>
      <span className="text-[12px] font-medium text-text2">{label}</span>
      <Stepper
        large
        less="Less"
        value={String(value)}
        label={label.toLowerCase()}
        onLess={value > min ? () => onChange(Math.max(min, value - step)) : undefined}
        onMore={value < max ? () => onChange(Math.min(max, value + step)) : undefined}
      />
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
      <div className="flex items-start justify-center gap-6 py-2">
        <Column stepper={low} />
        <span className="mt-10 text-[14px] text-text2" aria-hidden="true">
          to
        </span>
        <Column stepper={high} />
      </div>
    </PickerSheet>
  );
}
