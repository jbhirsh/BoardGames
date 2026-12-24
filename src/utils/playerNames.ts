/**
 * Phone's player names (#626), pure, over client/playerNames.ts: newest first, one per person
 * ignoring case, 24 names of 24 characters (`maxLength`).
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
 * Puts `names` first: trimmed, blanks skipped, same person replaced (new spelling), cut to
 * `KEPT_NAMES`.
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

/** The stored list; invalid items are dropped, never cut, which could split an emoji. */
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

/** Whether a box holds any seat's default ("Player 2"), since dropping seats shifts names up. */
export const isDefaultName = (value: string, placeholder: (index: number) => string): boolean =>
  Array.from({ length: SEATS_CHECKED }, (_, i) => placeholder(i)).some((p) => sameName(value, p));

/** Whether a box holds a name someone typed: not blank, and not a default name. */
export const isTyped = (value: string, placeholder: (index: number) => string): boolean =>
  value.trim() !== '' && !isDefaultName(value, placeholder);

/**
 * Names not already seated (including the box's own); once typed, only prefix matches, ignoring
 * case.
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
