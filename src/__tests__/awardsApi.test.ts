// @vitest-environment node
import type { SuggestionsDeps } from '../../api/_resolvers/deps';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { bggInfo, ownerAwards } from '../../api/_db/schema';
import { findAwards, checkedAwards, MAX_OWN } from '../../api/_resolvers/awards';
import { ApiError } from '../../api/_resolvers/errors';
import { listGames } from '../../api/_resolvers/games';
import { editGame } from '../../api/_resolvers/editGame';
import { OWNER_COOKIE, testApi } from './helpers/api';
import { curated, seed } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

// The edit sheet's awards: what Save keeps and Generate answers, on a migrated
// database, Claude faked.

const NOW = Date.UTC(2026, 11, 10);
const GAME = { id: 'catan', name: 'Catan', bggId: 13 };

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await seed(db.db, { gameRows: [curated(GAME)] });
});
afterEach(() => db.close());

const deps = (): SuggestionsDeps => ({
  db: () => Promise.resolve(db.db),
  mailer: null,
  baseUrl: () => 'https://games.example',
  lookup: null,
  now: () => NOW,
  randomId: () => 'sug-bbbbbb',
});

async function refusal(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error('expected a refusal');
}

const stored = async () =>
  (await db.db.select().from(ownerAwards).where(eq(ownerAwards.bggId, 13)))
    .map((r) => [r.name, r.year, r.result])
    .sort();

describe('editGame, awards', () => {
  it('saves an awards-only edit, replacing what was there and keeping nominations', async () => {
    await db.db.insert(ownerAwards).values({ bggId: 13, name: 'Old Prize', year: 2000 });
    await editGame(deps(), {
      id: 'catan',
      awards: [
        { name: 'Games Magazine Hall of Fame', year: 2006, result: 'Inductee' },
        { name: 'Origins Awards', year: 1996, result: 'Nominee' },
      ],
    });
    expect(await stored()).toEqual([
      ['Games Magazine Hall of Fame', 2006, 'Inductee'],
      ['Origins Awards', 1996, 'Nominee'],
    ]);
  });

  it('leaves them as they were when the edit sends none, and clears them for an empty list', async () => {
    await db.db.insert(ownerAwards).values({ bggId: 13, name: 'Keep', year: 2001 });
    await editGame(deps(), { id: 'catan', details: { short: 'A new line' } });
    expect(await stored()).toEqual([['Keep', 2001, 'Winner']]);
    await editGame(deps(), { id: 'catan', awards: [] });
    expect(await stored()).toEqual([]);
  });

  it('shows what was saved to the games query as the owner’s own, with its result', async () => {
    await editGame(deps(), { id: 'catan', awards: [{ name: 'Fan Pick', year: 2020, result: 'Finalist' }] });
    const listed = (await listGames({ db: deps().db }, null)).bgg.find((b) => b.bggId === 13);
    expect(listed?.honours).toEqual([{ name: 'Fan Pick', year: 2020, result: 'Finalist', own: true }]);
  });

  it('refuses a bad list and saves nothing', async () => {
    await db.db.insert(ownerAwards).values({ bggId: 13, name: 'Keep', year: 2001 });
    for (const awards of [
      'x',
      [{ name: '', year: 2000, result: 'Winner' }],
      [{ name: 'A', year: 1800, result: 'Winner' }],
      [{ name: 'A', year: 2028, result: 'Winner' }],
      [{ name: 'A', year: 2000.5, result: 'Winner' }],
      [{ name: 'A', year: 2000, result: 'Champion' }],
      [{ name: 'A\u0000', year: 2000, result: 'Winner' }],
      [null],
    ]) {
      expect((await refusal(editGame(deps(), { id: 'catan', awards }))).status).toBe(400);
    }
    expect(await stored()).toEqual([['Keep', 2001, 'Winner']]);
  });

  it('leaves out one BoardGameGeek already lists, and refuses a list that is too long', async () => {
    await db.db.insert(bggInfo).values({
      bggId: 13,
      name: 'Catan',
      honours: [{ name: 'Spiel des Jahres', year: 1995, result: 'Winner' }],
      fetchedAt: 1,
    });
    // The same award and result is left out (it would show twice), not refused.
    await editGame(deps(), {
      id: 'catan',
      awards: [
        { name: 'spiel-des-jahres', year: 1995, result: 'Winner' },
        { name: 'Other', year: 2000, result: 'Winner' },
      ],
    });
    expect(await stored()).toEqual([['Other', 2000, 'Winner']]);
    // The same award with another result is the owner's to keep.
    await editGame(deps(), { id: 'catan', awards: [{ name: 'Spiel des Jahres', year: 1995, result: 'Nominee' }] });
    const many = Array.from({ length: MAX_OWN + 1 }, (_, i) => ({ name: `P${i}`, year: 2000, result: 'Winner' }));
    expect((await refusal(editGame(deps(), { id: 'catan', awards: many }))).status).toBe(400);
  });

  it('refuses awards for a game with no BoardGameGeek match', async () => {
    await seed(db.db, { gameRows: [curated({ id: 'bare', name: 'Bare', bggId: null })] });
    const err = await refusal(editGame(deps(), { id: 'bare', awards: [] }));
    expect(err.status).toBe(400);
  });
});

describe('checkedAwards', () => {
  it('tidies names, and keeps the better result of a repeat in any order', () => {
    const win = { name: ' Spiel  des Jahres ', year: 1995, result: 'Winner' };
    const nom = { name: 'spiel des jahres', year: 1995, result: 'Nominee' };
    expect(checkedAwards([nom, win], [], 2026)).toEqual([{ name: 'Spiel des Jahres', year: 1995, result: 'Winner' }]);
    expect(checkedAwards([win, nom], [], 2026)).toEqual([{ name: 'Spiel des Jahres', year: 1995, result: 'Winner' }]);
  });
});

describe('findAwards', () => {
  const report = {
    awards: [
      { name: 'Origins Awards', year: 1996, result: 'Nominee', url: 'https://example.com/origins' },
      { name: 'Origins Awards', year: 1996, result: 'Nominee', url: 'https://example.com/origins' },
      { name: 'Mensa Select', year: 2999, result: 'Winner', url: 'https://example.com/m' },
      { name: 'Not https', year: 2000, result: 'Winner', url: 'http://example.com' },
    ],
  };
  const make = (search: (wanted: unknown) => Promise<unknown>) => ({
    db: () => Promise.resolve(db.db),
    search,
    now: () => NOW,
  });

  it('answers the candidates it can trust, writes nothing, and tells Claude what is known', async () => {
    await db.db.insert(ownerAwards).values({ bggId: 13, name: 'Keep', year: 2001 });
    const search = vi.fn(() => Promise.resolve(report));
    const found = await findAwards(make(search), 'catan');
    expect(found).toEqual({
      gameId: 'catan',
      awards: [{ name: 'Origins Awards', year: 1996, result: 'Nominee', source: 'example.com' }],
    });
    expect(search.mock.calls[0]).toMatchObject([
      { name: 'Catan', bggId: 13, known: [{ name: 'Keep', year: 2001 }] },
      120_000,
    ]);
    expect(await stored()).toEqual([['Keep', 2001, 'Winner']]);
  });

  it('gives a second try only what is left of the search’s budget', async () => {
    let clock = 0;
    const search = vi.fn(() => {
      if (search.mock.calls.length > 1) return Promise.resolve(report);
      clock = 50_000;
      return Promise.reject(Object.assign(new Error('overloaded'), { status: 529 }));
    });
    await findAwards({ ...make(search), now: () => clock }, 'catan');
    expect(search.mock.calls.map((c) => (c as unknown[])[1])).toEqual([120_000, 70_000]);
  });

  it('refuses an unknown, removed or unmatched game, and bad ids', async () => {
    await seed(db.db, {
      gameRows: [
        curated({ id: 'bare', name: 'Bare', bggId: null }),
        curated({ id: 'gone', name: 'Gone', status: 'removed' }),
      ],
    });
    const search = vi.fn(() => Promise.resolve(report));
    expect((await refusal(findAwards(make(search), 'nope'))).status).toBe(404);
    expect((await refusal(findAwards(make(search), 'bare'))).extensions).toMatchObject({ code: 'NO_BGG' });
    expect((await refusal(findAwards(make(search), 'gone'))).extensions).toMatchObject({ code: 'NOT_LISTED' });
    expect((await refusal(findAwards(make(search), 'Not A Slug!'))).status).toBe(400);
    expect((await refusal(findAwards(make(search), 7))).status).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });

  it('says why Claude gave nothing: no list, too slow', async () => {
    expect(
      (
        await refusal(
          findAwards(
            make(() => Promise.resolve(null)),
            'catan',
          ),
        )
      ).extensions,
    ).toMatchObject({ code: 'AWARDS_UNUSABLE' });
    const slow = () => {
      return Promise.reject(Object.assign(new Error('late'), { name: 'TimeoutError' }));
    };
    expect((await refusal(findAwards(make(slow), 'catan'))).extensions).toMatchObject({ code: 'AWARDS_TIMEOUT' });
    const odd = () => {
      return Promise.reject(new Error('boom'));
    };
    await expect(findAwards(make(odd), 'catan')).rejects.toThrow('boom');
  });
});

describe('Mutation.findAwards over the API', () => {
  const query = 'mutation($id: String!) { findAwards(id: $id) { gameId awards { name year result source } } }';

  it('is the owner’s alone', async () => {
    const api = testApi();
    try {
      const db2 = await api.db();
      await seed(db2, { gameRows: [curated(GAME)] });
      const anon = await api.run(query, { id: 'catan' });
      expect(anon.errors[0]?.extensions?.code).toBe('FORBIDDEN');
      const owner = await api.run(query, { id: 'catan' }, { cookie: OWNER_COOKIE });
      // The test API's search answers nothing, which is not a list.
      expect(owner.errors[0]?.extensions?.code).toBe('AWARDS_UNUSABLE');
    } finally {
      await api.close();
    }
  });
});
