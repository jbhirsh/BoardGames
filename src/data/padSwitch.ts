/**
 * The switch from a score pad written in code to the owner's approved cards
 * (#575). A pad is one unit: the stored one replaces it only when its Scoring
 * Rules and a playable Score Calculator are both approved for that exact game
 * or game inside one, never the game's card for a part that has a pad of its
 * own. 7 Wonders, Ticket to Ride, Dominion and the campaign sheet keep their
 * screens whatever is approved.
 */
import { isPlayable, type GameCards } from './gameCards';
import type { ScorePad } from './scoreCalculators';

const STAYING: ReadonlySet<ScorePad['kind']> = new Set(['seven-wonders', 'ticket-to-ride', 'dominion', 'campaign']);

export const staysInCode = (pad: ScorePad): boolean => STAYING.has(pad.kind);

/** Whether `own`, the approved cards of the pad's own game or part, replace a pad that can switch. */
export const padSwitches = (own: GameCards | undefined): boolean =>
  own?.scoring !== undefined && isPlayable(own.calculator);

/**
 * Whether an approved setup card would drop Dominion's Choose Kingdom cards
 * button, which hangs on the line id `kingdom`: the API refuses such an
 * approval, and the review sheet says why (the API's copy is in
 * api/_resolvers/gameCards.ts).
 */
export const lacksKingdom = (gameId: string, part: string, card: { lines: readonly { id: string }[] }): boolean =>
  gameId === 'dominion' && (part === '' || part === 'intrigue') && !card.lines.some((l) => l.id === 'kingdom');
