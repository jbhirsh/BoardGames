import { useEffect } from 'react';

/**
 * Holds the page still under a modal: the body is pinned in place, which
 * iOS Safari needs (overflow:hidden alone still scrolls it), and the scroll
 * position is put back on close. Pinning with position:fixed drops the
 * document's scroll offset, hence the top offset and the restore. A modal
 * that navigates away closes first (flushSync), so the offset is back by
 * the time the router saves it for Back.
 *
 * Locks nest (a sheet opens over a sheet): only the first pins the page and
 * only the last to let go puts it back. A second lock would read the pinned
 * page's scroll as 0 and throw the page to the top behind the sheet.
 */
let locks = 0;
let restore: (() => void) | null = null;

/**
 * Lets the page go now, the lock's own release put forward: for a link inside
 * the modal that navigates away while the modal stays open (its state is what
 * Back finds again). The router reads the scroll offset as the link is
 * followed, and a pinned page reads 0, so Back would come back to the top.
 * A no-op when nothing is locked.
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
      // The page's own scrollbar goes with the pin; the body keeps its width
      // less the bar's, or the page behind widens and its text re-wraps.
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
