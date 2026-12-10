import { useCallback, useLayoutEffect, useRef } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { useScrollLock } from './useScrollLock';

/**
 * What a modal sheet (BggMatchSheet, EditGameSheet) needs while it is open:
 * the page behind it locked from scrolling, Escape and Tab handled
 * (useDialogFocus), and focus given back to what had it when it closes.
 * Pass the returned ref to the dialog element, which takes tabIndex={-1}.
 */
export function useModalSheet(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // The latest onClose behind one stable function: useDialogFocus moves focus
  // to the dialog each time its close function changes, which a parent's
  // re-render (an inline onClose) would do while a card button is focused.
  const closing = useRef(onClose);
  useLayoutEffect(() => {
    closing.current = onClose;
  });
  const close = useCallback(() => closing.current(), []);
  // Before the dialog takes focus (in useDialogFocus's layout effect, below),
  // so it is what had it that gets it back; a layout effect too, or it would
  // run after that one and record the dialog.
  useLayoutEffect(() => {
    const opener = document.activeElement;
    return () => {
      // preventScroll: a sheet closing must not scroll the sheet or page under it to bring its opener into view.
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useScrollLock(true);
  useDialogFocus(ref, true, close);
  return ref;
}
