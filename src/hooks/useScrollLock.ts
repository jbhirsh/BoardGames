import { useEffect } from 'react';

/**
 * Pins the body under modals (iOS scrolls despite overflow:hidden), restoring scroll on close.
 * Navigating modals close first (flushSync) so the router saves it. Locks nest; only first pins and
 * last restores, else scroll reads 0.
 */
let locks = 0;
let restore: (() => void) | null = null;

/**
 * Releases early, for links navigating away while the modal stays open: a pinned page reads scroll
 * 0, losing Back's place. No-op unlocked.
 */
export function releaseScrollLock() {
  restore?.();
  restore = null;
}

export function useScrollLock(open: boolean) {
  useEffect(() => {
    if (!open) return;
    if (locks++ === 0) {
      const scrollY = window.scrollY;
      // The scrollbar goes with the pin; keep body width so text doesn't re-wrap.
      const bar = window.innerWidth - document.documentElement.clientWidth;
      const { overflow, position, top, width } = document.body.style;
      Object.assign(document.body.style, {
        position: 'fixed',
        top: `-${scrollY}px`,
        width: bar > 0 ? `calc(100% - ${bar}px)` : '100%',
        overflow: 'hidden',
      });
      restore = () => {
        Object.assign(document.body.style, { overflow, position, top, width });
        // 'instant' is required: the legacy two-arg form resolves to 'auto',
        // which inherits html{scroll-behavior:smooth} and glides on dismiss.
        window.scrollTo({ top: scrollY, behavior: 'instant' });
      };
    }
    return () => {
      if (--locks === 0) restore?.();
    };
  }, [open]);
}
