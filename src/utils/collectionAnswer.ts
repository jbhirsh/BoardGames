import { collectionGame, type AnsweredGame, type AnsweredSubGame } from '../data/collection';
import { GROUPS } from '../data/keywords';
import type { Game, GroupId, SubGame, SubGameKind } from '../data/types';

/**
 * The games query's `collection` as the page reads it (GamesProvider): the
 * network's answer, or the service worker's saved one, so read as data from
 * outside.
 *   - Its `group` and `kind` are plain strings to the client (codegen);
 *     the API holds them to the app's lists (api/_db/collectionRules.ts),
 *     and a game or a game inside one filed under a value this build doesn't
 *     know is left out, as an unknown keyword is (data/collection.ts).
 *   - A rulebook or box art the answer names but this build lacks (a game
 *     added to the database after the build: its PDF and art come with the
 *     next deploy) is left off, so its Rules link searches the web and its
 *     art's place stays empty, rather than a dead link or a broken image.
 *   - It is split by status, as the page always showed it: the shelf, in the
 *     owner's order, and the games on their way (Coming Soon).
 */

/** A collection game as codegen types the answer: `group` and `kind` any string. */
export type UncheckedGame = Omit<AnsweredGame, 'group' | 'subgames'> & {
  group: string;
  subgames: ReadonlyArray<Omit<AnsweredSubGame, 'kind'> & { kind: string }>;
};

/** What this build serves: each rulebook's size by its path, and the box art's paths. */
export interface BuildFiles {
  rulebooks: Readonly<Record<string, number>>;
  art: ReadonlySet<string>;
}

const KINDS: Record<SubGameKind, true> = { expansion: true, extension: true, version: true, 'card-game': true };

const isGroup = (group: string): group is GroupId => Object.hasOwn(GROUPS, group);
const isKind = (kind: string): kind is SubGameKind => Object.hasOwn(KINDS, kind);

/** The game as the adapter takes it, or null for a group this build doesn't know. */
function checked(g: UncheckedGame): AnsweredGame | null {
  if (!isGroup(g.group)) return null;
  const subgames = g.subgames.flatMap((s) => (isKind(s.kind) ? [{ ...s, kind: s.kind }] : []));
  return { ...g, group: g.group, subgames };
}

/** A game or a game inside one with only the rulebooks this build has. */
function servedBooks<T extends Pick<SubGame, 'rules' | 'rulesLabel' | 'moreRules'>>(t: T, files: BuildFiles): T {
  const has = (pdf: string) => Object.hasOwn(files.rulebooks, pdf);
  const { rules, rulesLabel, moreRules, ...rest } = t;
  const more = (moreRules ?? []).filter((r) => has(r.pdf));
  return {
    ...rest,
    ...(rules && has(rules) ? { rules, ...(rulesLabel ? { rulesLabel } : {}) } : {}),
    ...(more.length > 0 ? { moreRules: more } : {}),
  } as T;
}

/** A game with only the files this build has. */
function served(game: Game, files: BuildFiles): Game {
  const { img, ...rest } = servedBooks(game, files);
  return {
    ...rest,
    ...(img && files.art.has(img) ? { img } : {}),
    ...(game.subgames ? { subgames: game.subgames.map((s) => servedBooks(s, files)) } : {}),
  };
}

/**
 * Whether every game in the answer has a status this build knows (OWNED or
 * ARRIVING). An answer with another one (a newer API's) would otherwise
 * read as a shelf game, a wrong list, so the page treats the whole answer as
 * one that didn't load (GamesProvider), as it does a saved answer with no
 * collection.
 */
export const knownStatuses = (answered: readonly { status: string }[]): boolean =>
  answered.every((g) => g.status === 'OWNED' || g.status === 'ARRIVING');

/** The answered collection as the page shows it, split into the shelf and Coming Soon. */
export function readCollection(
  answered: readonly UncheckedGame[],
  files: BuildFiles,
): { shelf: Game[]; comingSoon: Game[] } {
  const games = answered.flatMap((g) => {
    const known = checked(g);
    return known ? [{ game: served(collectionGame(known), files), arriving: known.status === 'ARRIVING' }] : [];
  });
  return {
    shelf: games.filter((g) => !g.arriving).map((g) => g.game),
    comingSoon: games.filter((g) => g.arriving).map((g) => g.game),
  };
}
