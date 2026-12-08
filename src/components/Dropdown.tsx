import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { DownIcon } from './TimerIcons';
import { dropdownClass } from './timerClasses';

/**
 * A button that opens a small menu under it (the first-player picker's
 * three: the way, individual or team, and the players menu). Escape or a
 * press outside closes it; the button carries aria-expanded and
 * aria-controls. `children` is a function of `close` so a menu row that
 * chooses can shut it. `align` says which edge of the button the menu hangs from.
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
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  // Focus goes back to the button when the menu closes, as a chosen row has just gone.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) {
        // Pressing elsewhere leaves focus where it went.
        wasOpen.current = false;
        setOpen(false);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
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
        <span className={`inline-flex items-center ${fill ? 'gap-2.5' : 'gap-1.5'}`}>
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
