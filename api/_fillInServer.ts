// The fill-in run's real parts (#391, #503): what api/_resolvers/fillIn.ts's
// FillInWork asks for, built from the real services and each outside call a
// phase (api/_api.ts hands in `phase`, as the services stay free of Sentry).
// A run is Find (the search, then the pick's PDF into Blob), Approve (that PDF
// into the site's store and the database, indexed) and Suggest more.
//
// Present only in production with its store and Find's own key
// (ANTHROPIC_FIND_API_KEY, the boardgames workspace, apart from the chat's
// key): a preview shares the store but not the database a run writes, and
// nothing here runs there. The indexing's code (the PDF's text, the quality
// check) is loaded on the first Approve, as the Blob client and the SDK are:
// a start that doesn't need them doesn't compile them.

import { randomBytes } from 'node:crypto';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type Anthropic from '@anthropic-ai/sdk';
import type { BlobStore } from '../scripts/blob-store.ts';
import sources from '../scripts/rulebook-sources.json' with { type: 'json' };
import { fetchPdf } from './_lib/rulebookPreview.ts';
import { findWork, job, type PdfStore, type WorkResult } from './_lib/fillInWork.ts';
import { publishRulebook } from './_lib/rulebookPublish.ts';
import type { Sources } from './_lib/rulebookFind.ts';
import { realSearch } from './_lib/rulebookSearch.ts';
import { requestIdeas } from './_lib/toolIdeas.ts';
import { gameIssues, suggestTools } from './_lib/toolIdeasJob.ts';
import type { FillInWork } from './_resolvers/fillIn.js';

/** What the parts reach: set once by api/_api.ts, each service loaded on first use. */
export interface FillInServices {
  db: () => Promise<LibSQLDatabase>;
  /** A Claude client on Find's own key. */
  claude: () => Promise<Anthropic>;
  /** The Blob client's functions. */
  blob: () => Promise<typeof import('@vercel/blob')>;
  token: string;
  phase: <T>(name: string, work: () => Promise<T>) => Promise<T>;
}

/** How long the store has to answer one call, at most; only ends a hang. */
const BLOB_MS = 20_000;

/** The site's Blob store as the files' scripts and the preview use it, each call a phase. */
export function blobStore(services: FillInServices): BlobStore {
  const { blob, token, phase } = services;
  const signal = () => AbortSignal.timeout(BLOB_MS);
  return {
    async list(prefix) {
      const client = await blob();
      return phase('blob.list', async () => {
        const files: Awaited<ReturnType<BlobStore['list']>> = [];
        let cursor: string | undefined;
        do {
          const page = await client.list({ prefix, token, cursor, limit: 1000, abortSignal: signal() });
          for (const b of page.blobs)
            files.push({ path: b.pathname, url: b.url, size: b.size, uploadedAt: b.uploadedAt.getTime() });
          cursor = page.hasMore ? page.cursor : undefined;
        } while (cursor);
        return files;
      });
    },
    read: (file) =>
      phase('blob.read', async () => {
        const response = await fetch(file.url, { cache: 'no-store', signal: signal() });
        if (!response.ok) throw new Error(`${file.path}: ${response.status} reading the store`);
        return new Uint8Array(await response.arrayBuffer());
      }),
    async write(path, bytes, { contentType, maxAge, replace }) {
      const client = await blob();
      await phase('blob.put', () =>
        client.put(path, Buffer.from(bytes), {
          access: 'public',
          token,
          addRandomSuffix: false,
          allowOverwrite: replace,
          contentType,
          cacheControlMaxAge: maxAge,
          abortSignal: signal(),
        }),
      );
    },
    async remove(path) {
      const client = await blob();
      await phase('blob.del', async () => {
        const found = await client.list({ prefix: path, token, limit: 10, abortSignal: signal() });
        const urls = found.blobs.filter((b) => b.pathname === path).map((b) => b.url);
        if (urls.length > 0) await client.del(urls, { token, abortSignal: signal() });
      });
    },
  };
}

/** The previewed PDFs' place in the store: written once under a path no one guesses, read back by Approve, deleted on a decision. */
export function pdfStore(store: BlobStore): PdfStore {
  return {
    write: (path, bytes) => store.write(path, bytes, { contentType: 'application/pdf', maxAge: 0, replace: true }),
    async read(path) {
      const file = (await store.list(path)).find((f) => f.path === path);
      if (!file) throw new Error(`${path} is not in the store`);
      return store.read(file);
    },
    remove: (path) => store.remove(path),
  };
}

/** Indexing for a published rulebook, its code loaded on first use. A scan is read in this process (api/_lib/ocrPdf.ts), a few pages at a time. */
async function indexGame(services: FillInServices, store: BlobStore, game: string): Promise<void> {
  const [{ indexFiles, edgeOfBytes }, { rulesTextOf }, { loadDictionary }, db] = await Promise.all([
    import('../scripts/index-files.ts'),
    import('../scripts/extract-rules-text.mjs'),
    import('../scripts/rules-text-quality.ts'),
    services.db(),
  ]);
  // Loaded only when the PDF is a scan: the engine and the page renderer are heavy.
  const ocr = async (files: string[], dirs: { rulesDir: string; outputDir: string }) => {
    const { ocrFiles, realOcr, workersFor } = await import('./_lib/ocrPdf.ts');
    await ocrFiles(files, dirs, await realOcr(tmpdir()), workersFor(availableParallelism()));
  };
  await indexFiles(
    {
      db,
      store,
      expected: 'production',
      // vercel.json's includeFiles puts the word lists beside the working directory.
      dictionary: loadDictionary(join(process.cwd(), 'public', 'words')),
      extract: (bytes, key) => rulesTextOf(bytes, key, ocr),
      edge: edgeOfBytes,
      log: () => {},
    },
    { game },
  );
}

/** The parts, or null where this deployment can't run them (see the header). */
export function fillInWork(
  services: FillInServices,
  environment: string | undefined,
  findKey: string | undefined,
): FillInWork | null {
  if (!services.token || !findKey || environment !== 'production') return null;
  const { phase } = services;
  const store = blobStore(services);
  const pdfs = pdfStore(store);
  const blocked = (sources as Sources).blocked;
  return {
    async find(game) {
      const client = await services.claude();
      return findWork(
        {
          db: await services.db(),
          search: (wanted) => phase('claude.find', () => realSearch(client)(wanted)),
          fetchPdf: (url) => phase('pdf.fetch', () => fetchPdf(url, blocked)),
          pdfs,
          nonce: () => randomBytes(16).toString('hex'),
        },
        game.id,
      );
    },
    async publish(game, review, pdfPath): Promise<WorkResult> {
      const db = await services.db();
      let previewed: { game: string; size: number; hash: string } | null = null;
      try {
        const parsed = review === null ? null : (JSON.parse(review) as Record<string, unknown>);
        if (
          parsed &&
          typeof parsed.game === 'string' &&
          typeof parsed.size === 'number' &&
          typeof parsed.hash === 'string'
        )
          previewed = { game: parsed.game, size: parsed.size, hash: parsed.hash };
      } catch {
        // No review to publish.
      }
      let bytes: Uint8Array | null = null;
      if (pdfPath !== null) bytes = await pdfs.read(pdfPath).catch(() => null);
      const outcome = await publishRulebook(
        {
          db,
          write: store.write,
          remove: store.remove,
          index: (id) => phase('index.files', () => indexGame(services, store, id)),
        },
        game.id,
        previewed,
        bytes,
      );
      return { jobs: [job('publish', outcome.ok ? 'succeeded' : 'failed', outcome.line)] };
    },
    async tools(game) {
      const client = await services.claude();
      const outcome = await suggestTools(
        {
          db: await services.db(),
          ask: (source, timeoutMs) => phase('claude.tools', () => requestIdeas(client, source, { timeoutMs })),
          issues: (name) => phase('github.issues', () => gameIssues(name)),
        },
        game.id,
      );
      return { jobs: [job('tools', outcome.ok ? 'succeeded' : 'failed', outcome.line)] };
    },
    dropPdf: (path) => pdfs.remove(path),
  };
}
