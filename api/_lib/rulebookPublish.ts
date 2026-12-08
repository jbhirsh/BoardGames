// The owner's Approve (#391, #503): puts the PDF the owner looked at into
// Blob and the database, indexed, and stops. The write-up is the owner's own
// tap on Draft, answered by the site itself. Only the PDF the review names is
// published: its bytes (read back from where the preview left them) must be
// a PDF of the size and hash the review recorded, so what was approved is
// what was previewed.
//
// The store and the indexing are injected (api/_api.ts builds the real ones,
// loaded on first use): the indexing reads the PDF's text, and a scan that
// needs OCR can't be read in the function, so it is refused here with its
// own line. Imports only what Node loads as it stands.

import { and, eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { games, rulebooks } from '../_db/schema.ts';
import { WRITE_UP_PLACES } from '../_db/writeUpStore.ts';
import { contentHash, rulebookPath } from './blobFiles.ts';
import { isPdf } from './rulebookPreview.ts';

/** How long browsers and the edge keep a rulebook, as upload-files.ts's. */
const RULEBOOK_MAX_AGE = 300;

/** What the review recorded of the PDF it is for. */
export interface Previewed {
  game: string;
  size: number;
  hash: string;
}

export interface PublishDeps {
  db: LibSQLDatabase;
  /** The rulebook's own place in the site's store. */
  write: (
    path: string,
    bytes: Uint8Array,
    options: { contentType: string; maxAge: number; replace: boolean },
  ) => Promise<void>;
  remove: (path: string) => Promise<void>;
  /** Indexes the game's rulebook (indexFiles for that game alone); throws, writing nothing, if it breaks a rule. */
  index: (game: string) => Promise<void>;
}

export interface Published {
  ok: boolean;
  line: string;
}

const siteKey = (id: string) => `site/${rulebookPath(id)}`;

/** Publishes the previewed rulebook for `id`; a refusal is an outcome, not a throw. */
export async function publishRulebook(
  deps: PublishDeps,
  id: string,
  review: Previewed | null,
  bytes: Uint8Array | null,
): Promise<Published> {
  const { db } = deps;
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) return { ok: false, line: 'Not published: the game is no longer on the site.' };
  if (!(WRITE_UP_PLACES as readonly string[]).includes(game.status))
    return { ok: false, line: 'Not published: the game was taken off the list.' };
  if ((await db.select({ key: rulebooks.key }).from(rulebooks).where(eq(rulebooks.gameId, id))).length > 0)
    return { ok: false, line: 'Not published: the game already has a rulebook.' };
  if (review === null || bytes === null)
    return { ok: false, line: 'Not published: the preview is missing (search again).' };
  if (review.game !== id) return { ok: false, line: "Not published: the preview is for another game's rulebook." };
  if (!isPdf(bytes) || bytes.length !== review.size || contentHash(bytes) !== review.hash)
    return { ok: false, line: "Not published: the PDF isn't the one that was previewed." };

  const path = siteKey(id);
  try {
    // No rulebook row is named for this game (checked above), so a file already at the path is an orphan: the put refuses it, and the cleanup below clears it.
    await deps.write(path, bytes, { contentType: 'application/pdf', maxAge: RULEBOOK_MAX_AGE, replace: false });
    await db
      .insert(rulebooks)
      .values({ key: id, gameId: id, subSlug: null, slug: null, label: null, position: 0, inSite: true });
    await deps.index(id);
  } catch (err) {
    // Only the row this call inserted, and each cleanup whatever the other does.
    const mine = and(eq(rulebooks.key, id), eq(rulebooks.gameId, id), eq(rulebooks.inSite, true));
    await db
      .delete(rulebooks)
      .where(mine)
      .catch(() => {});
    await deps.remove(path);
    const why = err instanceof Error ? err.message.split('\n').slice(0, 2).join(' ') : 'it failed';
    return { ok: false, line: `Not published: the PDF was refused (${why})` };
  }
  return { ok: true, line: `Published: ${bytes.length} bytes, indexed` };
}
