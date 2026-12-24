import { useCallback, useEffect, useRef, useState } from 'react';
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useClickOutside } from './useClickOutside';

/** A players field's pad: opens on focus or click; shuts on outside tap, Enter, Escape or blur. Focus stays. */
export function usePlayersPad() {
  const [open, setOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(hostRef, close);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return {
    open,
    onOpen: () => setOpen(true),
    hostProps: {
      ref: hostRef,
      onKeyDown: (e: ReactKeyboardEvent) => {
        if (e.key === 'Enter') setOpen(false);
      },
      onBlur: (e: ReactFocusEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      },
    },
  };
}
