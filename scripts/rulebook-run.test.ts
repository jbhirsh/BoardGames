// @vitest-environment node
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seed from '../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { rulebooks, rulebookText } from '../api/_db/schema.ts';
import { rank, type Sources } from '../api/_lib/rulebookFind.ts';
import { main, whyNone } from '../eval/find-rulebook/run.ts';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb.ts';
import { recordEnvironment } from './db.ts';
import { fetchPdf } from '../api/_lib/rulebookPreview.ts';
import { realSearch } from '../api/_lib/rulebookSearch.ts';

// The rulebook search's real I/O (#391, #503): the Claude conversation over a
// fake client, the PDF fetch over a stubbed fetch, and the eval's loop over fakes.

const PDF = new TextEncoder().encode('%PDF-1.7 a rulebook');
const folder = () => mkdtempSync(join(tmpdir(), 'rbrun-'));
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
    expect(await realSearch(client, sources)(wanted)).toEqual(report);
    expect(callOf(create, 0).tools.map((t) => t.name)).toEqual(['web_search', 'web_fetch', 'report_candidates']);
    expect(callOf(create, 0).tools[0]!.blocked_domains).toEqual(['blocked.test']);
  });

  it('gives every turn the one signal that ends the whole search', async () => {
    const paused = reply([{ type: 'server_tool_use' }], 'pause_turn');
    const { create, client } = clientOf(paused, reply([report_tool], 'tool_use'));
    await realSearch(client, sources)(wanted);
    const [first, second] = create.mock.calls.map((c) => (c[1] as { signal: AbortSignal }).signal);
    expect(first).toBeInstanceOf(AbortSignal);
    expect(second).toBe(first);
  });

  it('carries a paused turn on, and answers null when it never reports or stops', async () => {
    const paused = reply([{ type: 'server_tool_use' }], 'pause_turn');
    const { create, client } = clientOf(paused, reply([report_tool], 'tool_use'));
    expect(await realSearch(client, sources)(wanted)).toEqual(report);
    expect(callOf(create, 1).messages).toHaveLength(2);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await realSearch(clientOf(reply([{ type: 'text' }], 'end_turn')).client, sources)(wanted)).toBeNull();
    expect(warn).toHaveBeenCalledWith('No report: the model stopped on end_turn after 1 turn(s).');
    const endless = vi.fn().mockResolvedValue(paused);
    expect(await realSearch({ messages: { create: endless } } as never, sources)(wanted)).toBeNull();
    expect(endless).toHaveBeenCalledTimes(8);
  });
});

describe('fetchPdf', () => {
  const answer = (init: ResponseInit = {}, body: Uint8Array | null = PDF) =>
    vi.fn(async () => new Response(body, { status: 200, ...init })) as unknown as typeof fetch;
  const URL_ = 'https://93.184.216.34/rules.pdf';

  it('fetches a PDF over https, within the cap', async () => {
    expect(await fetchPdf(URL_, ['blocked.test'], answer())).toEqual(PDF);
  });

  it('refuses a failed answer, a blocked site, a private address and a PDF over the cap', async () => {
    await expect(fetchPdf(URL_, [], answer({ status: 404 }))).rejects.toThrow('404');
    await expect(fetchPdf('https://blocked.test/x.pdf', ['blocked.test'], answer())).rejects.toThrow('blocked');
    await expect(fetchPdf('https://10.0.0.1/x.pdf', [], answer())).rejects.toThrow('private');
    const big = answer({ headers: { 'content-length': String(99 * 1024 * 1024) } });
    await expect(fetchPdf(URL_, [], big)).rejects.toThrow('cap');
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
