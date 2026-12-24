/**
 * Scrolls a sideways strip just enough to show an item whole, `margin` px
 * clear. scrollIntoView would scroll the page and ignore partial
 * visibility.
 */
export function revealInStrip(strip: HTMLElement, el: HTMLElement, margin = 0): void {
  const left = el.offsetLeft - strip.offsetLeft;
  const right = left + el.offsetWidth;
  if (left < strip.scrollLeft + margin) {
    strip.scrollLeft = Math.max(0, left - margin);
  } else if (right > strip.scrollLeft + strip.clientWidth - margin) {
    strip.scrollLeft = right - strip.clientWidth + margin;
  }
}
