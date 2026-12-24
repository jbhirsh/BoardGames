/**
 * Router state from home links, marking the previous entry as the list so Back returns to it
 * (BackLink).
 */
export const FROM_LIST = { fromList: true } as const;

/** Whether a page was reached from the list, given its location's state. */
export function cameFromList(state: unknown): boolean {
  return (state as { fromList?: unknown } | null)?.fromList === true;
}

/** Router state from a rules page's tool links, giving their Back target; without it, home. */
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
