import { useLayoutEffect, useRef, type RefObject } from 'react';
import { isTopmost } from './useDialogFocus';
import { releaseScrollLock } from './useScrollLock';

/** The pop-ups open now, by the id their history entry carries. */
const open = new Set<number>();
let lastId = 0;

/** The id of the pop-up the current history entry was pushed for, if any. */
const entryState = () => (window.history as { state: { popup?: unknown } | null }).state;
const marked = (): unknown => entryState()?.popup;

/** Steps back this module asked for and hasn't seen land, and whether the popstate now firing is one. */
let asked = 0;
let ours = false;

const stepBack = () => {
  asked += 1;
  window.history.back();
};

// Added first, so it has sorted the popstate before any pop-up hears it.
window.addEventListener(
  'popstate',
  () => {
    ours = asked > 0;
    if (ours) asked -= 1;
    // A pop-up's leftover entry, reached again: nothing is there to show, so step past it.
    const id = marked();
    if (typeof id === 'number' && !open.has(id)) stepBack();
  },
  true,
);

/**
 * Makes the browser's Back (the phone's) close a pop-up, through a history entry of its own. With a sheet over the
 * pop-up, Back is Escape on that sheet.
 */
export function useBackCloses(panel: RefObject<HTMLElement | null>, onClose: () => void) {
  const closing = useRef(onClose);
  useLayoutEffect(() => {
    closing.current = onClose;
  });
  // A link out leaves the entry behind, and landing on it again steps straight back.
  // A layout effect: a view transition holds other effects, so a late step back would cancel a tap's motion.
  useLayoutEffect(() => {
    const id = ++lastId;
    const entry = { ...entryState(), popup: id };
    // An entry whose pop-up has just gone is taken over, not stacked on.
    if (typeof marked() === 'number' && !open.has(marked() as number)) window.history.replaceState(entry, '');
    else window.history.pushState(entry, '');
    open.add(id);
    const onPop = () => {
      if (marked() === id) return;
      // A closed pop-up's step back, landing after this one opened: take the entry again.
      if (ours) {
        window.history.pushState(entry, '');
        return;
      }
      if (!isTopmost(panel.current)) {
        window.history.pushState(entry, '');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return;
      }
      // Before the router reads the scroll position, which a pinned page gives as 0.
      releaseScrollLock();
      closing.current();
    };
    window.addEventListener('popstate', onPop, true);
    return () => {
      window.removeEventListener('popstate', onPop, true);
      open.delete(id);
      // After any pop-up opening in this same commit has taken the entry over.
      queueMicrotask(() => {
        if (marked() !== id) return;
        // Unpinned first, as a view transition can hold the pop-up's own unpinning.
        // The router would read a pinned page's scroll as 0.
        releaseScrollLock();
        stepBack();
      });
    };
  }, [panel]);
}
