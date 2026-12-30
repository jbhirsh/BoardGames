/**
 * Games a play can log (#627): shelf games, with a box (Card Deck) replaced by its inner games
 * (`part`). Pure.
 */

import type { Game } from '../data/types';
import { pageArt } from '../data/deckIcons';
import { isDeck } from './filterGames';
import { must } from '../../shared/must.ts';

/** A loggable game: id, part ('' is the game) and display. */
export interface PlayGame {
  gameId: string;
  part: string;
  name: string;
  img?: string;
  /** A co-op game: the table wins or loses it together. */
  coop?: boolean;
}

/** Marks a play of a co-op game, or of a game inside its box. */
export const coopOf = (game: Game) => (game.group === 'coop' ? { coop: true } : {});

/** Every game a play can be logged for, by name. */
export function playGames(collection: readonly Game[]): PlayGame[] {
  return collection
    .flatMap((game) =>
      isDeck(game.subgames)
        ? must(game.subgames).map((sub) => ({
            gameId: game.slug,
            part: sub.slug,
            name: sub.name,
            img: pageArt(game, sub),
            ...coopOf(game),
          }))
        : [{ gameId: game.slug, part: '', name: game.name, img: game.img, ...coopOf(game) }],
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** A play's display: the part's name and art, else the game's; bare id if not in the collection. */
export function playGameOf(collection: readonly Game[], gameId: string, part: string): PlayGame {
  const game = collection.find((g) => g.slug === gameId);
  if (!game) return { gameId, part, name: gameId };
  const sub = part ? game.subgames?.find((s) => s.slug === part) : undefined;
  return { gameId, part, name: sub?.name ?? game.name, img: pageArt(game, sub), ...coopOf(game) };
}
