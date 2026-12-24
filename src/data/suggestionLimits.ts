// Mirrors api/_lib/limits.ts wishlist bounds (no cross-imports), tested: looser forms get API
// rejections, stricter block valid input.

/** A game's name, in characters. */
export const GAME_MIN = 2;
export const GAME_MAX = 80;
/** A suggester's display name, in characters (the length NAME_RE allows). */
export const NAME_MAX = 30;
/** The note shown on the card in quotes, in characters. */
export const NOTE_MAX = 200;
/** A game on its way's due label ("December 2"), in characters. */
export const ARRIVING_MAX = 40;
/** A game's description, the owner's or BGG's whole one, in characters. */
export const DESC_MAX = 5000;
/** The most players the owner can set. */
export const PLAYERS_MAX = 99;
/** The longest playing time the owner can set, in minutes. */
export const MINS_MAX = 600;
/** The one line a card shows (a game's short description), in characters. */
export const SHORT_MAX = 160;
