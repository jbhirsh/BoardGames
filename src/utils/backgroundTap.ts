/**
 * A card or row that opens when tapped anywhere on it that isn't a control of its own (a button, a link, a field).
 * The row's one real button stays for a keyboard and a screen reader; this is the tap for everyone else, so no
 * invisible layer has to sit over the row's text.
 */
const CONTROLS = 'button,a,input,select,textarea,summary,[role="button"],[role="checkbox"],[role="switch"]';

export function onBackgroundTap(open: () => void) {
  return (e: { target: EventTarget; currentTarget: Element }) => {
    const hit = e.target as Element;
    if (e.currentTarget.contains(hit) && !hit.closest(CONTROLS)) open();
  };
}
