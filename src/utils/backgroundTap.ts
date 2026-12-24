/**
 * Tap-anywhere cards and rows, excluding their controls. The real button serves keyboard and screen readers, so no
 * invisible layer covers the text.
 */
const CONTROLS = 'button,a,input,select,textarea,summary,[role="button"],[role="checkbox"],[role="switch"]';

export function onBackgroundTap(open: () => void) {
  return (e: { target: EventTarget; currentTarget: Element }) => {
    const hit = e.target as Element;
    if (e.currentTarget.contains(hit) && !hit.closest(CONTROLS)) open();
  };
}
