/**
 * The games a play can be logged for (#627), as the log's sheet and page
 * name them: each game on the shelf, and in a box of games (the Card Deck)
 * each game inside it instead of the box, as a play records the game that
 * was played (`part`, its slug). Pure, over the collection.
 */

import type { Game } from '../data/types';
import { pageArt } from '../data/deckIcons';
import { isDeck } from './filterGames';

/** A game to log a play of: its id, the part played ('' for the game itself), and how the log shows it. */
export interface PlayGame {
  gameId: string;
  part: string;
  name: string;
  img?: string;
}

/** Every game a play can be logged for, by name. */
export function playGames(collection: readonly Game[]): PlayGame[] {
  return collection
    .flatMap((game) =>
      isDeck(game.subgames)
        ? game.subgames!.map((sub) => ({ gameId: game.slug, part: sub.slug, name: sub.name, img: pageArt(game, sub) }))
        : [{ gameId: game.slug, part: '', name: game.name, img: game.img }],
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/**
 * How the log shows a play of `gameId`'s `part`: the part's own name and art
 * where the game has it, else the game's; the id alone for a game the
 * collection doesn't hold (yet, or any more).
 */
export function playGameOf(collection: readonly Game[], gameId: string, part: string): PlayGame {
  const game = collection.find((g) => g.slug === gameId);
  if (!game) return { gameId, part, name: gameId };
  const sub = part ? game.subgames?.find((s) => s.slug === part) : undefined;
  return { gameId, part, name: sub?.name ?? game.name, img: pageArt(game, sub) };
}
