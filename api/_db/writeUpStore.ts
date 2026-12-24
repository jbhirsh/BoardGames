// A write-up draft's rows (#391), shared by site and tools job: its sources and saving it.
// Imports with `.ts` names, as plain Node loads it.

import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { alias } from 'drizzle-orm/sqlite-core';
import { games, rulebooks, rulebookText, subGames, writeUpDrafts } from './schema.ts';
import { writeUpSource, type Section, type WriteUpSource } from '../_lib/writeUp.ts';

/** The places a game has tool ideas: Coming Soon and the shelf. */
export const COLLECTION = ['owned', 'arriving'] as const;

/** The places a game has a write-up and a rulebook to find: the wishlist, Coming Soon and the shelf (#456). */
export const WRITE_UP_PLACES = ['wanted', 'arriving', 'owned'] as const;

/**
 * A draft's sources: row, description and own rulebooks in tab order, never a sub-game's. They
 * would leak in. Joined by writeUpSource(), as the eval does. A `part` (#575) reads its own
 * first.
 */
export async function sourceOf(
  db: LibSQLDatabase,
  game: Pick<WriteUpSource, 'name' | 'players' | 'dur' | 'description'> & { id: string },
  part = '',
  { withBase = false }: { withBase?: boolean } = {},
): Promise<WriteUpSource> {
  const rows = await db
    .select({
      key: rulebooks.key,
      text: rulebookText.text,
      subSlug: rulebooks.subSlug,
      slug: rulebooks.slug,
      label: rulebooks.label,
    })
    .from(rulebooks)
    .innerJoin(rulebookText, eq(rulebookText.key, rulebooks.key))
    .where(and(eq(rulebooks.gameId, game.id), part === '' ? isNull(rulebooks.subSlug) : undefined))
    .orderBy(asc(rulebooks.position));
  // Part's own rulebook is book 1. Tabs, expansions and extensions add the game's as book 2;
  // deck games and versions read only their own. Nested tabs read earlier ones too.
  // No text means NO_SOURCES.
  const tab = rows.some((row) => row.subSlug === null && row.slug === part)
    ? undefined
    : rows.find((row) => row.slug === part);
  const inside = tab?.subSlug ?? part;
  const chain = rows.filter((row) => row.subSlug === inside);
  const first = chain.filter((row) => row.slug === null);
  const own = tab
    ? [tab, ...chain.slice(0, chain.indexOf(tab))]
    : first.length > 0
      ? first
      : chain.length > 0
        ? chain
        : rows.filter((row) => row.subSlug === null && row.slug === part);
  const [sub] = await db
    .select({ kind: subGames.kind, name: subGames.name, players: subGames.players, dur: subGames.dur })
    .from(subGames)
    .where(and(eq(subGames.gameId, game.id), eq(subGames.slug, inside)));
  const addsToGame = sub === undefined || sub.kind === 'expansion' || sub.kind === 'extension';
  // Only rulebooks with text are read (inner join), so a part with none of its own is empty here.
  let used =
    part === ''
      ? rows
      : own.length > 0 && addsToGame
        ? [...own, ...rows.filter((row) => row.subSlug === null && !own.includes(row))]
        : own;
  // An expansion kept as its own game (Dominion: Prosperity) refers to the base. So a card,
  // not a write-up, appends the base's rulebooks. Standalone versions don't.
  if (withBase && part === '' && used.length > 0) used = [...used, ...(await baseBooks(db, game.id))];
  const texts = new Map(used.map((row) => [row.key, row.text] as const));
  // The card is the sub-game's, so the model is told its name, players and time, not the game's.
  return writeUpSource(
    sub ? { ...game, name: tab?.label ?? sub.name, players: sub.players, dur: sub.dur } : game,
    used.map((row) => row.key),
    texts,
  );
}

/** The rulebooks with text of the game that `gameId` expands (none for a version), in their tabs' order. */
function baseBooks(db: LibSQLDatabase, gameId: string) {
  const expansion = alias(games, 'expansion');
  return db
    .select({
      key: rulebooks.key,
      text: rulebookText.text,
      subSlug: rulebooks.subSlug,
      slug: rulebooks.slug,
      label: rulebooks.label,
    })
    .from(rulebooks)
    .innerJoin(rulebookText, eq(rulebookText.key, rulebooks.key))
    .innerJoin(games, eq(games.id, rulebooks.gameId))
    .innerJoin(
      expansion,
      and(eq(expansion.expands, games.name), eq(expansion.id, gameId), isNull(expansion.expandsKind)),
    )
    .where(isNull(rulebooks.subSlug))
    .orderBy(asc(rulebooks.position));
}

/** A draft as it is saved. */
export interface DraftRow {
  gameId: string;
  sections: Section[];
  unsourced: string[][];
  /** When it was drafted, in ms. */
  createdAt: number;
}

/**
 * Saves the draft, replacing any earlier one, only if the game is still listed. It may move
 * while Claude drafts. False otherwise.
 */
export async function saveDraft(db: LibSQLDatabase, row: DraftRow): Promise<boolean> {
  const saved = await db
    .insert(writeUpDrafts)
    .select(
      db
        .select({
          gameId: games.id,
          sections: sql`${JSON.stringify(row.sections)}`.as('sections'),
          unsourced: sql`${JSON.stringify(row.unsourced)}`.as('unsourced'),
          createdAt: sql`${row.createdAt}`.as('created_at'),
        })
        .from(games)
        .where(and(eq(games.id, row.gameId), inArray(games.status, [...WRITE_UP_PLACES]))),
    )
    .onConflictDoUpdate({
      target: writeUpDrafts.gameId,
      set: {
        sections: sql`excluded.sections`,
        unsourced: sql`excluded.unsourced`,
        createdAt: sql`excluded.created_at`,
      },
    })
    .returning({ gameId: writeUpDrafts.gameId });
  return saved.length > 0;
}
