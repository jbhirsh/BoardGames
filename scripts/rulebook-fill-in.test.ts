// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seed from '../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { rulebooks, rulebookText } from '../api/_db/schema.ts';
import { contentHash } from '../api/_lib/blobFiles.ts';
import { httpsHost, plain, pick, rank, REPORT_SCHEMA, reviewFile, type Sources } from '../api/_lib/rulebookFind.ts';
import { fakeStore } from '../src/__tests__/helpers/blobStore.ts';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb.ts';
import { recordEnvironment } from './db.ts';
import { findRulebook, type FindDeps } from './find-rulebook.ts';
import { isPdf, previewRulebook } from './preview-rulebook.ts';
import { publishRulebook } from './publish-rulebook.ts';

// The rulebook half of the fill-in run (#391): ranking what Claude reports,
// the search over a fake model, the preview over a fake fetch and renderer,
// and the publish over a fake store, on a migrated test database.

const sources: Sources = { publishers: { cmon: ['cmon.com'] }, blocked: ['blocked.test'] };
const ok = { ok: true, note: 'fine' };
const candidate = (over: Record<string, unknown> = {}) => ({
  url: 'https://cmon.com/rules.pdf',
  publisher: 'CMON',
  publisherSite: true,
  game: ok,
  edition: ok,
  english: ok,
  complete: ok,
  unreadable: false,
  pages: 12,
  ...over,
});

describe('rank', () => {
  it('puts the publisher list first, then a named publisher, then elsewhere', () => {
    const ranked = rank(
      {
        candidates: [
          candidate({ url: 'https://fan.example/a.pdf', publisher: 'Nobody', publisherSite: false }),
          candidate({ url: 'https://acme.test/a.pdf', publisher: 'Acme', publisherSite: true }),
          candidate({ url: 'https://files.cmon.com/a.pdf' }),
        ],
      },
      sources,
    );
    expect(ranked.map((c) => c.source)).toEqual(['publisher-list', 'named-publisher', 'elsewhere']);
  });

  it('lets a lower source lead only when every higher one failed a judgement', () => {
    const ranked = rank(
      {
        candidates: [
          candidate({ complete: { ok: false, note: 'a summary' } }),
          candidate({ url: 'https://x.test/a.pdf', publisher: 'X', publisherSite: false }),
        ],
      },
      sources,
    );
    expect(ranked[0]?.source).toBe('elsewhere');
    expect(pick(rank({ candidates: [candidate({ game: { ok: false, note: 'other game' } })] }, sources))).toBeNull();
  });

  it('puts a copy Claude could not open up when it is the game, below any it read and passed', () => {
    const unread = (over: object = {}) =>
      candidate({ unreadable: true, edition: { ok: false, note: 'Not checked.' }, ...over });
    const ranked = rank(
      { candidates: [unread(), candidate({ url: 'https://x.test/a.pdf', publisher: 'X', publisherSite: false })] },
      sources,
    );
    expect(ranked.map((c) => c.unreadable)).toEqual([false, true]);
    expect(pick(rank({ candidates: [unread()] }, sources))?.unreadable).toBe(true);
    expect(pick(rank({ candidates: [unread({ game: { ok: false, note: 'Not confirmed.' } })] }, sources))).toBeNull();
  });

  it('drops http, credentials, ports, blocked hosts, repeats, and keeps three', () => {
    const urls = [
      'http://a.test/x.pdf',
      'https://u:p@a.test/x.pdf',
      'https://a.test:8443/x.pdf',
      'https://www.blocked.test/x.pdf',
    ];
    expect(rank({ candidates: urls.map((url) => candidate({ url })) }, sources)).toEqual([]);
    const many = Array.from({ length: 6 }, (_, i) => candidate({ url: `https://s${i}.test/a.pdf` }));
    expect(rank({ candidates: [...many, many[0]] }, sources)).toHaveLength(3);
  });

  it('keeps no link, markup or @name of a page in what it shows', () => {
    const [c] = rank(
      {
        candidates: [
          candidate({
            publisher: 'CMON <b>x</b> https://evil.test @bob',
            edition: { ok: true, note: '[click](http://e.test) `rm`' },
          }),
        ],
      },
      sources,
    );
    expect(c?.publisher).toBe('CMON x');
    expect(c?.edition.note).toBe('click rm');
  });

  it('never throws, and keeps only https links without links in text, for any input', () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        for (const c of rank(input, sources)) expect(httpsHost(c.url)).not.toBeNull();
      }),
    );
    fc.assert(
      fc.property(fc.string(), (text) => {
        const t = plain(text);
        expect(t.length).toBeLessThanOrEqual(240);
        expect(t).not.toMatch(/https?:\/\/|<\/?[a-z]|(?:^|[^\w@])@\w/i);
      }),
    );
  });
});

describe('plain', () => {
  it('trims both ends of what is left, and cuts at 240 without leaving a trailing space', () => {
    expect(plain('  hi  there \n')).toBe('hi there');
    expect(plain('a'.repeat(300))).toBe('a'.repeat(240));
    expect(plain(`${'a'.repeat(239)} b c`)).toBe('a'.repeat(239));
  });

  it('removes entities, bare www. addresses and email addresses whole', () => {
    expect(plain('a &amp; b')).toBe('a b');
    expect(plain('a &#39; b')).toBe('a b');
    expect(plain('a &x; b')).toBe('a b');
    expect(plain('see www.evil.test/x now')).toBe('see now');
    expect(plain('see WWW.evil.test now')).toBe('see now');
    expect(plain('mail bob@evil.test now')).toBe('mail now');
  });
});

describe('httpsHost', () => {
  it('refuses a link with only a username, only a password, or only a port', () => {
    expect(httpsHost('https://u@a.test/x.pdf')).toBeNull();
    expect(httpsHost('https://:p@a.test/x.pdf')).toBeNull();
    expect(httpsHost('https://a.test:8443/x.pdf')).toBeNull();
    expect(httpsHost('not a link')).toBeNull();
    expect(httpsHost('https://A.Test/x.pdf')).toBe('a.test');
  });
});

describe('rank, more', () => {
  it('drops a repeated link, and a copy on any one of several blocked hosts', () => {
    const twice = rank({ candidates: [candidate(), candidate()] }, sources);
    expect(twice).toHaveLength(1);
    const two: Sources = { publishers: {}, blocked: ['other.test', 'blocked.test'] };
    expect(rank({ candidates: [candidate({ url: 'https://blocked.test/a.pdf' })] }, two)).toEqual([]);
    expect(rank({ candidates: [candidate({ url: 'https://fine.test/a.pdf' })] }, two)).toHaveLength(1);
  });

  it('finds the publisher on the list however Claude spaced and cased its name', () => {
    const [c] = rank({ candidates: [candidate({ publisher: '  CMON  ', publisherSite: false })] }, sources);
    expect(c?.source).toBe('publisher-list');
  });

  it('does not take a host that merely ends in a listed domain as its own', () => {
    const [c] = rank({ candidates: [candidate({ url: 'https://notcmon.com/a.pdf', publisherSite: false })] }, sources);
    expect(c?.source).toBe('elsewhere');
  });
});

describe('reviewFile', () => {
  const review = (over: Record<string, unknown> = {}, pickOver: Record<string, unknown> = {}) => ({
    game: 'azul',
    pick: {
      url: 'https://cmon.com/rules.pdf',
      host: 'cmon.com',
      publisher: 'CMON',
      source: 'publisher-list',
      game: ok,
      edition: ok,
      english: ok,
      complete: ok,
      pages: 12,
      ...pickOver,
    },
    sourceWords: 'The publisher’s own site',
    size: 1000,
    hash: 'abc',
    pages: 12,
    ...over,
  });

  it('reads back a good file, unreadable false when the file has none, notes and words plain', () => {
    const read = reviewFile.parse(
      review(
        { sourceWords: 'Seen at <b>x</b> https://evil.test' },
        { publisher: 'CMON @bob', game: { ok: true, note: '[a](http://e.test) `x`' } },
      ),
    );
    expect(read).toEqual({
      game: 'azul',
      pick: {
        url: 'https://cmon.com/rules.pdf',
        host: 'cmon.com',
        publisher: 'CMON',
        source: 'publisher-list',
        game: { ok: true, note: 'a x' },
        edition: ok,
        english: ok,
        complete: ok,
        unreadable: false,
        pages: 12,
      },
      sourceWords: 'Seen at x',
      size: 1000,
      hash: 'abc',
      pages: 12,
    });
    expect(reviewFile.parse(review({}, { unreadable: true })).pick.unreadable).toBe(true);
  });

  it('refuses a link that is not https, naming the link, and a host that is not the link’s', () => {
    const http = reviewFile.safeParse(review({}, { url: 'http://cmon.com/rules.pdf' }));
    expect(http.success).toBe(false);
    const issues = http.error?.issues ?? [];
    expect(issues.some((i) => i.path.join('.') === 'pick.url' && i.message === 'not an https link')).toBe(true);
    const lying = reviewFile.safeParse(review({}, { host: 'evil.test' }));
    expect(lying.success).toBe(false);
    expect(lying.error?.issues.map((i) => i.message)).toEqual(["the host is not the link's"]);
    expect(reviewFile.safeParse(review({ hash: undefined })).success).toBe(false);
    expect(reviewFile.safeParse(review({}, { source: 'somewhere' })).success).toBe(false);
  });
});

describe('REPORT_SCHEMA', () => {
  it('carries no keyword a strict tool refuses, and the cap stays at our boundary', () => {
    expect(JSON.stringify(REPORT_SCHEMA)).not.toMatch(/maxItems|minItems|minimum|maximum|pattern/);
    const many = Array.from({ length: 11 }, (_, i) => candidate({ url: `https://s${i}.test/a.pdf` }));
    expect(rank({ candidates: many }, sources)).toEqual([]);
  });
});

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await importCollection(
    db.db,
    (seed.collection as CollectionGame[]).filter((g) => ['azul', 'catan'].includes(g.id)),
  );
  await recordEnvironment(db.db, 'production');
  // Azul has no rulebook, as a moved game has none; Catan keeps its own.
  await db.db.delete(rulebookText).where(eq(rulebookText.key, 'azul'));
  await db.db.delete(rulebooks).where(eq(rulebooks.gameId, 'azul'));
});
afterEach(() => db.close());

describe('findRulebook', () => {
  it('reports the pick, ranked, with the source in words', async () => {
    const search = vi.fn<FindDeps['search']>(async () => ({ candidates: [candidate()] }));
    const found = await findRulebook({ db: db.db, search, sources }, 'azul');
    expect(found.found).toBe(true);
    expect(found.line).toBe("Found: cmon.com, the publisher's own site");
    expect(search.mock.calls[0]![0].name).toBe('Azul');
  });

  it('says so when nothing was reported, or nothing passed, and still succeeds', async () => {
    expect((await findRulebook({ db: db.db, search: async () => null, sources }, 'azul')).line).toBe(
      'Nothing found: no rulebook turned up.',
    );
    const wrong = { candidates: [candidate({ edition: { ok: false, note: 'older' } })] };
    expect((await findRulebook({ db: db.db, search: async () => wrong, sources }, 'azul')).line).toBe(
      'Nothing right found: no copy passed its checks.',
    );
  });

  it('does not search a game that has a rulebook, or is gone', async () => {
    const search = vi.fn<FindDeps['search']>(async () => null);
    expect((await findRulebook({ db: db.db, search, sources }, 'catan')).line).toBe(
      'No search: the game already has a rulebook.',
    );
    expect((await findRulebook({ db: db.db, search, sources }, 'nope')).found).toBe(false);
    expect(search).not.toHaveBeenCalled();
  });
});

const PDF = new TextEncoder().encode('%PDF-1.7 a rulebook');
const folder = () => mkdtempSync(join(tmpdir(), 'rb-'));

describe('previewRulebook', () => {
  const candidatesIn = (dir: string) =>
    writeFileSync(
      join(dir, 'candidates.json'),
      JSON.stringify({ game: 'azul', candidates: rank({ candidates: [candidate()] }, sources) }),
    );
  const deps = {
    fetchPdf: async () => PDF,
    drawPages: async () => ({ webps: [new Uint8Array([1]), new Uint8Array([2])], pages: 9 }),
  };

  it('writes the review, a picture of each page drawn and the PDF it will publish', async () => {
    const [from, to] = [folder(), folder()];
    candidatesIn(from);
    expect(await previewRulebook(deps, from, to)).toEqual({ ok: true, line: 'Ready to review: 9 pages from cmon.com' });
    const review: unknown = JSON.parse(readFileSync(join(to, 'review.json'), 'utf8'));
    expect(review).toMatchObject({ game: 'azul', size: PDF.length, hash: contentHash(PDF), pages: 9 });
    expect(readFileSync(join(to, 'page-1.webp'))).toEqual(Buffer.from([1]));
    expect(readFileSync(join(to, 'page-2.webp'))).toEqual(Buffer.from([2]));
    expect(readFileSync(join(to, 'rulebook.pdf'))).toEqual(Buffer.from(PDF));
  });

  it('refuses what is not a PDF, will not download or will not open', async () => {
    const from = folder();
    candidatesIn(from);
    const refuse = (d: object) => previewRulebook({ ...deps, ...d }, from, folder());
    expect((await refuse({ fetchPdf: async () => new TextEncoder().encode('<html>') })).line).toContain("isn't a PDF");
    expect((await refuse({ fetchPdf: async () => Promise.reject(new Error('404')) })).line).toContain("wouldn't give");
    expect((await refuse({ drawPages: async () => Promise.reject(new Error('bad')) })).line).toContain(
      "couldn't be opened",
    );
    expect(isPdf(new Uint8Array([37, 80, 68, 70, 45, 49]))).toBe(true);
  });

  it('has nothing to preview when nothing was picked', async () => {
    const from = folder();
    writeFileSync(join(from, 'candidates.json'), JSON.stringify({ game: 'azul', candidates: [] }));
    expect((await previewRulebook(deps, from, folder())).ok).toBe(false);
  });
});

describe('publishRulebook', () => {
  const reviewed = (over: Record<string, unknown> = {}) => {
    const dir = folder();
    writeFileSync(join(dir, 'rulebook.pdf'), PDF);
    writeFileSync(
      join(dir, 'review.json'),
      JSON.stringify({ game: 'azul', size: PDF.length, hash: contentHash(PDF), ...over }),
    );
    return dir;
  };

  it('stores the PDF, records the row, indexes it, and leaves them in place', async () => {
    const store = fakeStore();
    const index = vi.fn(async () => {});
    const out = await publishRulebook({ db: db.db, store, index }, 'azul', reviewed());
    expect(out.ok).toBe(true);
    expect(store.files.has('site/rules/azul.pdf')).toBe(true);
    expect(store.writes[0]).toMatchObject({ replace: false, contentType: 'application/pdf' });
    expect(await db.db.select().from(rulebooks).where(eq(rulebooks.key, 'azul'))).toEqual([
      {
        key: 'azul',
        gameId: 'azul',
        subSlug: null,
        slug: null,
        label: null,
        position: 0,
        size: null,
        hash: null,
        inSite: true,
      },
    ]);
    expect(index).toHaveBeenCalledWith('azul');
  });

  it('takes the row and the PDF back out when the index refuses the text', async () => {
    const store = fakeStore();
    const out = await publishRulebook(
      {
        db: db.db,
        store,
        index: async () => Promise.reject(new Error('the files break their rules\n  azul: garbled')),
      },
      'azul',
      reviewed(),
    );
    expect(out.line).toBe('Not published: the PDF was refused (the files break their rules   azul: garbled)');
    expect(store.files.size).toBe(0);
    expect(await db.db.select().from(rulebooks).where(eq(rulebooks.gameId, 'azul'))).toEqual([]);
  });

  it('refuses a preview that is another game’s, a changed PDF, a missing one, or a game that has a rulebook', async () => {
    const store = fakeStore();
    const index = vi.fn(async () => {});
    const go = (id: string, dir: string) => publishRulebook({ db: db.db, store, index }, id, dir);
    expect((await go('azul', reviewed({ game: 'catan' }))).line).toContain('another game');
    expect((await go('azul', reviewed({ hash: '000000000000' }))).line).toContain("isn't the one");
    expect((await go('azul', folder())).line).toContain('missing or unreadable');
    expect((await go('catan', reviewed())).line).toContain('already has a rulebook');
    expect(store.writes).toEqual([]);
    expect(index).not.toHaveBeenCalled();
  });
});
