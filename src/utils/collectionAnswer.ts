import { collectionGame, type AnsweredGame, type AnsweredSubGame } from '../data/collection';
import { GROUPS } from '../data/keywords';
import type { Game, GroupId, SubGameKind } from '../data/types';

/**
 * The query's `collection` for the page, untrusted (network or saved).
 * - `group` and `kind` are strings; unknown values drop the game, like unknown keywords.
 * - Old inner games without keywords take their game's.
 * - Missing rulebook or art (#384) stays empty, so Rules searches the web.
 * - Split by status: shelf in owner order, and Coming Soon.
 */

/** A collection game as codegen types the answer: `group` and `kind` any string. */
export type UncheckedGame = Omit<AnsweredGame, 'group' | 'subgames'> & {
  group: string;
  subgames: ReadonlyArray<Omit<AnsweredSubGame, 'kind' | 'keywords'> & { kind: string; keywords?: string[] }>;
};

const KINDS: Record<SubGameKind, null> = { expansion: null, extension: null, version: null, 'card-game': null };

const isGroup = (group: string): group is GroupId => Object.hasOwn(GROUPS, group);
const isKind = (kind: string): kind is SubGameKind => Object.hasOwn(KINDS, kind);

/** The game as the adapter takes it, or null for a group this build doesn't know. */
function checked(g: UncheckedGame): AnsweredGame | null {
  if (!isGroup(g.group)) return null;
  const subgames = g.subgames.flatMap((s) =>
    isKind(s.kind) ? [{ ...s, kind: s.kind, keywords: s.keywords ?? [] }] : [],
  );
  return { ...g, group: g.group, subgames };
}

/**
 * Whether all statuses are known (OWNED, ARRIVING). A newer API's status would read as shelf, so
 * the answer counts as unloaded (GamesProvider).
 */
export const knownStatuses = (answered: readonly { status: string }[]): boolean =>
  answered.every((g) => g.status === 'OWNED' || g.status === 'ARRIVING');

/** The answered collection as the page shows it, split into the shelf and Coming Soon. */
export function readCollection(answered: readonly UncheckedGame[]): { shelf: Game[]; comingSoon: Game[] } {
  const games = answered.flatMap((g) => {
    const known = checked(g);
    return known ? [{ game: collectionGame(known), arriving: known.status === 'ARRIVING' }] : [];
  });
  return {
    shelf: games.filter((g) => !g.arriving).map((g) => g.game),
    comingSoon: games.filter((g) => g.arriving).map((g) => g.game),
  };
}
