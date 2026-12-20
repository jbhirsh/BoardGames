import { useEffect, useId, useRef, useState } from 'react';

/**
 * The state of a button that opens a small menu (Dropdown, the Kingdom
 * picker's Sort and Deal 10): open or shut, Escape or a press outside
 * closes it, and focus goes back to the button when a choice shuts it.
 * Put `wrap` on the element holding both the button and the menu, `button`
 * on the button and `id` on the menu. A dialog opened over the menu (a
 * confirm sheet from inside it, which a portal puts outside `wrap`) is the
 * menu's own: a press or Escape there leaves the menu open.
 */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  // Focus goes back to the button when the menu closes, as a chosen row has just gone.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) button.current!.focus();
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
      if (!wrap.current!.contains(e.target as Node)) {
        // Pressing elsewhere leaves focus where it went.
        wasOpen.current = false;
        setOpen(false);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !over(e.target)) setOpen(false);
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
