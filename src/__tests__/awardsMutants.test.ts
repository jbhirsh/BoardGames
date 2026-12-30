// @vitest-environment node
import { rejectWith } from './helpers/thrown';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { bggInfo } from '../../api/_db/schema';
import { awardStatements, bggHonours, checkedAwards, findAwards, MAX_OWN } from '../../api/_resolvers/awards';
import { ApiError } from '../../api/_resolvers/errors';
import { curated, seed } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

// awards.ts edges: borrowed honors, list limits, which repeat wins, and Generate failures.

let db: TestDb;
beforeEach(async () => {
  db = await testDb();
  await seed(db.db, { gameRows: [curated({ id: 'catan', name: 'Catan', bggId: 13 })] });
});
afterEach(() => db.close());

const honour = (name: string, year: number, result = 'Winner') => ({ name, year, result }) as never;

async function refusal(p: Promise<unknown> | (() => unknown)): Promise<ApiError> {
  try {
    await (typeof p === 'function' ? p() : p);
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error('expected a refusal');
}

describe('bggHonours', () => {
  it('reads a game’s own honours, or those of the edition it borrows from, or none', async () => {
    await db.db.insert(bggInfo).values([
      { bggId: 13, name: 'Catan', honours: [honour('Own', 1995)], fetchedAt: 1 },
      { bggId: 14, name: 'Catan 2', honours: [honour('Ignored', 2001)], honoursFrom: 13, fetchedAt: 1 },
      { bggId: 15, name: 'Orphan', honours: [honour('Ignored', 2001)], honoursFrom: 99, fetchedAt: 1 },
    ]);
    expect(await bggHonours(db.db, 13)).toEqual([honour('Own', 1995)]);
    expect(await bggHonours(db.db, 14)).toEqual([honour('Own', 1995)]);
    expect(await bggHonours(db.db, 15)).toEqual([]);
    expect(await bggHonours(db.db, 16)).toEqual([]);
  });
});

describe('checkedAwards, at its edges', () => {
  const ok = { name: 'A', year: 2000, result: 'Winner' };

  it('wants a list of at most MAX_OWN', async () => {
    const notList = await refusal(() => checkedAwards('x', [], 2026));
    expect(notList.status).toBe(400);
    expect(notList.message).toBe('awards must be a list');
    const exactly = Array.from({ length: MAX_OWN }, (_, i) => ({ name: `P${i}`, year: 2000, result: 'Winner' }));
    expect(checkedAwards(exactly, [], 2026)).toHaveLength(MAX_OWN);
    const tooMany = await refusal(() => checkedAwards([...exactly, ok], [], 2026));
    expect(tooMany.message).toBe(`A game keeps at most ${MAX_OWN} awards of your own`);
  });

  it('needs a name, a year and a result in each', async () => {
    const message = 'each award needs a name, a year and a result (Winner, Nominee, Finalist or Inductee)';
    for (const bad of [
      { year: 2000, result: 'Winner' },
      { name: 'A', result: 'Winner' },
      { name: 'A', year: 2000 },
      { name: 'A', year: '2000', result: 'Winner' },
      { name: 7, year: 2000, result: 'Winner' },
      { name: 'A', year: 2000, result: 'Champion' },
      'text',
      null,
    ]) {
      expect((await refusal(() => checkedAwards([bad], [], 2026))).message).toBe(message);
    }
  });

  it('takes a name of 1 to 200 characters, with no control characters', async () => {
    const message = 'an award has a name of 1 to 200 characters';
    expect(checkedAwards([{ ...ok, name: 'x'.repeat(200) }], [], 2026)[0]?.name).toHaveLength(200);
    expect((await refusal(() => checkedAwards([{ ...ok, name: 'x'.repeat(201) }], [], 2026))).message).toBe(message);
    expect((await refusal(() => checkedAwards([{ ...ok, name: '   ' }], [], 2026))).message).toBe(message);
    expect((await refusal(() => checkedAwards([{ ...ok, name: 'a\u0007b' }], [], 2026))).message).toBe(message);
  });

  it('takes a whole year from 1900 to next year, and says so', async () => {
    expect(checkedAwards([{ ...ok, year: 1900 }], [], 2026)[0]?.year).toBe(1900);
    expect(checkedAwards([{ ...ok, year: 2027 }], [], 2026)[0]?.year).toBe(2027);
    for (const year of [1899, 2028, 2000.5]) {
      expect((await refusal(() => checkedAwards([{ ...ok, year }], [], 2026))).message).toBe(
        'A: the year is a whole number from 1900 to 2027',
      );
    }
  });

  it('leaves out only the award and result a listed one has, whatever the other lists', () => {
    const listed = [{ name: 'Prize', year: 2000, result: 'Winner' }] as never;
    const sent = [
      { name: 'Prize', year: 2000, result: 'Winner' },
      { name: 'Prize', year: 2000, result: 'Nominee' },
      { name: 'Prize', year: 2001, result: 'Winner' },
      { name: 'Other', year: 2000, result: 'Winner' },
    ];
    expect(checkedAwards(sent, listed, 2026).map((a) => `${a.name} ${a.year} ${a.result}`)).toEqual([
      'Prize 2000 Nominee',
      'Prize 2001 Winner',
      'Other 2000 Winner',
    ]);
  });

  it('keeps the first of two repeats with the same weight', () => {
    const win = { name: 'Prize', year: 2000, result: 'Winner' };
    const induct = { name: 'Prize', year: 2000, result: 'Inductee' };
    expect(checkedAwards([win, induct], [], 2026)).toEqual([win]);
    expect(checkedAwards([induct, win], [], 2026)).toEqual([induct]);
    const fin = { name: 'Prize', year: 2000, result: 'Finalist' };
    const nom = { name: 'Prize', year: 2000, result: 'Nominee' };
    expect(checkedAwards([nom, fin], [], 2026)).toEqual([fin]);
  });
});

describe('awardStatements', () => {
  it('deletes the old ones, and inserts only when there is something to insert', () => {
    const calls: string[] = [];
    const chain = (name: string) => {
      const c: Record<string, unknown> = {};
      c.where = () => (calls.push(name), name);
      c.values = (v: unknown[]) => (calls.push(`${name}:${v.length}`), `${name}:${v.length}`);
      return c;
    };
    const fake = { delete: () => chain('delete'), insert: () => chain('insert') } as never;
    expect(awardStatements(fake, 13, [])).toEqual(['delete']);
    expect(awardStatements(fake, 13, [{ name: 'A', year: 2000, result: 'Winner' }])).toEqual(['delete', 'insert:1']);
  });
});

describe('findAwards, how it fails', () => {
  const make = (search: (wanted: unknown) => Promise<unknown>, now?: () => number) => ({
    db: () => Promise.resolve(db.db),
    search,
    ...(now ? { now } : {}),
  });

  it('asks with the honours a borrowed edition shows', async () => {
    await db.db.insert(bggInfo).values([
      { bggId: 13, name: 'Catan', honours: [honour('Own', 1995)], honoursFrom: 14, fetchedAt: 1 },
      { bggId: 14, name: 'Catan 2', honours: [honour('Borrowed', 1996)], fetchedAt: 1 },
    ]);
    const search = vi.fn(() => Promise.resolve({ awards: [] }));
    await findAwards(
      make(search, () => 0),
      'catan',
    );
    expect(search.mock.calls[0]).toMatchObject([{ known: [{ name: 'Borrowed', year: 1996 }] }, 120_000]);
    await db.db.update(bggInfo).set({ honoursFrom: 99 }).where(eq(bggInfo.bggId, 13));
    const none = vi.fn(() => Promise.resolve({ awards: [] }));
    await findAwards(make(none), 'catan');
    expect((none.mock.calls[0] as unknown[])[0]).toMatchObject({ known: [] });
  });

  it('asks with what the game own honours show when it borrows none', async () => {
    await db.db.insert(bggInfo).values({ bggId: 13, name: 'Catan', honours: [honour('Own', 1995)], fetchedAt: 1 });
    const search = vi.fn(() => Promise.resolve({ awards: [] }));
    await findAwards(make(search), 'catan');
    expect((search.mock.calls[0] as unknown[])[0]).toMatchObject({ known: [{ name: 'Own', year: 1995 }] });
  });

  it('reads the clock when none is given, for the latest year it accepts', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.UTC(2030, 5, 1));
      const report = {
        awards: [
          { name: 'This Year', year: 2030, result: 'Winner', url: 'https://example.com/a' },
          { name: 'Next Year', year: 2031, result: 'Winner', url: 'https://example.com/b' },
        ],
      };
      const found = await findAwards(
        make(() => Promise.resolve(report)),
        'catan',
      );
      expect(found.awards.map((a) => a.name)).toEqual(['This Year']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('answers a spent spend limit as its own refusal, with its cause', async () => {
    const spent = Object.assign(new Error('spent'), { errorCode: 'enforced_spend_limit_reached' });
    const err = await refusal(
      findAwards(
        make(() => Promise.reject(spent)),
        'catan',
      ),
    );
    expect(err.status).toBe(429);
    expect(err.extensions).toMatchObject({ code: 'SPEND_LIMIT' });
    expect(err.message).toBe('The Claude spend limit is reached: try again later');
    expect(err.cause).toBe(spent);
  });

  it('answers a timeout or an abort as a slow search, with its cause', async () => {
    for (const name of ['TimeoutError', 'AbortError', 'APIUserAbortError']) {
      const slow = Object.assign(new Error('late'), { name });
      const err = await refusal(
        findAwards(
          make(() => Promise.reject(slow)),
          'catan',
        ),
      );
      expect(err.status).toBe(504);
      expect(err.extensions).toMatchObject({ code: 'AWARDS_TIMEOUT' });
      expect(err.cause).toBe(slow);
    }
    const other = Object.assign(new Error('other'), { name: 'SomethingElse' });
    await expect(
      findAwards(
        make(() => Promise.reject(other)),
        'catan',
      ),
    ).rejects.toBe(other);
    // Only an error is slow: a thrown string with the same words is a fault.
    await expect(
      findAwards(
        make(() => rejectWith('TimeoutError')),
        'catan',
      ),
    ).rejects.toBe('TimeoutError');
  });
});
