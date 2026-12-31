import { Children, useState, type ReactNode } from 'react';
import { tapTargetClass } from './sharedClasses';

/** Chips shown before the rest fold behind "+N". A line with three still shows all three. */
const SHOWN = 2;

/**
 * A line's page chips: two, then "+N" and "Fewer". Beside a line, wide screens
 * use a row. Opened, they stack, so the line keeps its width. A `row` sits under
 * a line with columns.
 */
export default function ChipColumn({ children, row }: { children: ReactNode; row?: boolean }) {
  const chips = Children.toArray(children);
  const [open, setOpen] = useState(false);
  const fold = chips.length > SHOWN + 1;
  const shown = fold && !open ? chips.slice(0, SHOWN) : chips;
  return (
    <div
      className={
        row
          ? 'flex w-full flex-wrap items-center justify-end'
          : `flex shrink-0 flex-col ${open ? '' : 'sm:flex-row sm:items-center'}`
      }
    >
      {shown}
      {fold && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex h-8 ${row ? '' : 'sm:h-11'} w-20 shrink-0 items-center justify-end pr-2 ${tapTargetClass} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue`}
        >
          <span className="grid h-6 w-16 place-items-center rounded-control border border-blue/40 text-[12px] font-semibold text-blue">
            {open ? 'Fewer' : `+${chips.length - SHOWN}`}
          </span>
        </button>
      )}
    </div>
  );
}
