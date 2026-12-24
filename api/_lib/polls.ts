import { timeLabel } from './timeLabel.js';

// A game night poll's (#291) input shapes, shared with tests: link id, game key,
// title, players and time wording.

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

/** A title as one line without control or format characters, at most 60; "Game night" if empty. */
export function cleanTitle(raw: string): string {
  const one = raw.replace(/\p{C}/gu, '').trim();
  const cut = Array.from(one).slice(0, TITLE_MAX).join('').trim();
  return cut === '' ? TITLE_DEFAULT : cut;
}

/** "2–4", or "2" when the range is one number. */
export const playersText = (min: number, max: number): string => (min === max ? `${min}` : `${min}–${max}`);

/** A poll game's time as the collection's cards say it ("45 min", "1.5 hrs"), or "" when unknown (0). */
export const timeText = (mins: number): string => timeLabel(0, mins);

/** An added game's key from its BoardGameGeek id. */
export const bggKey = (id: number): string => `bgg:${id}`;
