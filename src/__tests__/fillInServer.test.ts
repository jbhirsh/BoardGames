// @vitest-environment node
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FindWorkDeps } from '../../api/_lib/fillInWork';
import type { ToolsDeps } from '../../api/_lib/toolIdeasJob';
import { blobStore, fillInWork, pdfStore, type FillInServices } from '../../api/_fillInServer';

// api/_fillInServer.ts: the store over Vercel Blob, the PDFs' place in it, and
// the three parts wired to the services (each service is a spy here).
const mocks = vi.hoisted(() => ({
  findWork: vi.fn(),
  realSearch: vi.fn(),
  fetchPdf: vi.fn(),
  publishRulebook: vi.fn(),
  suggestTools: vi.fn(),
  gameIssues: vi.fn(),
  requestIdeas: vi.fn(),
  indexFiles: vi.fn(),
  edgeOfBytes: vi.fn(),
  rulesTextOf: vi.fn(),
  loadDictionary: vi.fn(),
  ocrFiles: vi.fn<(files: string[], dirs: object, engine: unknown, workers: number) => Promise<void>>(),
  realOcr: vi.fn(),
}));
vi.mock('../../api/_lib/fillInWork.ts', async (original) => ({
  ...(await original<typeof import('../../api/_lib/fillInWork')>()),
  findWork: mocks.findWork,
}));
vi.mock('../../api/_lib/rulebookSearch.ts', () => ({ realSearch: mocks.realSearch }));
vi.mock('../../api/_lib/rulebookPreview.ts', () => ({ fetchPdf: mocks.fetchPdf }));
vi.mock('../../api/_lib/rulebookPublish.ts', () => ({ publishRulebook: mocks.publishRulebook }));
vi.mock('../../api/_lib/toolIdeasJob.ts', () => ({ suggestTools: mocks.suggestTools, gameIssues: mocks.gameIssues }));
vi.mock('../../api/_lib/toolIdeas.ts', () => ({ requestIdeas: mocks.requestIdeas }));
vi.mock('../../scripts/index-files.ts', () => ({ indexFiles: mocks.indexFiles, edgeOfBytes: mocks.edgeOfBytes }));
vi.mock('../../scripts/extract-rules-text.mjs', () => ({ rulesTextOf: mocks.rulesTextOf }));
vi.mock('../../api/_lib/ocrPdf.ts', async (original) => ({
  ...(await original<typeof import('../../api/_lib/ocrPdf')>()),
  ocrFiles: mocks.ocrFiles,
  realOcr: mocks.realOcr,
}));
vi.mock('../../scripts/rules-text-quality.ts', () => ({ loadDictionary: mocks.loadDictionary }));

const client = {
  list: vi.fn(),
  put: vi.fn(async () => ({})),
  del: vi.fn(async () => {}),
};
const phases: string[] = [];
const db = { marker: 'db' };
const claude = { marker: 'claude' };
const services = (): FillInServices =>
  ({
    db: async () => db,
    claude: async () => claude,
    blob: async () => client,
    token: 'vercel_blob_rw_x',
    phase: async (name: string, work: () => Promise<unknown>) => {
      phases.push(name);
      return work();
    },
  }) as unknown as FillInServices;

beforeEach(() => {
  phases.length = 0;
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

const page = (paths: string[], hasMore = false, cursor?: string) => ({
  blobs: paths.map((p) => ({ pathname: p, url: `https://s.test/${p}`, size: 3, uploadedAt: new Date(5000) })),
  hasMore,
  cursor,
});

describe('blobStore', () => {
  it('lists every page of a prefix as phased files', async () => {
    client.list.mockResolvedValueOnce(page(['a/1'], true, 'c1')).mockResolvedValueOnce(page(['a/2']));
    const files = await blobStore(services()).list('a/');
    expect(files).toEqual([
      { path: 'a/1', url: 'https://s.test/a/1', size: 3, uploadedAt: 5000 },
      { path: 'a/2', url: 'https://s.test/a/2', size: 3, uploadedAt: 5000 },
    ]);
    expect(client.list.mock.calls[0][0]).toMatchObject({ prefix: 'a/', token: 'vercel_blob_rw_x', cursor: undefined });
    expect(client.list.mock.calls[1][0]).toMatchObject({ cursor: 'c1' });
    expect(phases).toEqual(['blob.list']);
  });

  it('reads a file by its address, and says what the store refused', async () => {
    const fetchSpy = vi.fn(async (url: string) =>
      url.endsWith('ok') ? new Response(new Uint8Array([1, 2])) : new Response('no', { status: 404 }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const store = blobStore(services());
    const file = (name: string) => ({ path: `x/${name}`, url: `https://s.test/${name}`, size: 2, uploadedAt: 1 });
    expect(await store.read(file('ok'))).toEqual(new Uint8Array([1, 2]));
    await expect(store.read(file('gone'))).rejects.toThrow('x/gone: 404 reading the store');
    expect(phases).toEqual(['blob.read', 'blob.read']);
  });

  it('writes under its exact path, replacing only when told to', async () => {
    const store = blobStore(services());
    await store.write('rules/a.pdf', new Uint8Array([9]), {
      contentType: 'application/pdf',
      maxAge: 300,
      replace: false,
    });
    expect(client.put).toHaveBeenCalledWith(
      'rules/a.pdf',
      Buffer.from([9]),
      expect.objectContaining({
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: 'application/pdf',
        cacheControlMaxAge: 300,
        token: 'vercel_blob_rw_x',
      }),
    );
    expect(phases).toEqual(['blob.put']);
  });

  it('removes only the file named, and nothing when it is not there', async () => {
    const store = blobStore(services());
    client.list.mockResolvedValueOnce(page(['fill-in/a.pdf', 'fill-in/a.pdf.bak']));
    await store.remove('fill-in/a.pdf');
    expect(client.del).toHaveBeenCalledWith(
      ['https://s.test/fill-in/a.pdf'],
      expect.objectContaining({ token: 'vercel_blob_rw_x' }),
    );
    client.del.mockClear();
    client.list.mockResolvedValueOnce(page([]));
    await store.remove('fill-in/b.pdf');
    expect(client.del).not.toHaveBeenCalled();
    expect(phases).toEqual(['blob.del', 'blob.del']);
  });
});

describe('pdfStore', () => {
  const file = { path: 'fill-in/a.pdf', url: 'u', size: 1, uploadedAt: 1 };
  it('writes a PDF to replace, reads it back by its path, and removes it', async () => {
    const store = {
      list: vi.fn(async () => [file]),
      read: vi.fn(async () => new Uint8Array([7])),
      write: vi.fn(),
      remove: vi.fn(),
    };
    const pdfs = pdfStore(store as never);
    await pdfs.write('fill-in/a.pdf', new Uint8Array([1]));
    expect(store.write).toHaveBeenCalledWith('fill-in/a.pdf', new Uint8Array([1]), {
      contentType: 'application/pdf',
      maxAge: 0,
      replace: true,
    });
    expect(await pdfs.read('fill-in/a.pdf')).toEqual(new Uint8Array([7]));
    await pdfs.remove('fill-in/a.pdf');
    expect(store.remove).toHaveBeenCalledWith('fill-in/a.pdf');
  });

  it('says a PDF is not in the store when the listing has no such path', async () => {
    const store = { list: vi.fn(async () => [{ ...file, path: 'fill-in/a.pdf.bak' }]) };
    await expect(pdfStore(store as never).read('fill-in/a.pdf')).rejects.toThrow('fill-in/a.pdf is not in the store');
  });
});

describe('fillInWork', () => {
  it('is null without a store token, a Find key or production', () => {
    expect(fillInWork(services(), 'production', 'key')).not.toBeNull();
    expect(fillInWork(services(), 'production', undefined)).toBeNull();
    expect(fillInWork(services(), 'preview', 'key')).toBeNull();
    expect(fillInWork({ ...services(), token: '' }, 'production', 'key')).toBeNull();
  });

  it('runs Find with the search, the PDF fetch and the store, each a phase', async () => {
    mocks.findWork.mockResolvedValue({ jobs: [] });
    mocks.realSearch.mockReturnValue(vi.fn(async () => 'found'));
    mocks.fetchPdf.mockResolvedValue(new Uint8Array());
    const work = fillInWork(services(), 'production', 'key')!;
    expect(await work.find({ id: 'azul' } as never)).toEqual({ jobs: [] });
    const [deps, id] = mocks.findWork.mock.calls[0] as [FindWorkDeps, string];
    expect(id).toBe('azul');
    expect(deps.db).toBe(db);
    expect(await deps.search({ name: 'Azul' } as never)).toBe('found');
    expect(mocks.realSearch).toHaveBeenCalledWith(claude);
    await deps.fetchPdf('https://x.test/a.pdf');
    expect(mocks.fetchPdf.mock.calls[0][0]).toBe('https://x.test/a.pdf');
    expect(deps.nonce()).toMatch(/^[0-9a-f]{32}$/);
    expect(phases).toEqual(['claude.find', 'pdf.fetch']);
  });

  it('suggests tools with Claude and the game’s issues, and reports the outcome as a job', async () => {
    mocks.suggestTools.mockResolvedValue({ ok: true, line: 'Suggested: 2 tools' });
    mocks.requestIdeas.mockResolvedValue('ideas');
    mocks.gameIssues.mockResolvedValue([]);
    const work = fillInWork(services(), 'production', 'key')!;
    const result = await work.tools({ id: 'azul' } as never);
    expect(result.jobs).toEqual([expect.objectContaining({ name: 'tools', state: 'succeeded' })]);
    const [deps] = mocks.suggestTools.mock.calls[0] as [ToolsDeps];
    expect(await deps.ask('src' as never, 1000)).toBe('ideas');
    expect(mocks.requestIdeas).toHaveBeenCalledWith(claude, 'src', { timeoutMs: 1000 });
    expect(await deps.issues('Azul')).toEqual([]);
    expect(phases).toEqual(['claude.tools', 'github.issues']);
    mocks.suggestTools.mockResolvedValue({ ok: false, line: 'No' });
    expect((await work.tools({ id: 'azul' } as never)).jobs[0]).toMatchObject({ state: 'failed' });
  });

  it('publishes the reviewed PDF read back from the store, or none when it is gone', async () => {
    mocks.publishRulebook.mockResolvedValue({ ok: true, line: 'Published' });
    const review = JSON.stringify({ game: 'azul', size: 3, hash: 'h' });
    const work = fillInWork(services(), 'production', 'key')!;
    client.list.mockResolvedValue(page(['fill-in/azul/a.pdf']));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))),
    );
    const result = await work.publish({ id: 'azul' } as never, review, 'fill-in/azul/a.pdf');
    expect(result.jobs[0]).toMatchObject({ name: 'publish', state: 'succeeded' });
    expect(mocks.publishRulebook.mock.calls[0].slice(1)).toEqual([
      'azul',
      { game: 'azul', size: 3, hash: 'h' },
      new Uint8Array([1, 2, 3]),
    ]);

    client.list.mockResolvedValue(page([]));
    mocks.publishRulebook.mockResolvedValue({ ok: false, line: 'Not published' });
    const gone = await work.publish({ id: 'azul' } as never, review, 'fill-in/azul/a.pdf');
    expect(gone.jobs[0]).toMatchObject({ state: 'failed' });
    expect(mocks.publishRulebook.mock.calls[1][3]).toBeNull();
  });

  it('hands a broken or partial review over as none, and reads no PDF without a path', async () => {
    mocks.publishRulebook.mockResolvedValue({ ok: false, line: 'x' });
    const work = fillInWork(services(), 'production', 'key')!;
    for (const review of [null, 'not json', JSON.stringify({ game: 'azul' })]) {
      await work.publish({ id: 'azul' } as never, review, null);
    }
    for (const call of mocks.publishRulebook.mock.calls) expect(call.slice(2)).toEqual([null, null]);
  });

  it('indexes the game through the files’ own code, reading a scan in this process, and drops a PDF by path', async () => {
    mocks.loadDictionary.mockReturnValue('dict');
    mocks.realOcr.mockResolvedValue('engine');
    mocks.rulesTextOf.mockImplementation(
      (_b: Uint8Array, _k: string, ocr: (files: string[], dirs: object) => Promise<void>) =>
        ocr(['azul.pdf'], { rulesDir: 'in', outputDir: 'out' }),
    );
    mocks.publishRulebook.mockImplementation(async (deps: { index: (id: string) => Promise<void> }) => {
      await deps.index('azul');
      return { ok: true, line: 'Published' };
    });
    mocks.indexFiles.mockImplementation(
      async (deps: { extract: (b: Uint8Array, k: string) => Promise<unknown>; log: () => void }) => {
        await deps.extract(new Uint8Array(), 'azul');
        deps.log();
      },
    );
    const work = fillInWork(services(), 'production', 'key')!;
    await work.publish({ id: 'azul' } as never, null, null);
    expect(mocks.indexFiles.mock.calls[0][0]).toMatchObject({
      db,
      expected: 'production',
      dictionary: 'dict',
      edge: mocks.edgeOfBytes,
    });
    expect(mocks.indexFiles.mock.calls[0][1]).toEqual({ game: 'azul' });
    // The engine is built for the temp folder (the function's one writable place), with a worker for each core up to three.
    const [files, dirs, engine, workers] = mocks.ocrFiles.mock.calls[0];
    expect([files, dirs, engine]).toEqual([['azul.pdf'], { rulesDir: 'in', outputDir: 'out' }, 'engine']);
    expect(workers).toBeGreaterThanOrEqual(1);
    expect(workers).toBeLessThanOrEqual(3);
    expect(mocks.realOcr).toHaveBeenCalledWith(tmpdir());
    expect(phases).toContain('index.files');

    client.list.mockResolvedValueOnce(page(['fill-in/azul/a.pdf']));
    await work.dropPdf('fill-in/azul/a.pdf');
    expect(client.del).toHaveBeenCalled();
  });
});
