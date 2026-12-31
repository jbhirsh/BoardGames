// The reader's scrolling to a page and to the passage cited on it, inside the box its pages scroll in.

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

/** The box the pages scroll in: every page is its child (PdfReader.tsx). */
export function scrollerOf(page: Element): HTMLElement {
  return present(page.parentElement);
}

/** Scrolls the box by `top`, leaving the window where it is. */
function scrollBox(page: Element, top: number, behavior: ScrollBehavior) {
  (scrollerOf(page) as Partial<Element>).scrollBy?.({ top, behavior });
}

/** Brings the reader on screen, moving the window no further than it must. */
function showReader(page: Element) {
  (page.closest('.pdf-reader') as Partial<Element> | null)?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
}

/** How far a page's top is from the box's, which is where a jump puts it. */
export function offTarget(page: HTMLElement): number {
  return page.getBoundingClientRect().top - scrollerOf(page).getBoundingClientRect().top;
}

/** Puts a page's top at the box's top. */
export function toTop(page: HTMLElement, behavior: ScrollBehavior = 'instant') {
  scrollBox(page, offTarget(page), behavior);
}

/** Puts a search match in the middle of the box. */
export function centreMark(page: HTMLElement, mark: Element) {
  showReader(page);
  const box = scrollerOf(page).getBoundingClientRect();
  const at = mark.getBoundingClientRect();
  scrollBox(page, (at.top + at.bottom - box.top - box.bottom) / 2, 'instant');
}

/** A search's page whose text isn't laid yet. */
export function showPage(page: HTMLElement) {
  showReader(page);
  toTop(page);
}

/**
 * Brings the cited passage into the box if it's out of sight there; page-cut
 * ones centered or topped. False if unmarked.
 */
export function revealPassage(page: HTMLElement): boolean {
  const marksIn = (on: Element) => [...on.querySelectorAll<HTMLElement>('mark.pdf-hit--cited')];
  const box = scrollerOf(page).getBoundingClientRect();
  const across = page.dataset.quoted;
  if (across === undefined) {
    const [mark] = marksIn(page);
    if (!mark) return false;
    const { top, bottom } = mark.getBoundingClientRect();
    if (top < box.top || bottom > box.bottom)
      scrollBox(page, (top + bottom - box.top - box.bottom) / 2, scrollBehavior());
    return true;
  }
  const parts = across.split(' ').map((part) => marksIn(part === 'here' ? page : present(page.nextElementSibling)));
  if (parts.some((marks) => marks.length === 0)) return false;
  const rects = parts.flat().map((mark) => mark.getBoundingClientRect());
  const top = Math.min(...rects.map((r) => r.top));
  const height = Math.max(...rects.map((r) => r.bottom)) - top;
  scrollBox(page, top - box.top - Math.max(0, box.height - height) / 2, scrollBehavior());
  return true;
}

/**
 * Scrolls a page to the top; `ended` is false if taken over or cancelled.
 */
export function scrollToPage(page: HTMLElement): { ended: Promise<boolean>; cancel: () => void } {
  const behavior = scrollBehavior();
  showReader(page);
  const box = scrollerOf(page);
  const there = Math.abs(offTarget(page)) <= 1;
  toTop(page, behavior);
  // An instant scroll is over already, and one that doesn't move never ends.
  if (there || behavior === 'instant') return { ended: Promise.resolve(true), cancel: () => {} };
  let stop: (ranItsCourse: boolean) => void = () => {};
  const ended = new Promise<boolean>((resolve) => {
    const done = () => stop(true);
    const taken = () => stop(false);
    const timer = setTimeout(done, SCROLL_WAIT_MS);
    stop = (ranItsCourse) => {
      clearTimeout(timer);
      box.removeEventListener('scrollend', done);
      for (const type of TAKEOVER) window.removeEventListener(type, taken);
      resolve(ranItsCourse);
    };
    box.addEventListener('scrollend', done);
    for (const type of TAKEOVER) window.addEventListener(type, taken, { passive: true });
  });
  return { ended, cancel: () => stop(false) };
}
