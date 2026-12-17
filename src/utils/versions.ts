import type { Game, SubGame } from '../data/types';
import { isDeck } from './filterGames';
import { rulebooks, type Rulebook } from './rulebooks';

const MOST_COUNTS = 8;

/**
 * Whether a game's rulebooks are a base game with add-ons (Catan's Cities &
 * Knights and 5–6 Player Extension, Dominion's expansions): its page turns
 * between them with the dots and arrows the card pop-up has, instead of a tab
 * strip (an add-on with no rulebook of its own is one more page, blankVersions).
 * A deck of separate games, or a game with box after box of rules,
 * keeps its tabs.
 */
export function hasVersionPager(game: Game): boolean {
  const subs = game.subgames ?? [];
  const withRules = subs.filter((s) => s.rules);
  if (!game.rules || isDeck(subs) || game.moreRules?.length) return false;
  if (withRules.length === 0 && blankVersions(game).length === 0) return false;
  if (withRules.some((s) => s.kind === 'card-game' || s.moreRules?.length)) return false;
  const lo = Math.min(game.min, ...withRules.map((s) => s.min));
  const hi = Math.max(game.max, ...withRules.map((s) => s.max));
  if (hi - lo + 1 > MOST_COUNTS) return false;
  // A count nothing seats leaves a hole in the range: such a game keeps its tabs.
  const seated = (n: number) => (n >= game.min && n <= game.max) || withRules.some((s) => n >= s.min && n <= s.max);
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).every(seated);
}

/**
 * The add-ons of a game with a rulebook that have none of their own (Arkham
 * Horror's Dunwich Horror): each is a page of its game's pager with its header
 * and a line saying its rulebook isn't here yet, as a game on its way is.
 */
export function blankVersions(game: Game): SubGame[] {
  if (!game.rules || game.moreRules?.length) return [];
  return (game.subgames ?? []).filter((s) => !s.rules && (s.kind === 'expansion' || s.kind === 'version'));
}

/** What a versioned game's pager turns between: its rulebooks, then its add-ons that have none (`part` is the page's address). */
export function versionPages(game: Game): { part: string | undefined; label: string }[] {
  return [
    ...rulebooks(game).map((b) => ({ part: b.part, label: b.label })),
    ...blankVersions(game).map((s) => ({ part: s.slug, label: s.name })),
  ];
}

/** A group of a series' rulebooks: the game's own box after box (Games 1 to 7), or an add-on's (Boxes 1 to 4). */
export interface BookGroup {
  /** What the header's pager calls it. */
  name: string;
  /** Asked in the setup card to pick among its books. */
  ask: string;
  books: Rulebook[];
}

/**
 * The rulebooks of a game that plays on box after box (Hogwarts Battle's
 * Games 1 to 7, the Monster Box's Boxes 1 to 4), in one group each: the game
 * itself, then each add-on that has rulebooks. The header's pager turns
 * between the groups, and the setup card asks which game or box of the one on
 * screen. A game with no further rulebooks is no series.
 */
export function bookGroups(game: Game): BookGroup[] | null {
  if (!game.moreRules?.length || isDeck(game.subgames)) return null;
  const all = rulebooks(game);
  const own = all.filter((b) => b.kind === undefined);
  const groups: BookGroup[] = [{ name: game.name, ask: 'Which game are you playing?', books: own }];
  for (const s of game.subgames ?? []) {
    const books = all.filter(
      (b) => b.kind !== undefined && (b.part === s.slug || s.moreRules?.some((r) => r.slug === b.part)),
    );
    if (books.length) groups.push({ name: s.name, ask: books.length > 1 ? 'Which box are you playing?' : '', books });
  }
  return groups;
}
