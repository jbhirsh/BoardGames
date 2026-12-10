/**
 * Router state a home-page link carries into a sub-page. It marks the
 * history entry before that page as the list, so the page's Back link can
 * return to it as it was left (see BackLink).
 */
export const FROM_LIST = { fromList: true } as const;

/** Whether a page was reached from the list, given its location's state. */
export function cameFromList(state: unknown): boolean {
  return (state as { fromList?: unknown } | null)?.fromList === true;
}

/**
 * Router state a game's rules page puts on its links to the game's tools (who
 * starts, the timer, the score pad): the page to come back to. Without it
 * those pages' Back link goes to the home page.
 */
export function cameFromPage(path: string) {
  return { backTo: path } as const;
}

/** The page a tool page was opened from, given its location's state, or undefined. */
export function backToPage(state: unknown): string | undefined {
  const path = (state as { backTo?: unknown } | null)?.backTo;
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : undefined;
}

/** Whether a deck game's page was opened from the Card Deck's overview, given its location's state. */
export function cameFromDeck(state: unknown): boolean {
  return (state as { fromDeck?: unknown } | null)?.fromDeck === true;
}
