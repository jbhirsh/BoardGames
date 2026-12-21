import { Children, useState, type ReactNode } from 'react';
import { tapTargetClass } from './sharedClasses';

/** Chips shown before the rest fold behind "+N". A line with three still shows all three. */
const SHOWN = 2;

/**
 * The page chips of one line (`p.4`, `p.6`, …) in a column: the first two, then
 * a "+N" chip that opens the rest, and "Fewer" to fold them again. Used by
 * every card that cites rulebook pages, so a line with many sources keeps a
 * bounded height.
 */
export default function ChipColumn({ children }: { children: ReactNode }) {
  const chips = Children.toArray(children);
  const [open, setOpen] = useState(false);
  const fold = chips.length > SHOWN + 1;
  const shown = fold && !open ? chips.slice(0, SHOWN) : chips;
  return (
    <div className="flex shrink-0 flex-col">
      {shown}
      {fold && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex h-8 w-20 shrink-0 items-center justify-end pr-2 ${tapTargetClass} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue`}
        >
          <span className="grid h-6 w-16 place-items-center rounded-control border border-blue/40 text-[12px] font-semibold text-blue">
            {open ? 'Fewer' : `+${chips.length - SHOWN}`}
          </span>
        </button>
      )}
    </div>
  );
}
