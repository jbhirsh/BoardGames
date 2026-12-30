import type { SubGame, SubGameKind } from '../data/types';
import { fitsTable, isDeck, tableFiltered, type TableFilter } from './filterGames';
import { must } from '../../shared/must.ts';

/**
 * Inner games listed as add-ons. Extensions are part of the game (counts, setup, rules tab), never
 * rows or counts.
 */
export function listedSubgames(subs: SubGame[]): SubGame[] {
  return subs.filter((s) => s.kind !== 'extension');
}

/** Inner games' noun: "game(s)" for decks, the shared kind, else "add-on(s)". */
export function subgameNoun(all: SubGame[], count: number): string {
  const subs = listedSubgames(all);
  const word = isDeck(subs) ? 'game' : (sharedKind(subs) ?? 'add-on');
  return count === 1 ? word : `${word}s`;
}

function sharedKind(subs: SubGame[]): SubGameKind | null {
  return subs.length > 0 && subs.every((s) => s.kind === must(subs[0]).kind) ? must(subs[0]).kind : null;
}

/** An inner game's kind tag, or null: deck games and "5–6 Player Extension" need none. */
export function shownKind(name: string, kind: SubGameKind): Exclude<SubGameKind, 'card-game'> | null {
  if (kind === 'card-game' || name.toLowerCase().includes(kind)) return null;
  return kind;
}

/** What a list of games inside a game is called. */
export function subgameTitle(all: SubGame[]): string {
  const subs = listedSubgames(all);
  if (isDeck(subs)) return 'Games in this deck';
  const plural = subgameNoun(subs, 2);
  return must(plural[0]).toUpperCase() + plural.slice(1);
}

/** Inner games fitting players and time, in data order; all if unfiltered. */
export function fittingSubgames(subs: SubGame[], state: TableFilter): SubGame[] {
  const listed = listedSubgames(subs);
  return tableFiltered(state) ? listed.filter((s) => fitsTable(s, state)) : listed;
}

/** Whether a version name starts with its game's at a word edge, so "Catan Junior" isn't "Cat". */
export function namesGame(version: string, game: string): boolean {
  return version.startsWith(game) && !/[\p{L}\p{N}]/u.test(version.charAt(game.length));
}
