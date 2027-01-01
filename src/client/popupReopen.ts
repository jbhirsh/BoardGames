/** The pop-up to open again when Back reaches the entry it was left from: its row or card, and its game's name. */
export interface Reopen {
  anchor: string;
  name: string;
}

const entryState = () => (window.history as { state: { reopen?: Reopen } | null }).state;

/** What the current history entry asks to open again, until a pop-up takes the entry over. */
export const reopening = (): Reopen | undefined => entryState()?.reopen;

/** Marks the open pop-up's entry as its link leaves the page, so Back finds the pop-up open. */
export function reopenOnBack(reopen: Reopen) {
  window.history.replaceState({ ...entryState(), reopen }, '');
}
