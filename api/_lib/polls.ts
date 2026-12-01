// What a game night poll's (#291) inputs must look like, as pure functions
// and patterns, so the resolver (api/_resolvers/polls.ts) and its tests
// share one definition: the link's id, a game's key within a poll, a title,
// and how a game's players and time read.

/** A poll lasts this long, in days. */
export const POLL_DAYS = 7;

/** A poll's id: 16 hex characters, 64 random bits, and the whole link. */
export const POLL_ID_RE = /^[0-9a-f]{16}$/;

/** A game in a poll: an added game's `bgg:<id>`, or a shelf game's slug. */
export const POLL_KEY_RE = /^(?:bgg:[1-9][0-9]{0,8}|[a-z0-9][a-z0-9-]{0,63})$/;

/** The most games the owner starts a poll with (friends can add more). */
export const POLL_GAMES_MAX = 40;

const TITLE_MAX = 60;
const TITLE_DEFAULT = 'Game night';

/**
 * A poll's title as one line: control and format characters (newlines,
 * zero-width joiners included) taken out, trimmed, at most 60 characters,
 * and "Game night" when nothing is left.
 */
export function cleanTitle(raw: string): string {
  const one = raw.replace(/\p{C}/gu, '').trim();
  const cut = Array.from(one).slice(0, TITLE_MAX).join('').trim();
  return cut === '' ? TITLE_DEFAULT : cut;
}

/** "2–4", or "2" when the range is one number. */
export const playersText = (min: number, max: number): string => (min === max ? `${min}` : `${min}–${max}`);

/** "45 min", or "1 hr 30 min" past an hour, or "" when unknown (0). */
export function timeText(mins: number): string {
  if (mins <= 0) return '';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

/** An added game's key from its BoardGameGeek id. */
export const bggKey = (id: number): string => `bgg:${id}`;
