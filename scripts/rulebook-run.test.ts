// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seed from '../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { rulebooks, rulebookText } from '../api/_db/schema.ts';
import { contentHash } from '../api/_lib/blobFiles.ts';
import { rank, type Sources } from '../api/_lib/rulebookFind.ts';
import { main, whyNone } from '../eval/find-rulebook/run.ts';
import { fakeStore } from '../src/__tests__/helpers/blobStore.ts';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb.ts';
import { recordEnvironment } from './db.ts';
import { realSearch, run as runFind } from './find-rulebook.ts';
import { drawPages, fetchPdf, run as runPreview } from './preview-rulebook.ts';
import { run as runPublish } from './publish-rulebook.ts';

// The rulebook jobs' entry points and their real I/O (#391): each job's exit
// code and outputs over a test database, the Claude conversation over a fake
// client, the PDF fetch over a stubbed fetch, and the eval's loop over fakes.

const opened = vi.hoisted(() => ({ current: null as null | { db: unknown; client: { close: () => void } } }));
vi.mock('./db.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./db.ts')>()),
  openFor: async () => opened.current,
}));

const PDF = new TextEncoder().encode('%PDF-1.7 a rulebook');
const folder = () => mkdtempSync(join(tmpdir(), 'rbrun-'));
const outputsOf = (file: string) => readFileSync(file, 'utf8');
const sources: Sources = { publishers: { cmon: ['cmon.com'] }, blocked: ['blocked.test'] };
const ok = { ok: true, note: 'fine' };
const report = {
  candidates: [
    {
      url: 'https://cmon.com/rules.pdf',
      publisher: 'CMON',
      publisherSite: true,
      game: ok,
      edition: ok,
      english: ok,
      complete: ok,
      unreadable: false,
      pages: 12,
    },
  ],
};

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await importCollection(
    db.db,
    (seed.collection as CollectionGame[]).filter((g) => ['azul', 'catan'].includes(g.id)),
  );
  await recordEnvironment(db.db, 'production');
  await db.db.delete(rulebookText).where(eq(rulebookText.key, 'azul'));
  await db.db.delete(rulebooks).where(eq(rulebooks.gameId, 'azul'));
  opened.current = { db: db.db, client: { close: () => {} } };
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  db.close();
});

describe('realSearch', () => {
  const reply = (content: unknown[], stop_reason: string) => ({ content, stop_reason });
  const report_tool = { type: 'tool_use', name: 'report_candidates', input: report };
  const clientOf = (...replies: unknown[]) => {
    const create = vi.fn();
    for (const r of replies) create.mockResolvedValueOnce(r);
    return { create, client: { messages: { create } } as never };
  };
  type Call = { tools: { name: string; blocked_domains?: string[] }[]; messages: unknown[] };
  const callOf = (create: { mock: { calls: unknown[][] } }, n: number) => create.mock.calls[n]![0] as Call;
  const wanted = { name: 'Azul', bggId: 230802, players: '2 to 4', description: 'Tiles.' };

  it('answers what the report tool was given', async () => {
    const { create, client } = clientOf(reply([report_tool], 'tool_use'));
    expect(await realSearch(sources, client)(wanted)).toEqual(report);
    expect(callOf(create, 0).tools.map((t) => t.name)).toEqual(['web_search', 'web_fetch', 'report_candidates']);
    expect(callOf(create, 0).tools[0]!.blocked_domains).toEqual(['blocked.test']);
  });

  it('carries a paused turn on, and answers null when it never reports or stops', async () => {
    const paused = reply([{ type: 'server_tool_use' }], 'pause_turn');
    const { create, client } = clientOf(paused, reply([report_tool], 'tool_use'));
    expect(await realSearch(sources, client)(wanted)).toEqual(report);
    expect(callOf(create, 1).messages).toHaveLength(2);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await realSearch(sources, clientOf(reply([{ type: 'text' }], 'end_turn')).client)(wanted)).toBeNull();
    expect(warn).toHaveBeenCalledWith('No report: the model stopped on end_turn after 1 turn(s).');
    const endless = vi.fn().mockResolvedValue(paused);
    expect(await realSearch(sources, { messages: { create: endless } } as never)(wanted)).toBeNull();
    expect(endless).toHaveBeenCalledTimes(8);
  });
});

describe('find-rulebook run', () => {
  it('refuses what is not a game id', async () => {
    const out = join(folder(), 'out');
    expect(await runFind({ GITHUB_OUTPUT: out }, ['../x', folder()])).toBe(1);
    expect(outputsOf(out)).toContain('found=false');
  });

  it('writes the candidates and the outputs, and exits 0 on a search that found something', async () => {
    const [out, dir] = [join(folder(), 'out'), join(folder(), 'cand')];
    const code = await runFind({ GITHUB_OUTPUT: out }, ['azul', dir], (d) => ({
      db: d,
      search: async () => report,
      sources,
    }));
    expect(code).toBe(0);
    expect(outputsOf(out)).toContain('found=true');
    expect(JSON.parse(readFileSync(join(dir, 'candidates.json'), 'utf8'))).toMatchObject({ game: 'azul' });
  });

  it('says the search failed and rethrows when it breaks', async () => {
    const out = join(folder(), 'out');
    await expect(
      runFind({ GITHUB_OUTPUT: out }, ['azul', folder()], (d) => ({
        db: d,
        search: async () => Promise.reject(new Error('down')),
        sources,
      })),
    ).rejects.toThrow('down');
    expect(outputsOf(out)).toContain('failed before it could search');
  });
});

describe('preview-rulebook run', () => {
  const fetchOf = (res: { ok?: boolean; status?: number; url?: string; headers?: Headers; payload?: Uint8Array }) =>
    vi.fn(async () => ({
      ok: true,
      url: 'https://cmon.com/rules.pdf',
      headers: new Headers(),
      arrayBuffer: async () => (res.payload ?? PDF).buffer.slice(0),
      ...res,
    }));

  it('refuses the wrong arguments, and previews what the search picked', async () => {
    expect(await runPreview({}, ['one'])).toBe(1);
    const [from, to, out] = [folder(), join(folder(), 'review'), join(folder(), 'out')];
    writeFileSync(join(from, 'candidates.json'), JSON.stringify({ game: 'azul', candidates: rank(report, sources) }));
    const deps = { fetchPdf: async () => PDF, drawPages: async () => ({ webps: [new Uint8Array([1])], pages: 3 }) };
    expect(await runPreview({ GITHUB_OUTPUT: out }, [from, to], deps)).toBe(0);
    expect(outputsOf(out)).toContain('previewed=true');
    expect(existsSync(join(to, 'review.json'))).toBe(true);
  });

  it('fetches a PDF over https, within the cap', async () => {
    vi.stubGlobal('fetch', fetchOf({}));
    expect(await fetchPdf('https://cmon.com/rules.pdf')).toEqual(PDF);
  });

  it('refuses a failed answer, a redirect off https, and a PDF over the cap', async () => {
    vi.stubGlobal('fetch', fetchOf({ ok: false, status: 404 }));
    await expect(fetchPdf('https://cmon.com/x.pdf')).rejects.toThrow('404');
    vi.stubGlobal('fetch', fetchOf({ url: 'http://cmon.com/x.pdf' }));
    await expect(fetchPdf('https://cmon.com/x.pdf')).rejects.toThrow('https');
    vi.stubGlobal('fetch', fetchOf({ headers: new Headers({ 'content-length': String(99 * 1024 * 1024) }) }));
    await expect(fetchPdf('https://cmon.com/x.pdf')).rejects.toThrow('cap');
    vi.stubGlobal('fetch', fetchOf({ payload: new Uint8Array(41 * 1024 * 1024) }));
    await expect(fetchPdf('https://cmon.com/x.pdf')).rejects.toThrow('cap');
  });

  it('draws the pages of a real PDF', async () => {
    const drawn = await drawPages(new TextEncoder().encode(MINIMAL_PDF));
    expect(drawn.pages).toBe(1);
    expect(drawn.webps).toHaveLength(1);
    expect(String.fromCharCode(...drawn.webps[0]!.subarray(8, 12))).toBe('WEBP');
  });
});

/** One empty page, the smallest PDF a reader opens. */
const MINIMAL_PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]>>endobj
xref
0 4
0000000000 65535 f
0000000009 00000 n
0000000052 00000 n
0000000101 00000 n
trailer<</Size 4/Root 1 0 R>>
startxref
170
%%EOF
`;

describe('publish-rulebook run', () => {
  const reviewIn = (id = 'azul') => {
    const dir = folder();
    writeFileSync(join(dir, 'rulebook.pdf'), PDF);
    writeFileSync(join(dir, 'review.json'), JSON.stringify({ game: id, size: PDF.length, hash: contentHash(PDF) }));
    return dir;
  };

  it('refuses what is not a game, a folder and production', async () => {
    expect(await runPublish({}, ['azul', folder(), 'preview'])).toBe(1);
  });

  it('publishes and indexes, exiting 0, and exits 1 on a refusal', async () => {
    const [store, out] = [fakeStore(), join(folder(), 'out')];
    const env = { GITHUB_OUTPUT: out, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc_def' };
    const index = vi.fn(async () => {});
    expect(await runPublish(env, ['azul', reviewIn(), 'production'], (d) => ({ db: d, store, index }))).toBe(0);
    expect(outputsOf(out)).toContain('published=true');
    expect(store.files.has('site/rules/azul.pdf')).toBe(true);
    expect(await runPublish(env, ['azul', reviewIn(), 'production'], (d) => ({ db: d, store, index }))).toBe(1);
  });

  it('says it failed and rethrows when it breaks', async () => {
    const out = join(folder(), 'out');
    await expect(
      runPublish(
        { GITHUB_OUTPUT: out, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc_def' },
        ['azul', reviewIn(), 'production'],
        () => {
          throw new Error('no db');
        },
      ),
    ).rejects.toThrow('no db');
    expect(outputsOf(out)).toContain('failed before it could finish');
  });
});

describe('the blind eval', () => {
  it('searches each indexed game and writes the tally', async () => {
    // A database that records no environment, as DEV_DB_PATH names one.
    const dev = await testDb();
    try {
      await importCollection(
        dev.db,
        (seed.collection as CollectionGame[]).filter((g) => g.id === 'catan'),
      );
      const text = 'one two three four five six seven eight nine ten';
      await dev.db.insert(rulebookText).values({ key: 'catan', text });
      const out = join(folder(), 'results.json');
      const deps = {
        search: async () => report,
        fetchPdf: async () => PDF,
        textOf: async () => text,
        sameGame: async () => true,
      };
      await main({ DEV_DB_PATH: dev.path }, ['--limit', '1'], deps, out);
      const results = JSON.parse(readFileSync(out, 'utf8')) as { results: { id: string; outcome: string }[] };
      expect(results.results).toMatchObject([{ id: 'catan', outcome: 'same' }]);
    } finally {
      dev.close();
    }
  });

  it('says why a search put nothing up', () => {
    expect(whyNone(null, [])).toBe('the search never reported');
    expect(whyNone({ candidates: [] }, [])).toBe('it reported no usable candidate');
    const failing = rank(
      {
        candidates: [
          { ...report.candidates[0]!, edition: { ok: false, note: 'older' }, english: { ok: false, note: 'French' } },
        ],
      },
      sources,
    );
    expect(whyNone(report, failing)).toBe('cmon.com failed edition: older; english: French');
  });

  it('asks for a database when none is set', async () => {
    await expect(main({}, [])).rejects.toThrow('TURSO_DATABASE_URL');
  });
});
