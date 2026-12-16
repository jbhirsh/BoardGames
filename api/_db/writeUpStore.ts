// A write-up draft's rows (#391), read and written the same way by the site
// (api/_resolvers/writeUps.ts) and the fill-in run's tools job
// (api/_lib/toolIdeasJob.ts): what a game's draft is written from, and the
// draft saved in `write_up_drafts`. Imports its siblings with their `.ts`
// names, as the script loads it under plain Node (api/tsconfig.json says why).

import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { games, rulebooks, rulebookText, subGames, writeUpDrafts } from './schema.ts';
import { writeUpSource, type Section, type WriteUpSource } from '../_lib/writeUp.ts';

/** The places a game has tool ideas: Coming Soon and the shelf. */
export const COLLECTION = ['owned', 'arriving'] as const;

/** The places a game has a write-up and a rulebook to find: the wishlist, Coming Soon and the shelf (#456). */
export const WRITE_UP_PLACES = ['wanted', 'arriving', 'owned'] as const;

/**
 * What a draft of `game` is written from: its row, its description and the
 * text of each rulebook of its own (no `sub_slug`: the rules of a game inside
 * it, such as Ticket to Ride Europe or Catan's Cities and Knights, would leak
 * into its write-up) in its tabs' order (`rulebooks.position`), put together
 * by writeUpSource() as the eval puts it together. For a card's `part` (a sub-game
 * or a tab, #575) its own rulebook comes first instead, as below.
 */
export async function sourceOf(
  db: LibSQLDatabase,
  game: Pick<WriteUpSource, 'name' | 'players' | 'dur' | 'description'> & { id: string },
  part = '',
): Promise<WriteUpSource> {
  const rows = await db
    .select({
      key: rulebooks.key,
      text: rulebookText.text,
      subSlug: rulebooks.subSlug,
      slug: rulebooks.slug,
    })
    .from(rulebooks)
    .innerJoin(rulebookText, eq(rulebookText.key, rulebooks.key))
    .where(and(eq(rulebooks.gameId, game.id), part === '' ? isNull(rulebooks.subSlug) : undefined))
    .orderBy(asc(rulebooks.position));
  // A part's own rulebook is book 1: a sub-game's, or a tab's. What adds to the game (a tab, an
  // expansion, an extension) has the game's own rulebooks after it as book 2, for the steps it sends
  // you back to; a game inside a deck, or a version that stands alone, reads its own only. A part with
  // no rulebook text of its own has no source at all, so Generate refuses it (NO_SOURCES).
  const mine = (row: (typeof rows)[number]) => row.subSlug === part || (row.subSlug === null && row.slug === part);
  const own = rows.filter(mine);
  const [sub] = await db
    .select({ kind: subGames.kind, name: subGames.name, players: subGames.players, dur: subGames.dur })
    .from(subGames)
    .where(and(eq(subGames.gameId, game.id), eq(subGames.slug, part)));
  const addsToGame = sub === undefined || sub.kind === 'expansion' || sub.kind === 'extension';
  // Only rulebooks with text are read (inner join), so a part with none of its own is empty here.
  const used =
    part === ''
      ? rows
      : own.length > 0 && addsToGame
        ? [...own, ...rows.filter((row) => !mine(row) && row.subSlug === null)]
        : own;
  const texts = new Map(used.map((row) => [row.key, row.text] as const));
  // The card is the sub-game's, so the model is told its name, players and time, not the game's.
  return writeUpSource(
    sub ? { ...game, name: sub.name, players: sub.players, dur: sub.dur } : game,
    used.map((row) => row.key),
    texts,
  );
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
 * Saves the draft, replacing any earlier one, only if its game is still on
 * the wishlist, Coming Soon or the shelf as the statement runs (the game may have been
 * removed or moved while Claude drafted): one INSERT … SELECT. False when it
 * wasn't.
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
