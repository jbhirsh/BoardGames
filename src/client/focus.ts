// Handing focus from one component to another. The element that takes it
// carries a data-focus-target attribute naming what it is, and the code
// handing focus over looks for that name, never for a class: classes are
// styling's to rename, and a renamed one used to turn a jump into a
// runtime error.
//
// The names in use:
//   title            a section's heading
//   item             where a jump to one game lands: its card's name, or
//                    the toggle of its row or of its line on a phone
//   field            the first field of a form
//   own-toggle,      the Own/Want toggle's buttons
//   want-toggle
//   setup            the rules page's Setup button, which takes focus when the
//                    setup card closes or swaps its list for the count picker
//   recent-name      a name, or Clear all, in the list of remembered names
//                    under a name box (RecentNames), which the arrow keys move
//                    between
//   play-line        the line under a pad's result that says it went to the
//                    play log (#627), when its Undo or Try again goes

export type FocusTarget =
  'title' | 'item' | 'field' | 'own-toggle' | 'want-toggle' | 'setup' | 'recent-name' | 'play-line';

/** Focuses the element marked `target` inside `container`, if it has one. */
export function focusTarget(container: ParentNode, target: FocusTarget, options?: FocusOptions): void {
  container.querySelector<HTMLElement>(`[data-focus-target="${target}"]`)?.focus(options);
}

/**
 * Once the render under way has painted, focuses the element marked
 * `target` in the section on show: the one carrying the #collection anchor,
 * which only the visible half of the Own/Want toggle does.
 */
export function focusSection(target: FocusTarget = 'title'): void {
  requestAnimationFrame(() => {
    const section = document.getElementById('collection');
    // preventScroll: the page keeps its place (the heading is usually in view already), instead of jumping to it.
    if (section) focusTarget(section, target, { preventScroll: true });
  });
}
