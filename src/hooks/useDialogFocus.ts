import { useLayoutEffect, type RefObject } from 'react';
import { must } from '../../shared/must.ts';

const FOCUSABLE =
  'a[href], area[href], input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), button:not([disabled]), ' +
  '[contenteditable]:not([contenteditable="false"]), ' +
  '[tabindex]:not([tabindex="-1"])';

/** Whether `dialog` is the one on top: sheets are portalled to the body in the order they open. */
export function isTopmost(dialog: HTMLElement | null) {
  const open = document.querySelectorAll('[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]');
  return open[open.length - 1] === dialog;
}

/**
 * Modal keyboard handling (topmost): focus the dialog (tabIndex={-1}), Escape closes, Tab cycles
 * inside. A layout effect, since a passive one could steal focus from a tap made meanwhile. No
 * scrolling.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  useLayoutEffect(() => {
    if (!open) return;
    const dialog = ref.current;
    dialog?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      // A sheet opened over another one (the edit sheet's rows) is the only one the keys act on.
      if (dialog && !isTopmost(dialog)) return;
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;
      const focusables = dialog.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (focusables.length === 0) return;
      const first = must(focusables[0]);
      const last = must(focusables[focusables.length - 1]);
      const active = document.activeElement as HTMLElement | null;
      if (!dialog.contains(active) || active === dialog) {
        // The dialog isn't in the focusables list: send Tab and Shift+Tab
        // to the first and last control.
        e.preventDefault();
        must(e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ref, open, onClose]);
}
