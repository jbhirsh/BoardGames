import { fireEvent } from '@testing-library/react';

/** A swipe down on a sheet's grab bar, then the slide's end. */
export function swipeAway(dialog: HTMLElement) {
  const grab = dialog.querySelector('[data-sheet-grab]')!;
  fireEvent.touchStart(grab, { touches: [{ clientY: 0 }] });
  fireEvent.touchMove(grab, { touches: [{ clientY: 200 }] });
  fireEvent.touchEnd(grab);
  fireEvent.transitionEnd(dialog);
}
