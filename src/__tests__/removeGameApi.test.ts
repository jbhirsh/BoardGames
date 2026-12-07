// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A failed file delete is reported through reportError; spied here so a test
// can see it without a Sentry client.
vi.mock('../../api/_lib/sentry.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/sentry')>()),
  reportError: vi.fn(async () => {}),
}));
import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import {
  bggInfo,
  fillInRuns,
  games,
  ownerAwards,
  rulebooks,
  rulebookText,
  subGames,
  suggestions,
  votes,
  toolIdeas,
  writeUpDrafts,
} from '../../api/_db/schema';
import type { FileStoreDeps } from '../../api/_lib/blobFiles';
import { reportError } from '../../api/_lib/sentry';
import { ApiError } from '../../api/_resolvers/errors';
import { removeGame } from '../../api/_resolvers/removal';
import { castVote } from '../../api/_resolvers/votes';
import { decideSuggestion, openEmailed, previewEmailed, type SuggestionsDeps } from '../../api/_resolvers/suggestions';
import { OWNER_COOKIE, testApi } from './helpers/api';
import { meanwhile } from './helpers/meanwhile';
import { curated, pendingRow, seed } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

// The owner's Remove (#290's Remove, now a delete): on a real migrated
// database, with a fake Blob store, what goes, what stays, and what a
// failure answers.

const ART = 'art/seti-0123456789ab.webp';
const OLD_ART = 'art/seti-ba9876543210.webp';
const ANOTHER_GAMES = 'art/seti-2-0123456789ab.webp';
const AZUL_ART = 'art/azul-0123456789ab.webp';
const SETI_RUN = 777;

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  vi.mocked(reportError).mockClear();
});
afterEach(() => db.close());

/** A store holding `held`, with every call it was asked for. */
function fakeFiles(held: string[] = [ART, OLD_ART, ANOTHER_GAMES, AZUL_ART]) {
  const files = {
    list: vi.fn(async (prefix: string) => held.filter((p) => p.startsWith(prefix))),
    del: vi.fn(async (paths: string[]) => {
      void paths;
    }),
  } satisfies FileStoreDeps;
  return files;
}

const deps = (over: Partial<SuggestionsDeps> = {}): SuggestionsDeps => ({
  db: async () => db.db,
  mailer: null,
  baseUrl: () => 'https://games.example',
  now: () => 9000,
  ...over,
});

async function refusal(p: Promise<unknown>): Promise<[number, string]> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return [err.status, err.message];
    throw err;
  }
  throw new Error('expected a refusal');
}

/** Every table a game's rows are in, each as the ids or keys it holds. */
async function left() {
  const d = db.db;
  return {
    games: (await d.select({ id: games.id }).from(games)).map((r) => r.id),
    subGames: (await d.select().from(subGames)).map((r) => `${r.gameId}/${r.slug}`),
    rulebooks: (await d.select({ key: rulebooks.key }).from(rulebooks)).map((r) => r.key),
    text: (await d.select({ key: rulebookText.key }).from(rulebookText)).map((r) => r.key),
    votes: (await d.select().from(votes)).map((r) => `${r.gameId}/${r.anonId}`),
    bgg: (await d.select({ id: bggInfo.bggId }).from(bggInfo)).map((r) => r.id).sort((a, b) => a - b),
    awards: (await d.select({ id: ownerAwards.bggId }).from(ownerAwards)).map((r) => r.id).sort((a, b) => a - b),
    drafts: (await d.select({ id: writeUpDrafts.gameId }).from(writeUpDrafts)).map((r) => r.id).sort(),
    ideas: (await d.select({ id: toolIdeas.gameId }).from(toolIdeas)).map((r) => r.id).sort(),
    runs: (await d.select({ id: fillInRuns.gameId }).from(fillInRuns)).map((r) => r.id).sort(),
  };
}

const info = (bggId: number, honoursFrom: number | null = null) => ({
  bggId,
  name: `BGG ${bggId}`,
  honours: [],
  honoursFrom,
  fetchedAt: 1,
});

/** A write-up draft for `gameId` (#391). */
const draftFor = (gameId: string) => ({
  gameId,
  sections: [{ heading: 'Draft', body: `About ${gameId}.` }],
  unsourced: [[]],
  createdAt: 1,
});

/** A tool idea for `gameId`, dismissed or not (#391). */
const ideaFor = (gameId: string, dismissed = false) => ({
  gameId,
  name: `Tool for ${gameId}`,
  does: 'Does something.',
  how: 'Somehow.',
  possible: 'yes' as const,
  why: 'It helps.',
  dismissed,
  createdAt: 1,
});

/**
 * SETI on the shelf with a game inside it, two rulebooks (one the site
 * found) and their text, two votes, BGG's rows for its id, the game inside
 * it and the edition it borrows honours from, an award and a write-up
 * draft and a fill-in run (#391); Azul beside it with its own.
 */
async function shelf(status: 'wanted' | 'arriving' | 'owned' = 'owned') {
  await seed(db.db, {
    gameRows: [
      curated({ status, artPath: ART, artHash: '0123456789ab' }),
      curated({ id: 'azul', name: 'Azul', bggId: 230802, artPath: AZUL_ART, artHash: '0123456789ab' }),
    ],
  });
  await db.db.insert(subGames).values({
    gameId: 'seti',
    slug: 'aliens',
    position: 0,
    kind: 'expansion',
    name: 'SETI: Aliens',
    players: '1–4',
    minPlayers: 1,
    maxPlayers: 4,
    dur: '60 min',
    minutes: 60,
    short: 'More stars.',
    video: 'how to play SETI Aliens',
    bggId: 5001,
  });
  await db.db.insert(rulebooks).values([
    { key: 'seti', gameId: 'seti', position: 0 },
    { key: 'seti.aliens', gameId: 'seti', subSlug: 'aliens', position: 1, inSite: true },
    { key: 'azul', gameId: 'azul', position: 0 },
  ]);
  await db.db.insert(rulebookText).values([
    { key: 'seti', text: '[Page 1] Search.' },
    { key: 'seti.aliens', text: '[Page 1] Aliens.' },
    { key: 'azul', text: '[Page 1] Tiles.' },
  ]);
  await db.db.insert(votes).values([
    { gameId: 'seti', anonId: 'browser-aaaa' },
    { gameId: 'seti', anonId: 'browser-bbbb' },
    { gameId: 'azul', anonId: 'browser-aaaa' },
  ]);
  await db.db.insert(bggInfo).values([info(418059, 999), info(5001), info(999), info(230802)]);
  await db.db.insert(ownerAwards).values([
    { bggId: 418059, name: 'Dice Tower Best Game', year: 2025 },
    { bggId: 230802, name: 'Dice Tower Best Game', year: 2018 },
  ]);
  await db.db.insert(writeUpDrafts).values([draftFor('seti'), draftFor('azul')]);
  await db.db.insert(toolIdeas).values([ideaFor('seti'), ideaFor('seti', true), ideaFor('azul')]);
  await db.db.insert(fillInRuns).values([
    { gameId: 'seti', runId: SETI_RUN, startedAt: 1 },
    { gameId: 'azul', runId: 888, startedAt: 1 },
  ]);
}

describe('removeGame', () => {
  it('deletes a game on the shelf with everything that is its own, and nothing else', async () => {
    await shelf();
    const files = fakeFiles();
    await removeGame(deps({ files }), 'seti');
    expect(await left()).toEqual({
      games: ['azul'],
      subGames: [],
      rulebooks: ['azul'],
      text: ['azul'],
      votes: ['azul/browser-aaaa'],
      bgg: [230802],
      awards: [230802],
      drafts: ['azul'],
      ideas: ['azul'],
      runs: ['azul'],
    });
  });

  it('deletes from the wishlist and Coming Soon alike', async () => {
    for (const status of ['wanted', 'arriving'] as const) {
      await shelf(status);
      await removeGame(deps(), 'seti');
      expect((await left()).games).toEqual(['azul']);
      await removeGame(deps(), 'azul');
    }
  });

  it('asks the store to delete exactly the game’s files, once the rows are gone', async () => {
    await shelf();
    const files = fakeFiles();
    files.del.mockImplementation(async () => {
      // The rows went first: the delete is after the commit.
      expect((await left()).games).toEqual(['azul']);
    });
    await removeGame(deps({ files }), 'seti');
    expect(files.list).toHaveBeenCalledWith('art/seti-');
    expect(files.del).toHaveBeenCalledTimes(1);
    expect(files.del.mock.calls[0][0]).toEqual([ART, 'rules/seti.pdf', 'site/rules/seti.aliens.pdf', OLD_ART]);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('leaves alone a file under the game’s prefix that is not one of its pictures', async () => {
    await shelf();
    const files = fakeFiles([ART, 'art/seti-notes.txt']);
    await removeGame(deps({ files }), 'seti');
    expect(files.del.mock.calls[0][0]).toEqual([ART, 'rules/seti.pdf', 'site/rules/seti.aliens.pdf']);
  });

  it('stamps a suggestion it marks removed with the time, from the clock when none is given', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(123_456);
      await seed(db.db, { suggestionRows: [pendingRow()] });
      await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details: null });
      await removeGame(deps({ now: undefined }), 'sug-aaaaaa');
      expect(await db.db.select().from(suggestions)).toMatchObject([{ status: 'removed', decidedAt: 123_456 }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('deletes no file when the game has none, and asks no store when there is none', async () => {
    await seed(db.db, { gameRows: [curated()] });
    const files = fakeFiles([ANOTHER_GAMES]);
    await removeGame(deps({ files }), 'seti');
    expect(files.del).not.toHaveBeenCalled();
    await seed(db.db, { gameRows: [curated()] });
    await removeGame(deps({ files: null }), 'seti');
    expect((await left()).games).toEqual([]);
  });

  it("keeps BoardGameGeek's rows and the owner's awards another game still uses", async () => {
    await shelf();
    // Another game with SETI's id, one inside Azul with the inside game's, and Azul's row borrowing the edition's honours.
    await seed(db.db, { gameRows: [curated({ id: 'seti-again', name: 'SETI again' })] });
    await db.db.insert(subGames).values({
      gameId: 'azul',
      slug: 'aliens-too',
      position: 0,
      kind: 'version',
      name: 'Aliens too',
      players: '2',
      minPlayers: 2,
      maxPlayers: 2,
      dur: '30 min',
      minutes: 30,
      short: 'Again.',
      video: 'aliens too',
      bggId: 5001,
    });
    await db.db.update(bggInfo).set({ honoursFrom: 999 }).where(eq(bggInfo.bggId, 230802));
    await removeGame(deps(), 'seti');
    const after = await left();
    expect([after.bgg, after.awards]).toEqual([
      [999, 5001, 230802, 418059],
      [230802, 418059],
    ]);
  });

  it('deletes the rows of an id its own game borrowed honours from, when a game inside it has that id too', async () => {
    await shelf();
    // SETI's row borrows its inside game's honours: both ids are its own, and nothing else uses either.
    await db.db.update(bggInfo).set({ honoursFrom: 5001 }).where(eq(bggInfo.bggId, 418059));
    await db.db.insert(ownerAwards).values({ bggId: 5001, name: 'Spiel', year: 2024 });
    await removeGame(deps(), 'seti');
    const after = await left();
    expect([after.bgg, after.awards]).toEqual([[999, 230802], [230802]]);
  });

  it('keeps the suggestion a game came from, with no game, so its emailed links say it was removed', async () => {
    await seed(db.db, { suggestionRows: [pendingRow()] });
    await decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve', details: null });
    await db.db.insert(votes).values({ gameId: 'sug-aaaaaa', anonId: 'browser-aaaa' });
    await removeGame(deps(), 'sug-aaaaaa');
    expect((await left()).games).toEqual([]);
    expect(await db.db.select().from(suggestions)).toMatchObject([
      { id: 'sug-aaaaaa', gameName: 'Wingspan', status: 'removed', gameId: null, decidedAt: 9000 },
    ]);
    const emailed = await openEmailed(deps(), 'sug-aaaaaa');
    expect(emailed).toMatchObject({ game: 'Wingspan', status: 'removed' });
    expect(await previewEmailed(deps(), emailed, undefined)).toBeNull();
    const err = await refusal(decideSuggestion(deps(), { id: 'sug-aaaaaa', decision: 'approve' }));
    expect(err).toEqual([409, 'Wingspan was already removed']);
  });

  it('answers a double tap once: the other is a 409, then the game is not found', async () => {
    await shelf();
    const files = fakeFiles();
    const taps = await Promise.all([
      removeGame(deps({ files }), 'seti').then(
        () => 'removed',
        (err: unknown) => refusal(Promise.reject(err)),
      ),
      removeGame(deps({ files }), 'seti').then(
        () => 'removed',
        (err: unknown) => refusal(Promise.reject(err)),
      ),
    ]);
    expect(taps.sort()).toEqual([
      [409, 'SETI: Search for Extraterrestrial Intelligence was removed just now'],
      'removed',
    ]);
    expect(files.del).toHaveBeenCalledTimes(1);
    expect(await refusal(removeGame(deps(), 'seti'))).toEqual([404, 'game not found']);
  });

  it('changes nothing for a game moved meanwhile, and says where it is now', async () => {
    await shelf('arriving');
    const before = await left();
    // It arrives between the read and the delete.
    const moving = new Proxy(db.db, {
      get(target, key, receiver: unknown) {
        if (key !== 'batch') return Reflect.get(target, key, receiver) as unknown;
        return async (...args: Parameters<LibSQLDatabase['batch']>) => {
          await target.update(games).set({ status: 'owned' }).where(eq(games.id, 'seti'));
          return target.batch(...args);
        };
      },
    });
    const files = fakeFiles();
    expect(await refusal(removeGame(deps({ db: async () => moving, files }), 'seti'))).toEqual([
      409,
      'SETI: Search for Extraterrestrial Intelligence is in our collection now',
    ]);
    expect(await left()).toEqual(before);
    // Its write-up draft among them.
    expect(before.drafts).toEqual(['azul', 'seti']);
    expect(before.runs).toEqual(['azul', 'seti']);
    expect(files.del).not.toHaveBeenCalled();
  });

  it('refuses a game an earlier Remove left as a row, and what is not removed', async () => {
    await seed(db.db, { gameRows: [curated({ status: 'removed' })] });
    expect(await refusal(removeGame(deps(), 'seti'))).toEqual([
      409,
      'SETI: Search for Extraterrestrial Intelligence is taken off the list',
    ]);
    expect((await left()).games).toEqual(['seti']);
  });

  it('still answers success when the store fails, reporting the files left', async () => {
    await shelf();
    const files = fakeFiles();
    files.del.mockRejectedValue(new Error('store down'));
    await removeGame(deps({ files }), 'seti');
    expect((await left()).games).toEqual(['azul']);
    expect(reportError).toHaveBeenCalledTimes(1);
    const [label, err] = vi.mocked(reportError).mock.calls[0] as [string, Error];
    expect(label).toBe('removeGame: deleting a removed game’s files failed');
    expect(err.message).toBe(
      `SETI: Search for Extraterrestrial Intelligence (seti) was removed, but its files are left in the store: ${ART}, rules/seti.pdf, site/rules/seti.aliens.pdf, ${OLD_ART}`,
    );
    expect((err.cause as Error).message).toBe('store down');
  });

  it('still deletes the files its rows named when the listing fails, and reports it', async () => {
    await shelf();
    const files = fakeFiles();
    files.list.mockRejectedValue(new Error('no answer'));
    await removeGame(deps({ files }), 'seti');
    expect(files.del).toHaveBeenCalledWith([ART, 'rules/seti.pdf', 'site/rules/seti.aliens.pdf']);
    const [, err] = vi.mocked(reportError).mock.calls[0] as [string, Error];
    expect(err.message).toBe(
      "SETI: Search for Extraterrestrial Intelligence (seti) was removed, but its pictures under art/seti- couldn't be listed: any there are left in the store",
    );
    expect((err.cause as Error).message).toBe('no answer');
  });
});

describe('a vote cast while its game is removed', () => {
  it('is a 404, writing nothing, rather than breaking the votes foreign key', async () => {
    await shelf('wanted');
    expect(await castVote(db.db, { itemId: 'seti', anonId: 'browser-cccc', vote: 1 })).toMatchObject({ count: 3 });
    // Removed between the vote's read of the game and its insert.
    const removing = meanwhile(db.db, 'insert', () => removeGame(deps(), 'seti'));
    expect(await refusal(castVote(removing, { itemId: 'seti', anonId: 'browser-dddd', vote: 1 }))).toEqual([
      404,
      'unknown itemId',
    ]);
    expect((await left()).votes).toEqual(['azul/browser-aaaa']);
  });

  it('is still counted once when the same browser votes again', async () => {
    await shelf('wanted');
    await castVote(db.db, { itemId: 'seti', anonId: 'browser-cccc', vote: 1 });
    expect(await castVote(db.db, { itemId: 'seti', anonId: 'browser-cccc', vote: 1 })).toEqual({
      itemId: 'seti',
      count: 3,
      myVote: 1,
    });
  });
});

describe('removing a game with a fill-in run (#391)', () => {
  const runs = () => ({ cancel: vi.fn(async (id: number) => void id) });

  it('cancels the game’s run, once its rows are gone, and no other game’s', async () => {
    await shelf();
    const github = runs();
    github.cancel.mockImplementation(async () => {
      expect((await left()).runs).toEqual(['azul']);
    });
    await removeGame(deps({ runs: github }), 'seti');
    expect(github.cancel.mock.calls).toEqual([[SETI_RUN]]);
    expect((await left()).runs).toEqual(['azul']);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('removes the game, and reports the run to cancel by hand, when GitHub fails', async () => {
    await shelf();
    const github = runs();
    github.cancel.mockRejectedValue(new Error('GitHub down'));
    await removeGame(deps({ runs: github }), 'seti');
    expect((await left()).games).toEqual(['azul']);
    expect(reportError).toHaveBeenCalledTimes(1);
    const [label, err] = vi.mocked(reportError).mock.calls[0] as [string, Error];
    expect(label).toBe('removeGame: cancelling a removed game’s fill-in run failed');
    expect(err.message).toBe(
      `SETI: Search for Extraterrestrial Intelligence (seti) was removed, but its fill-in run https://github.com/jbhirsh/BoardGames/actions/runs/${SETI_RUN} may still be going: cancel it in GitHub`,
    );
    expect((err.cause as Error).message).toBe('GitHub down');
  });

  it('deletes the run’s row even where GitHub is out of reach (a preview)', async () => {
    await shelf();
    await removeGame(deps({ runs: null }), 'seti');
    expect((await left()).runs).toEqual(['azul']);
  });

  it('cancels nothing for a start still in flight (no run id yet) or a game with no run', async () => {
    await shelf();
    await db.db.update(fillInRuns).set({ runId: null }).where(eq(fillInRuns.gameId, 'seti'));
    const github = runs();
    await removeGame(deps({ runs: github }), 'seti');
    await db.db.delete(fillInRuns).where(eq(fillInRuns.gameId, 'azul'));
    await removeGame(deps({ runs: github }), 'azul');
    expect(github.cancel).not.toHaveBeenCalled();
  });

  it('cancels nothing when another tap moved the game first, and keeps its row', async () => {
    await shelf();
    const github = runs();
    const moving = new Proxy(db.db, {
      get(target, key) {
        if (key !== 'batch') return Reflect.get(target, key) as unknown;
        return async (...args: Parameters<typeof target.batch>) => {
          await target.update(games).set({ status: 'arriving' }).where(eq(games.id, 'seti'));
          return target.batch(...args);
        };
      },
    });
    await refusal(removeGame(deps({ db: async () => moving, runs: github }), 'seti'));
    expect(github.cancel).not.toHaveBeenCalled();
    expect((await left()).runs).toEqual(['azul', 'seti']);
  });
});

describe('Mutation.removeGame', () => {
  it("is the owner's alone, as JSON, and deletes nothing for anyone else", async () => {
    const files = fakeFiles();
    const api = testApi((d) => ({ suggestions: { ...d.suggestions, files } }));
    try {
      await seed(await api.db(), { gameRows: [curated({ artPath: ART, artHash: '0123456789ab' })] });
      await (await api.db()).insert(writeUpDrafts).values(draftFor('seti'));
      const remove = 'mutation { removeGame(id: "seti") }';
      const stranger = await api.run(remove);
      expect([stranger.status, stranger.errors[0]?.extensions?.code]).toEqual([403, 'FORBIDDEN']);
      const form = await api.run(remove, {}, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
      expect(form.status).toBe(415);
      expect(await (await api.db()).select({ id: games.id }).from(games)).toEqual([{ id: 'seti' }]);
      expect(await (await api.db()).select({ id: writeUpDrafts.gameId }).from(writeUpDrafts)).toEqual([{ id: 'seti' }]);
      expect(files.del).not.toHaveBeenCalled();

      expect((await api.run(remove, {}, { cookie: OWNER_COOKIE })).data).toEqual({ removeGame: true });
      expect(await (await api.db()).select().from(games)).toEqual([]);
      expect(await (await api.db()).select().from(writeUpDrafts)).toEqual([]);
      expect(files.del).toHaveBeenCalledWith([ART, OLD_ART]);
    } finally {
      await api.close();
    }
  });
});
