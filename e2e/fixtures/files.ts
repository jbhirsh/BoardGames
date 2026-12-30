// Stand-ins for the rulebooks and box art that production keeps in Blob (#384). The preview serves
// them at the store's paths. vite.config.ts's `e2eFiles` and e2e/games.ts both load this.
//
// Two copy a real page that specs read:
// - catan.pdf: page 5 (the robber's rules);
// - azul.pdf: page 6, its only JPEG 2000 image.
// The rest is text. page-break.pdf cuts a sentence from page 5 to 6.
// A book without its own file gets generic.pdf.
//
// Imports nothing of the app's.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { must } from '../../shared/must.ts';

const RULES = fileURLToPath(new URL('./rules/', import.meta.url));
const ART = fileURLToPath(new URL('./art/', import.meta.url));

/** How many stand-in pictures `art/` holds (`0.webp` to `7.webp`), each its own colour and shape. */
const ART_KINDS = 8;

/** Rulebooks served at their real sizes (bytes), over 3 MB, as specs name them. */
const LARGE: Record<string, number> = { catan: 3_661_594, 'ticket-to-ride': 3_560_487 };

/** A file as served: its bytes, and the hash and path the answer gives it. */
export interface Served {
  bytes: Uint8Array;
  type: string;
  hash: string;
}

/** The first 12 hex digits of the SHA-256, as the indexing run hashes a file (api/_lib/blobFiles.ts's contentHash). */
const hashOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex').slice(0, 12);

const made = new Map<string, Promise<Served>>();

/** A rulebook's stand-in: its own file, or the generic one, padded when the real book is large. */
export function rulebookFile(key: string): Promise<Served> {
  let file = made.get(key);
  if (!file) {
    file = (async () => {
      const own = `${RULES}${key}.pdf`;
      let bytes: Uint8Array = readFileSync(existsSync(own) ? own : `${RULES}generic.pdf`);
      const size = LARGE[key];
      if (size !== undefined) {
        // An unused object a PDF reader ignores, padding the file to size.
        const doc = await PDFDocument.load(bytes);
        const base = (await doc.save({ useObjectStreams: false })).length;
        doc.context.register(doc.context.stream(new Uint8Array(size - base)));
        bytes = await doc.save({ useObjectStreams: false });
      }
      return { bytes, type: 'application/pdf', hash: hashOf(bytes) };
    })();
    made.set(key, file);
  }
  return file;
}

/**
 * One of a few pictures, chosen by game id, so shelf screenshots show differing covers and art
 * changes show.
 */
export function artFile(id: string): Served {
  let kind = 0;
  for (const c of id) kind = (kind * 31 + c.charCodeAt(0)) % ART_KINDS;
  const bytes = readFileSync(`${ART}${kind}.webp`);
  return { bytes, type: 'image/webp', hash: hashOf(bytes) };
}

/** Where a game's box art is served: its id and the hash of its picture, as the store names it. */
export const artPath = (id: string): string => `/art/${id}-${artFile(id).hash}.webp`;

/** Where a rulebook is served. */
export const rulebookPath = (key: string): string => `/rules/${key}.pdf`;

/** What the server answers at `pathname`, or null for a path that is none of the files'. */
export async function servedAt(pathname: string): Promise<Served | null> {
  const book = /^\/rules\/([\w.-]+)\.pdf$/.exec(pathname);
  if (book) return rulebookFile(must(book[1]));
  const art = /^\/art\/([a-z0-9-]+)-[0-9a-f]{12}\.webp$/.exec(pathname);
  return art ? artFile(must(art[1])) : null;
}
