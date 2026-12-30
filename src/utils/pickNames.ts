import type { Pick } from './resolvePick';

/** What a pick is called: a deck's game on its own ("Hearts"), an add-on with its game. */
export function pickNames(pick: Pick | undefined) {
  const sub = pick?.sub;
  const ownGame = sub?.kind === 'card-game';
  const playName = ownGame ? sub.name : (pick?.game.name ?? '');
  // What the dialog and the live region announce, add-on included.
  const spoken = pick ? `Tonight, play — ${sub && !ownGame ? `${playName} with the ${sub.name}` : playName}` : '';
  // The slug plays of a deck's own game are logged under.
  return { ownPart: ownGame ? sub.slug : '', playName, spoken };
}
