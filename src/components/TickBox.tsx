import { CheckIcon } from './Icons';

/**
 * A 22px checkbox with the app's own check, for a label's row. The browser's own is drawn
 * differently on every system, and off its box's edge on some. The real input lies over it, unseen.
 */
export default function TickBox({
  checked,
  onChange,
  label,
  labelledBy,
  describedBy,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Its name, for one standing alone: its tap area is then 44px, as no label's row is. */
  label?: string;
  /** The ids of its name and description, where a row holds both. */
  labelledBy?: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <span className="relative size-5.5 flex-none">
      <input
        type="checkbox"
        className={`peer absolute m-0 cursor-pointer opacity-0 disabled:cursor-default ${label ? '-inset-2.75 size-11' : 'inset-0 size-full'}`}
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        disabled={disabled}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="pointer-events-none grid size-full place-items-center rounded-md border border-field bg-surface text-on-fill peer-checked:border-blue-fill peer-checked:bg-blue-fill peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue peer-disabled:opacity-50 [&_svg]:hidden [&_svg]:size-3 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.8] peer-checked:[&_svg]:block">
        <CheckIcon />
      </span>
    </span>
  );
}
