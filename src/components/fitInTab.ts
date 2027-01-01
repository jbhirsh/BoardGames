/**
 * Keeps a picked square of a score sheet in view inside the Rule Helper (#912). There the tab
 * scrolls, not the page. Number keys fixed over it leave the sheet the room above them. Keys under
 * the sheet, in the column, come into view instead.
 */
export function fitInTab(tab: Element, sheet: HTMLElement, keys: HTMLElement): void {
  if (getComputedStyle(keys).position !== 'fixed') {
    (keys as Partial<Element>).scrollIntoView?.({ block: 'nearest' });
    return;
  }
  const { top } = tab.getBoundingClientRect();
  const under = keys.getBoundingClientRect().top;
  // scrollHeight, as the sheet's height can still be the last square's (a transition).
  if (sheet.getBoundingClientRect().top + sheet.scrollHeight <= under) return;
  sheet.style.maxHeight = `${under - top}px`;
  tab.scrollBy(0, sheet.getBoundingClientRect().top - top);
}
