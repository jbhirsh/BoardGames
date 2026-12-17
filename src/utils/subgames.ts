import type { SubGame, SubGameKind } from '../data/types';
import { fitsTable, isDeck, tableFiltered, type TableFilter } from './filterGames';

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

/** Whether a version's name already leads with its game's ("7 Wonders Duel" in "7 Wonders"), at a word's edge, so "Catan Junior" doesn't count as "Cat". */
export function namesGame(version: string, game: string): boolean {
  return version.startsWith(game) && !/[\p{L}\p{N}]/u.test(version.charAt(game.length));
}
