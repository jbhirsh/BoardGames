import type { ReactNode } from 'react';
import { useMenu } from '../hooks/useMenu';
import { DownIcon } from './TimerIcons';
import { dropdownClass } from './timerClasses';

/**
 * A button with a menu (first-player picker's three). Escape or outside press
 * closes. `children` gets `close`; `align` picks the hanging edge.
 */
export default function Dropdown({
  label,
  trigger,
  align = 'left',
  width,
  fill = false,
  children,
}: {
  /** What the button is called to a screen reader. */
  label: string;
  /** What the button shows. */
  trigger: ReactNode;
  align?: 'left' | 'right';
  /** The menu's width class. */
  width: string;
  /** The button fills its cell: more room between the label and the arrow. */
  fill?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const { open, setOpen, wrap, button, id } = useMenu();
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className={`${dropdownClass} ${open ? 'border-blue/40 bg-blue/12 text-blue' : 'border-border bg-bg2 text-text'}`}
      >
        <span className={`inline-flex items-center [&>svg:last-child]:mr-[-1.5px] ${fill ? 'gap-3' : 'gap-2'}`}>
          {trigger}
          <DownIcon />
        </span>
      </button>
      {open && (
        <div
          id={id}
          className={`absolute top-full z-10 mt-2 flex flex-col rounded-xl border border-border bg-surface p-1 shadow-(--shadow-md) ${align === 'left' ? 'left-0' : 'right-0'} ${width}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
