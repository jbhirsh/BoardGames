// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { rulebooks } from '../../api/_db/schema';
import { publishRulebook } from '../../api/_lib/rulebookPublish';
import { findRulebook } from '../../api/_lib/rulebookSearch';
import { contentHash } from '../../api/_lib/blobFiles';
import { curated, seed } from './helpers/rows';
import { testDb, type TestDb } from './helpers/testDb';

// An Approve the function was killed in the middle of leaves the rulebook's row with no hash.

const bytes = new TextEncoder().encode('%PDF-1.7 rules');
const review = { game: 'wish', size: bytes.length, hash: contentHash(bytes) };
const row = { key: 'wish', gameId: 'wish', position: 0, inSite: true };

describe('a cut off rulebook approval', () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await testDb();
    await seed(db.db, { gameRows: [curated({ id: 'wish', name: 'Wish', status: 'wanted' })] });
  });
  afterEach(() => db.close());

  const deps = () => ({
    db: db.db,
    write: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    index: vi.fn(async (id: string) => {
      await db.db.update(rulebooks).set({ size: bytes.length, hash: review.hash }).where(eq(rulebooks.key, id));
    }),
  });
  const search = () => findRulebook({ db: db.db, search: vi.fn(() => Promise.resolve(null)) }, 'wish');

  it('can be searched for again, and approved over what was left', async () => {
    await db.db.insert(rulebooks).values(row);
    expect((await search()).line).toBe('Nothing found: no rulebook turned up.');
    const d = deps();
    expect(await publishRulebook(d, 'wish', review, bytes)).toEqual({
      ok: true,
      line: `Published: ${bytes.length} bytes, indexed`,
    });
    // The file left behind is written over.
    expect(d.write).toHaveBeenCalledWith('site/rules/wish.pdf', bytes, expect.objectContaining({ replace: true }));
    expect(await db.db.select().from(rulebooks)).toHaveLength(1);
  });

  it('leaves a finished rulebook alone: indexed, or uploaded by hand', async () => {
    await db.db.insert(rulebooks).values({ ...row, size: 1, hash: 'h' });
    expect(await search()).toEqual({
      found: false,
      line: 'No search: the game already has a rulebook.',
      candidates: [],
    });
    expect(await publishRulebook(deps(), 'wish', review, bytes)).toEqual({
      ok: false,
      line: 'Not published: the game already has a rulebook.',
    });
    await db.db.update(rulebooks).set({ hash: null, inSite: false }).where(eq(rulebooks.key, row.key));
    expect((await search()).line).toBe('No search: the game already has a rulebook.');
  });
});
