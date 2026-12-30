import { useEffect, type RefObject } from 'react';

/**
 * Calls `handler` on a press outside `ref`. It listens for a pointer event. iOS Safari sends no mouse events for a
 * tap on blank space in a sheet.
 */
export function useClickOutside(ref: RefObject<HTMLElement | null>, handler: () => void) {
  useEffect(() => {
    function listener(e: PointerEvent) {
      if (!ref.current || ref.current.contains(e.target as Node)) return;
      handler();
    }
    document.addEventListener('pointerdown', listener);
    return () => document.removeEventListener('pointerdown', listener);
  }, [ref, handler]);
}
