// The scripts' way into the site's Vercel Blob store (#384): list a folder of
// it, read a file and write one, behind a small interface so the upload and
// indexing scripts are tested against a fake store, with no network. The
// real store is the one BLOB_READ_WRITE_TOKEN belongs to (public, as the
// page links straight to it); the token is read from the environment here and
// handed to nothing else.
//
// Where each file lives and how it is named is api/_lib/blobFiles.ts's.

import { del, list, put } from '@vercel/blob';

/** A file in the store, as a listing gives it. */
export interface BlobFile {
  /** Its path in the store, `rules/azul.pdf`. */
  path: string;
  /** Where to read it from: its public address. */
  url: string;
  size: number;
  /** When it was written, in ms. */
  uploadedAt: number;
}

/** What a script may do with the store. */
export interface BlobStore {
  /** Every file whose path starts with `prefix`. */
  list(prefix: string): Promise<BlobFile[]>;
  /** A file's bytes. */
  read(file: BlobFile): Promise<Uint8Array>;
  /**
   * Writes a file. A path already in the store is refused unless `replace`
   * (a caller that means to change a file says so); `maxAge` is how long
   * browsers and the edge may keep it, in seconds.
   */
  write(
    path: string,
    bytes: Uint8Array,
    options: { contentType: string; maxAge: number; replace: boolean },
  ): Promise<void>;
  /** Deletes the file at `path`; one already gone is no error. */
  remove(path: string): Promise<void>;
}

/** The store `token` (BLOB_READ_WRITE_TOKEN) belongs to. */
export function vercelStore(token: string | undefined, request: typeof fetch = fetch): BlobStore {
  if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not set: the store the files are in is the one it belongs to');
  return {
    async list(prefix) {
      const files: BlobFile[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, token, cursor, limit: 1000 });
        for (const b of page.blobs)
          files.push({ path: b.pathname, url: b.url, size: b.size, uploadedAt: b.uploadedAt.getTime() });
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return files;
    },
    async read(file) {
      const response = await request(file.url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`${file.path}: ${response.status} reading ${file.url}`);
      return new Uint8Array(await response.arrayBuffer());
    },
    async write(path, bytes, { contentType, maxAge, replace }) {
      await put(path, Buffer.from(bytes), {
        access: 'public',
        token,
        addRandomSuffix: false,
        allowOverwrite: replace,
        contentType,
        cacheControlMaxAge: maxAge,
      });
    },
    async remove(path) {
      const found = await list({ prefix: path, token, limit: 10 });
      const urls = found.blobs.filter((b) => b.pathname === path).map((b) => b.url);
      if (urls.length > 0) await del(urls, { token });
    },
  };
}

/**
 * The most bytes one run may read from the store. The free plan's transfer
 * is 10 GB a month, and the Dec 19 pause came from runs that read every
 * file; a run past this stops before reading more, naming the cap.
 */
const MAX_READ_BYTES = 250_000_000;

/** `store`, refusing a read that would take a run past `limit` bytes in all. */
export function limitedReads(store: BlobStore, limit = MAX_READ_BYTES): BlobStore {
  let read = 0;
  return {
    ...store,
    async read(file) {
      if (read + file.size > limit)
        throw new Error(
          `${file.path}: reading it would take this run past ${Math.round(limit / 1e6)} MB of downloads from the store (${Math.round(read / 1e6)} MB so far); the free plan's transfer is 10 GB a month; index fewer games at a time with --game`,
        );
      const bytes = await store.read(file);
      read += bytes.length;
      return bytes;
    },
  };
}

/** `store`, reading each file once however many times it is asked for (the same path, size and time). */
export function cachedReads(store: BlobStore): BlobStore {
  const kept = new Map<string, Promise<Uint8Array>>();
  return {
    ...store,
    read(file) {
      const id = `${file.path}|${file.size}|${file.uploadedAt}`;
      let bytes = kept.get(id);
      if (bytes === undefined) {
        bytes = store.read(file);
        kept.set(id, bytes);
        bytes.catch(() => kept.delete(id));
      }
      return bytes;
    },
  };
}
