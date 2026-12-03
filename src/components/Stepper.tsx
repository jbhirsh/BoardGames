const roundClass =
  "relative grid size-7 cursor-pointer place-items-center rounded-full border border-border2 text-text after:absolute after:-inset-2.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40";

/**
 * A number with a minus and a plus either side (the timer's length and
 * teams, the picker's players): 28px round buttons with a 44px tap area
 * around each. A button whose handler is missing is disabled, which is how
 * the ends of a range show.
 */
export default function Stepper({
  value,
  label,
  onLess,
  onMore,
}: {
  value: string;
  /** What is counted, for the buttons' names: "players". */
  label: string;
  onLess?: () => void;
  onMore?: () => void;
}) {
  return (
    <span className="flex items-center gap-3">
      <button type="button" className={roundClass} disabled={!onLess} onClick={onLess} aria-label={`Fewer ${label}`}>
        <svg
          viewBox="0 0 16 16"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M3 8h10" />
        </svg>
      </button>
      <b className="min-w-9 translate-y-px text-center text-[17px] font-semibold" aria-live="polite">
        {value}
      </b>
      <button type="button" className={roundClass} disabled={!onMore} onClick={onMore} aria-label={`More ${label}`}>
        <svg
          viewBox="0 0 16 16"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M3 8h10M8 3v10" />
        </svg>
      </button>
    </span>
  );
}
