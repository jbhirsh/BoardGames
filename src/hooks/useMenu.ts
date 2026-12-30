import { useEffect, useId, useRef, useState } from 'react';
import { present } from '../../shared/must.ts';

/**
 * A small menu's button state (Dropdown, Kingdom Sort and Deal 10). Escape or outside press closes;
 * a choice refocuses the button. Its Escape goes no further. Put `wrap` around button and menu, `button` and `id` on them.
 * A dialog opened from the menu keeps it open.
 */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  // Focus goes back to the button when the menu closes, as a chosen row has just gone.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) present(button.current).focus();
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const over = (target: EventTarget | null) => {
      const dialog = target instanceof Element ? target.closest('[role="dialog"]') : null;
      return dialog !== null && !dialog.contains(wrap.current);
    };
    const outside = (e: PointerEvent) => {
      if (over(e.target)) return;
      if (!present(wrap.current).contains(e.target as Node)) {
        // Pressing elsewhere leaves focus where it went.
        wasOpen.current = false;
        setOpen(false);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || over(e.target)) return;
      // The menu's alone: a sheet it sits in hears Escape on the window, after this, and would close too.
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return { open, setOpen, wrap, button, id };
}
