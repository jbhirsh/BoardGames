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

const COUNT_WORDS = 'one two three four five six seven eight nine ten eleven twelve'.split(' ');

const listed = (names: string[]): string => {
  if (names.length > 3) return `${names.slice(0, 3).join(', ')} and more`;
  const last = must(names.at(-1));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${last}` : last;
};

/**
 * A deck's line while players or time drop some of its games: how many fit, and which. Null for other games, and when
 * all or none fit, which leaves the written line.
 */
export function deckLine(subs: SubGame[], state: TableFilter): string | null {
  if (!isDeck(subs)) return null;
  const fit = fittingSubgames(subs, state);
  if (fit.length === 0 || fit.length === listedSubgames(subs).length) return null;
  const count = `${COUNT_WORDS[fit.length - 1] ?? fit.length} ${subgameNoun(subs, fit.length)}`;
  const seats = state.players ? ` for ${state.players} ${state.players === 1 ? 'player' : 'players'}` : '';
  const budget = state.duration === 'all' ? '' : ` in ${state.duration} minutes or less`;
  const time = state.exactMins ? ` in ${state.exactMins} minutes` : budget;
  return `One standard deck, ${count}${seats}${time}: ${listed(fit.map((s) => s.name))}.`;
}

/** Whether a version name starts with its game's at a word edge, so "Catan Junior" isn't "Cat". */
export function namesGame(version: string, game: string): boolean {
  return version.startsWith(game) && !/[\p{L}\p{N}]/u.test(version.charAt(game.length));
}
