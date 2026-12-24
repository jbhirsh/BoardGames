import type { Game, SubGame } from '../data/types';
import { isDeck } from './filterGames';
import { rulebooks, type Rulebook } from './rulebooks';

const MOST_COUNTS = 8;

/**
 * Whether a game is base plus add-ons (Catan, Dominion), paged with dots and arrows, not tabs.
 * Add-ons without books count (blankVersions). Decks and box series keep tabs.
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

/** Add-ons without rulebooks (Dunwich Horror): pager pages saying it isn't here yet. */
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

/** A series group: the game's boxes (Games 1–7), or an add-on's (Boxes 1–4). */
export interface BookGroup {
  /** What the header's pager calls it. */
  name: string;
  /** Asked in the setup card to pick among its books. */
  ask: string;
  books: Rulebook[];
}

/**
 * A box-series game's rulebooks by group (Hogwarts Battle, Monster Box): the pager switches groups;
 * setup asks which. None without further books.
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
