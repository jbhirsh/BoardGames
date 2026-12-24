import { useCallback, useLayoutEffect, useRef } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { useScrollLock } from './useScrollLock';

/**
 * Modal sheet essentials: scroll lock, Escape and Tab (useDialogFocus), focus restore. Put the ref
 * on the dialog (tabIndex={-1}).
 */
export function useModalSheet(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // A stable onClose: useDialogFocus refocuses the dialog whenever it changes, which an inline prop
  // would on re-render.
  const closing = useRef(onClose);
  useLayoutEffect(() => {
    closing.current = onClose;
  });
  const close = useCallback(() => closing.current(), []);
  // Record prior focus before useDialogFocus's layout effect below; a later effect would record the
  // dialog.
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
