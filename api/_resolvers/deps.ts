// What the games and suggestions resolvers need from outside: the database, BoardGameGeek, the
// store and the mailer.

import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { LookupResult, BggItem } from '../_lib/bgg.js';
import type { ArtDeps } from '../_lib/boxArt.js';
import type { CoversResult } from '../_lib/editions.js';
import type { FileStoreDeps } from '../_lib/blobFiles.js';
import type { Mailer } from '../_lib/mail.js';

export interface SuggestionsDeps {
  db: () => Promise<LibSQLDatabase>;
  /** Fills in a game's details on approval, or says why not; null skips it. */
  lookup?: ((name: string, similar?: boolean) => Promise<LookupResult>) | null;
  /** Details by BGG id (moving entries or previewing a pasted id); null skips it. */
  lookupById?: ((bggId: number, rpg?: boolean) => Promise<LookupResult>) | null;
  /** The items of a role-playing line (a pasted `/rpg/` link) to pick from; null skips it. */
  lookupFamily?: ((familyId: number) => Promise<LookupResult>) | null;
  /** BGG's spelling of a typed name, or null for none or any failure (bggSpelling, which never throws); null skips it. */
  spelling?: ((name: string) => Promise<string | null>) | null;
  /** BGG's summary and honors by id for previewed adds, null on any failure; null skips it. */
  item?: ((bggId: number) => Promise<BggItem | null>) | null;
  /** Fetches a moved game's box art; null without a store, refusing such a move. */
  art?: ArtDeps | null;
  /** BGG's edition covers within `signal`, for the picker and checking picks; null refuses picks. */
  covers?: ((bggId: number, signal: AbortSignal) => Promise<CoversResult>) | null;
  /** Deletes a removed game's files; null without a store or outside production. */
  files?: FileStoreDeps | null;
  /** null when email isn't configured: suggestions are then refused, never lost silently. */
  mailer: Mailer | null;
  /** Absolute origin the emailed links point at; only consulted when sending. */
  baseUrl: () => string;
  now?: () => number;
  randomId?: () => string;
}
