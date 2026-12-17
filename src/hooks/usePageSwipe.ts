import { useEffect, type RefObject } from 'react';

/** How far a drag must go sideways, in px, to turn the page. */
const SWIPE_PX = 30;

/**
 * A swipe or a mouse drag across a picture's box turns the page (`go` takes
 * the page to show): on a card, a line, a row and the pop-up alike. The box is
 * the parent of the element `marker` is on, so a control that already lives
 * inside it (ArtPager, PopupPager) brings the swipe with it; a pop-up marks its
 * whole body `data-swipe-box`, so a swipe anywhere on it turns the page. The drag's own
 * click, which would open whatever the box opens, is dropped.
 */
export function usePageSwipe(
  marker: RefObject<HTMLElement | null>,
  pages: number,
  at: number,
  go: (to: number) => void,
) {
  useEffect(() => {
    const box = marker.current?.closest<HTMLElement>('[data-swipe-box]') ?? marker.current?.parentElement;
    if (!box || pages < 2) return;
    let from: number | null = null;
    // A mouse drag across a picture would otherwise paint a text selection over the page.
    const noSelect = (e: Event) => e.preventDefault();
    const stop = () => {
      from = null;
      document.removeEventListener('selectstart', noSelect);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', stop);
    };
    // Listened for on the window, so a drag that lets go outside a small picture still counts.
    const end = (e: PointerEvent) => {
      const dx = e.clientX - (from ?? e.clientX);
      stop();
      if (Math.abs(dx) <= SWIPE_PX) return;
      window.getSelection()?.removeAllRanges();
      go(at + (dx < 0 ? 1 : -1));
      // The click a mouse drag may leave on the picture is swallowed; a touch drag leaves none, so the next press clears it too.
      const swallow = (c: Event) => c.stopPropagation();
      const clear = () => box.removeEventListener('click', swallow, { capture: true });
      box.addEventListener('click', swallow, { capture: true, once: true });
      window.addEventListener('pointerdown', clear, { capture: true, once: true });
    };
    const start = (e: PointerEvent) => {
      if (e.button !== 0) return;
      // A pop-up's body holds text a mouse drag selects, so there only a finger or pen turns the page.
      if (e.pointerType === 'mouse' && box.hasAttribute('data-swipe-box')) return;
      // A field's own drag (selecting text, a slider) is not a page turn.
      if ((e.target as Element).closest('input, textarea, select')) return;
      from = e.clientX;
      document.addEventListener('selectstart', noSelect);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', stop);
    };
    // The browser's own picture drag would swallow a mouse drag, and a finger's sideways swipe would scroll.
    const noDrag = (e: Event) => e.preventDefault();
    // A pop-up's body keeps its text selectable; a picture's box has none worth selecting.
    const noText = !box.hasAttribute('data-swipe-box');
    box.classList.add('touch-pan-y');
    if (noText) box.classList.add('select-none');
    box.addEventListener('pointerdown', start);
    box.addEventListener('dragstart', noDrag);
    return () => {
      stop();
      box.classList.remove('touch-pan-y', 'select-none');
      box.removeEventListener('pointerdown', start);
      box.removeEventListener('dragstart', noDrag);
    };
  }, [marker, pages, at, go]);
}
