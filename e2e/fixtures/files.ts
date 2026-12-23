// The files the e2e suite's games answer names (#384): a rulebook's PDF and a
// game's box art are in Vercel Blob in production, and the repository holds
// none of the real ones, so the suite serves a few small stand-ins, from this
// folder, at the paths the store uses (`/rules/<key>.pdf`,
// `/art/<id>-<hash>.webp`), on the preview server's own origin (fixtures.ts
// aborts every request that leaves it). vite.config.ts's `e2eFiles` plugin
// serves them, with byte ranges as the store does; e2e/games.ts names them in
// the answer, with the size and hash of what is served. Both load this module,
// so the answer and the server cannot disagree.
//
// The stand-ins, made by copying a page out of the real rulebook where a
// spec reads its content, and writing text pages around it where it doesn't
// (the pages keep the real book's number of pages and page sizes, so a page
// number in a spec means what it did):
//   - catan.pdf: page 5 is the real one (its JPEG 2000 image, and the
//     robber's rules the citation specs mark); 16 pages of 594 by 774.
//   - azul.pdf: page 6 is the real one, the book's only JPEG 2000 image.
//   - cranium.pdf: its eight pages' sizes, tall, short and wide.
//   - the Catan and Ticket to Ride books' further rulebooks and the Europe
//     book: text pages at their sizes.
//   - page-break.pdf: six text pages, a sentence cut by the break from page 5 to 6.
//   - generic.pdf: three Letter pages laid out like a real rulebook (header band, two columns, a
//     callout and a figure), for every other rulebook.
// Box art is one of eight little pictures in art/ (0.webp to 7.webp), each its own
// colour and shape and chosen by the game's id, so a screenshot of the shelf shows
// covers that differ.
// Every text page says the words the specs search for ("factory display",
// "barbarian", "largest army", "destination tickets", "seer"). Catan and
// Ticket to Ride are padded when served to the size of the real books (over
// the 3 MB below which opening a rulebook saves it, src/utils/offline.ts),
// so the specs that name a rulebook's size and rely on it being large keep
// their meaning.
//
// Imports nothing of the app's own (e2e may read only src/data).

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const RULES = fileURLToPath(new URL('./rules/', import.meta.url));
const ART = fileURLToPath(new URL('./art/', import.meta.url));

/** How many stand-in pictures `art/` holds (`0.webp` to `7.webp`), each its own colour and shape. */
const ART_KINDS = 8;

/** The rulebooks served over 3 MB, each at the size of the real book (bytes), as the specs name it ("3.6 MB"). */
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
        // An unused object after the pages: a PDF reader ignores it, and
        // the file is as big as the real one (within the object's own few
        // dozen bytes of framing).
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
 * A game's box art stand-in: one of a few little pictures, chosen by the game's
 * id, so a screenshot of the shelf shows covers that differ (one flat picture
 * for every game made every card a brown box, and a change to the art itself
 * couldn't show in a screenshot).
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
  if (book) return rulebookFile(book[1]);
  const art = /^\/art\/([a-z0-9-]+)-[0-9a-f]{12}\.webp$/.exec(pathname);
  return art ? artFile(art[1]) : null;
}
