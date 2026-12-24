import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { CollectionGame } from '../../../api/_db/collectionRules';
import { games, rulebooks, subGames } from '../../../api/_db/schema';
import { artPath, contentHash } from '../../../api/_lib/blobFiles';

/**
 * What indexing records, faked from ids: art paths by picture hash,
 * rulebook size and hash. Tests needing file addresses import it; others
 * see the unindexed collection.
 */
export const indexedHash = (what: string): string => contentHash(new TextEncoder().encode(what));
export const indexedSize = (key: string): number => 1000 + key.length;

/**
 * Writes a collection as the hand-run one-off import did (#376; not in repo):
 * games, sub_games, rulebooks, in seed order.
 */
export async function importCollection(
  db: LibSQLDatabase,
  collection: CollectionGame[],
  { indexed = false }: { indexed?: boolean } = {},
): Promise<void> {
  const gameRows = collection.map((g, position): typeof games.$inferInsert => ({
    id: g.id,
    name: g.name,
    status: g.status === 'ARRIVING' ? 'arriving' : 'owned',
    source: 'curated',
    players: g.players,
    minPlayers: g.minPlayers,
    maxPlayers: g.maxPlayers,
    dur: g.dur,
    minutes: g.minutes,
    description: g.description,
    keywords: g.keywords,
    video: g.video,
    image: g.image,
    ...(indexed ? { artPath: artPath(g.id, indexedHash(`art ${g.id}`)), artHash: indexedHash(`art ${g.id}`) } : {}),
    bggId: g.bggId,
    short: g.short,
    bggSummary: g.bggSummary,
    collectionGroup: g.group,
    arriving: g.arriving,
    position,
    detail: g.detail,
    houseRules: g.houseRules,
  }));
  const subGameRows = collection.flatMap((g) =>
    g.subgames.map((s, position): typeof subGames.$inferInsert => ({ gameId: g.id, position, ...s })),
  );
  const rulebookRows = collection.flatMap((g) =>
    g.rulebooks.map((r, position): typeof rulebooks.$inferInsert => ({
      key: r.key,
      gameId: g.id,
      subSlug: r.sub,
      slug: r.slug,
      label: r.label,
      position,
      ...(indexed ? { size: indexedSize(r.key), hash: indexedHash(`pdf ${r.key}`) } : {}),
    })),
  );
  if (gameRows.length > 0) await db.insert(games).values(gameRows);
  if (subGameRows.length > 0) await db.insert(subGames).values(subGameRows);
  if (rulebookRows.length > 0) await db.insert(rulebooks).values(rulebookRows);
}
