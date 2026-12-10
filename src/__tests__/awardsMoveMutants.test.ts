// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { bggInfo, ownerAwards } from '../../api/_db/schema';
import type { LookupResult } from '../../api/_lib/bgg';
import { editGame, type SuggestionsDeps } from '../../api/_resolvers/suggestions';
import { curated, seed } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

// A save that moves a game to another BoardGameGeek entry and sends awards with it checks them
// against the honours of the entry it moves to: the lookup's, or the stored ones when it has none.

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await seed(db.db, { gameRows: [curated({ id: 'seti', name: 'Seti', bggId: 13 })] });
});
afterEach(() => db.close());

const entry = (honours?: { name: string; year: number; result: string }[]): LookupResult =>
  ({
    outcome: 'found',
    details: {
      bggId: 99,
      name: 'Seti 2',
      year: 2026,
      min: 1,
      max: 4,
      mins: 60,
      desc: 'Search.',
      kw: [],
      weight: 3,
      categories: [],
      mechanics: [],
      section: 'strategy',
      ...(honours ? { honours } : {}),
    },
  }) as never;

const deps = (lookup: LookupResult): SuggestionsDeps => ({
  db: async () => db.db,
  mailer: null,
  baseUrl: () => 'https://games.example',
  lookup: null,
  lookupById: async () => lookup,
  now: () => Date.UTC(2026, 11, 10),
  randomId: () => 'sug-bbbbbb',
});

const stored = async (bggId: number) =>
  (await db.db.select().from(ownerAwards).where(eq(ownerAwards.bggId, bggId))).map((r) => [r.name, r.year]).sort();

describe('editGame, awards with a move', () => {
  it('leaves out an honour the entry it moves to already lists', async () => {
    const listed = [{ name: 'Spiel des Jahres', year: 1995, result: 'Winner' }];
    await editGame(deps(entry(listed)), {
      id: 'seti',
      details: { bgg: '99' },
      awards: [
        { name: 'Spiel des Jahres', year: 1995, result: 'Winner' },
        { name: 'Other', year: 2000, result: 'Winner' },
      ],
    });
    expect(await stored(99)).toEqual([['Other', 2000]]);
  });

  it('checks against the honours already stored for the new id when the lookup gave none', async () => {
    await db.db.insert(bggInfo).values({
      bggId: 99,
      name: 'Seti 2',
      honours: [{ name: 'Spiel des Jahres', year: 1995, result: 'Winner' }],
      fetchedAt: 1,
    });
    await editGame(deps(entry()), {
      id: 'seti',
      details: { bgg: '99' },
      awards: [
        { name: 'Spiel des Jahres', year: 1995, result: 'Winner' },
        { name: 'Other', year: 2000, result: 'Winner' },
      ],
    });
    expect(await stored(99)).toEqual([['Other', 2000]]);
  });
});
