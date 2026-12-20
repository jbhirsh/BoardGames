/**
 * The names of the people a phone plays with (#626), as pure helpers over the
 * list `src/client/playerNames.ts` keeps in localStorage: newest first, one
 * entry a person whatever the case, at most 24 names of at most 24
 * characters each (a name box's `maxLength`).
 */

/** How many names are kept; the oldest drops off. */
export const KEPT_NAMES = 24;

/** The longest name kept, in UTF-16 code units as a box's `maxLength` counts them. */
export const NAME_MAX = 24;

/** The key two names share when they're the same person: trimmed, NFC, lower case. */
export const nameKey = (name: string): string => name.trim().normalize('NFC').toLowerCase();

/** Whether two names are the same person's. */
export const sameName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);

/**
 * The list with `names` put in front, in the order given: each trimmed, a
 * blank one skipped, an earlier entry for the same person dropped (the new
 * spelling wins), and the list cut to the newest `KEPT_NAMES`.
 */
export function mergeNames(list: readonly string[], names: readonly string[]): string[] {
  const front: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name || name.length > NAME_MAX || front.some((n) => sameName(n, name))) continue;
    front.push(name);
  }
  const rest = list.filter((n) => !front.some((f) => sameName(f, n)));
  return [...front, ...rest].slice(0, KEPT_NAMES);
}

/** The list without that person's name. */
export const withoutName = (list: readonly string[], name: string): string[] => list.filter((n) => !sameName(n, name));

/**
 * What's stored, as a list: anything that isn't an array gives none, and an
 * item that isn't a name we'd keep (not a string, blank, too long, a repeat)
 * is dropped, never cut, since cutting can split an emoji in two.
 */
export function readNames(stored: unknown): string[] {
  if (!Array.isArray(stored)) return [];
  const kept: string[] = [];
  for (const item of stored as unknown[]) {
    if (typeof item !== 'string') continue;
    const name = item.trim();
    if (!name || name.length > NAME_MAX || kept.some((n) => sameName(n, name))) continue;
    kept.push(name);
    if (kept.length === KEPT_NAMES) break;
  }
  return kept;
}

/** How many seats' default names a value is checked against: more than any table has. */
const SEATS_CHECKED = 64;

/**
 * Whether a box holds a seat's default name ("Player 2"), any seat's: a pad
 * that drops a seat moves the rest up, so box 1 can hold "Player 2".
 */
export const isDefaultName = (value: string, placeholder: (index: number) => string): boolean =>
  Array.from({ length: SEATS_CHECKED }, (_, i) => placeholder(i)).some((p) => sameName(value, p));

/** Whether a box holds a name someone typed: not blank, and not a default name. */
export const isTyped = (value: string, placeholder: (index: number) => string): boolean =>
  value.trim() !== '' && !isDefaultName(value, placeholder);

/**
 * The names to offer under a box: those not already in a seat, and, once
 * the box holds a typed name, only those that start with it (case aside).
 * A box's own name is a seat's too, so it is never offered back to it.
 */
export function namesToOffer(
  list: readonly string[],
  seats: readonly string[],
  index: number,
  placeholder: (index: number) => string,
): string[] {
  const typed = seats[index] ?? '';
  const filtering = isTyped(typed, placeholder);
  return list.filter(
    (n) => !seats.some((s) => sameName(s, n)) && (!filtering || nameKey(n).startsWith(nameKey(typed))),
  );
}

/** The seats' names worth remembering: blanks and default names left out. */
export const namesToRemember = (seats: readonly string[], placeholder: (index: number) => string): string[] =>
  seats.filter((s) => isTyped(s, placeholder));
