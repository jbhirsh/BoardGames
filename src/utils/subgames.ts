import type { Game, GameWithSubgames, SubGame, SubGameKind } from '../data/types';
import { fitsTable, isDeck, tableFiltered, type TableFilter } from './filterGames';

/** Whether a game holds others, as the add-ons tag and list need it to. */
export function hasSubgames(game: Game): game is GameWithSubgames {
  return game.subgames !== undefined;
}

/**
 * The games inside a game that are listed as add-ons. An extension (Catan's
 * 5–6 players) is part of the game itself: the game fits its player counts
 * and its setup card and rules tab reach it, so it is never a row or a count.
 */
export function listedSubgames(subs: SubGame[]): SubGame[] {
  return subs.filter((s) => s.kind !== 'extension');
}

/**
 * What the games inside a game are: "game(s)" for a deck's card games, the
 * kind when they all share one ("expansion(s)", "version(s)"), "add-on(s)"
 * when they mix.
 */
export function subgameNoun(all: SubGame[], count: number): string {
  const subs = listedSubgames(all);
  const word = isDeck(subs) ? 'game' : (sharedKind(subs) ?? 'add-on');
  return count === 1 ? word : `${word}s`;
}

function sharedKind(subs: SubGame[]): SubGameKind | null {
  return subs.length > 0 && subs.every((s) => s.kind === subs[0].kind) ? subs[0].kind : null;
}

/**
 * The kind to tag a game inside another with, or null: a deck's card games
 * need no tag, and "5–6 Player Extension" already says what it is.
 */
export function shownKind(name: string, kind: SubGameKind): Exclude<SubGameKind, 'card-game'> | null {
  if (kind === 'card-game' || name.toLowerCase().includes(kind)) return null;
  return kind;
}

/** What a list of games inside a game is called. */
export function subgameTitle(all: SubGame[]): string {
  const subs = listedSubgames(all);
  if (isDeck(subs)) return 'Games in this deck';
  const plural = subgameNoun(subs, 2);
  return plural[0].toUpperCase() + plural.slice(1);
}

/**
 * The games inside a game that fit the players and time filters, in the
 * data's order; with neither filter on, all of them.
 */
export function fittingSubgames(subs: SubGame[], state: TableFilter): SubGame[] {
  const listed = listedSubgames(subs);
  return tableFiltered(state) ? listed.filter((s) => fitsTable(s, state)) : listed;
}

/**
 * The card button's short label, where its full one won't fit: "+2", or
 * "1 of 3" under a filter (whose full label overflows even a phone's footer).
 * Its words start subgameLabel's, so they stay in the button's name.
 */
export function subgameShortLabel(subs: SubGame[], state: TableFilter): string {
  const total = listedSubgames(subs).length;
  if (!tableFiltered(state)) return `+${total}`;
  return `${fittingSubgames(subs, state).length} of ${total}`;
}

/** What the card's button says: how many games are inside, or how many fit. */
export function subgameLabel(subs: SubGame[], state: TableFilter): string {
  const total = listedSubgames(subs).length;
  if (!tableFiltered(state)) return `+${total} ${subgameNoun(subs, total)}`;
  const fit = fittingSubgames(subs, state).length;
  return `${fit} of ${total} ${subgameNoun(subs, total)} fit`;
}
