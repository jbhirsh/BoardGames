// The reader's scrolling to a page and to the passage cited on it.

import { REDUCED_MOTION } from '../hooks/useMediaQuery';
import { present } from '../../shared/must.ts';

// Max smooth-scroll wait for scrollend (missing event, cut short).
const SCROLL_WAIT_MS = 2000;
// Someone taking the scroll over: the jump then leaves the page where they put it.
const TAKEOVER = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * How to scroll to a page: at once for someone who asked for less motion.
 * Said outright rather than left to html{scroll-behavior}, which
 * InstantRouteScroll turns off for the route change a jump comes with.
 */
function scrollBehavior(): ScrollBehavior {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches ? 'instant' : 'smooth';
}

/** A jumped page's scroll margin, clear of search bar. */
function scrollMargin(box: HTMLElement): number {
  return parseFloat(getComputedStyle(box).scrollMarginTop) || 0;
}

/** How far a page's top is from where a jump puts it. */
export function offTarget(box: HTMLElement): number {
  return box.getBoundingClientRect().top - scrollMargin(box);
}

/**
 * Brings the cited passage on screen if below fold or under the bar;
 * page-cut ones centered or topped. False if unmarked.
 */
export function revealPassage(box: HTMLElement): boolean {
  const marksIn = (page: Element) => [...page.querySelectorAll<HTMLElement>('mark.pdf-hit--cited')];
  const across = box.dataset.quoted;
  if (across === undefined) {
    const [mark] = marksIn(box);
    if (!mark) return false;
    const { top, bottom } = mark.getBoundingClientRect();
    if (top < scrollMargin(box) || bottom > window.innerHeight)
      mark.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    return true;
  }
  const parts = across.split(' ').map((part) => marksIn(part === 'here' ? box : present(box.nextElementSibling)));
  if (parts.some((marks) => marks.length === 0)) return false;
  const rects = parts.flat().map((mark) => mark.getBoundingClientRect());
  const top = Math.min(...rects.map((r) => r.top));
  const height = Math.max(...rects.map((r) => r.bottom)) - top;
  const margin = scrollMargin(box);
  const by = top - margin - Math.max(0, window.innerHeight - margin - height) / 2;
  window.scrollBy({ top: by, behavior: scrollBehavior() });
  return true;
}

/**
 * Scrolls a page to the top; `ended` is false if taken over or cancelled.
 */
export function scrollToPage(box: HTMLElement): { ended: Promise<boolean>; cancel: () => void } {
  const behavior = scrollBehavior();
  const there = Math.abs(offTarget(box)) <= 1;
  box.scrollIntoView({ block: 'start', behavior });
  // An instant scroll is over already, and one that doesn't move never ends.
  if (there || behavior === 'instant') return { ended: Promise.resolve(true), cancel: () => {} };
  let stop: (ranItsCourse: boolean) => void = () => {};
  const ended = new Promise<boolean>((resolve) => {
    const done = () => stop(true);
    const taken = () => stop(false);
    const timer = setTimeout(done, SCROLL_WAIT_MS);
    stop = (ranItsCourse) => {
      clearTimeout(timer);
      window.removeEventListener('scrollend', done);
      for (const type of TAKEOVER) window.removeEventListener(type, taken);
      resolve(ranItsCourse);
    };
    window.addEventListener('scrollend', done);
    for (const type of TAKEOVER) window.addEventListener(type, taken, { passive: true });
  });
  return { ended, cancel: () => stop(false) };
}
