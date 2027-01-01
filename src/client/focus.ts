// Focus handover between components by data-focus-target name, never a class, which
// styling may rename.
//
// Names:
//
//   - title: a section's heading
//   - item: a game's card name, or its row or line toggle
//   - field: the first field of a form
//   - own-toggle, want-toggle: the Own/Want toggle's buttons
//   - setup: the Rule Helper button, focused when setup swaps in the count picker
//   - recent-name: a remembered name, or Clear all (RecentNames)
//   - play-line: the play-log line under a result (#627)

export type FocusTarget =
  'title' | 'item' | 'field' | 'own-toggle' | 'want-toggle' | 'setup' | 'recent-name' | 'play-line' | 'timer';

/** Focuses the element marked `target` inside `container`, if it has one. */
export function focusTarget(container: ParentNode, target: FocusTarget, options?: FocusOptions): void {
  container.querySelector<HTMLElement>(`[data-focus-target="${target}"]`)?.focus(options);
}

/**
 * After the current render paints, focuses `target` in the shown section
 * (the one with #collection).
 */
export function focusSection(target: FocusTarget = 'title'): void {
  requestAnimationFrame(() => {
    const section = document.getElementById('collection');
    // preventScroll: the page keeps its place (the heading is usually in view already), instead of jumping to it.
    if (section) focusTarget(section, target, { preventScroll: true });
  });
}
