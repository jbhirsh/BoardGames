// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { like } from 'drizzle-orm';
import { scorePictures } from '../api/_db/schema.ts';
import { testDb, type TestDb } from '../src/__tests__/helpers/testDb';
import { SCORE_PICTURES } from '../test-fixtures/scorePictures';
import { fillPictures, run } from './score-pictures.ts';

const svg = (inside = '') => `<svg xmlns="http://www.w3.org/2000/svg">${inside}</svg>`;
const picture = (name: string, image = svg(), dark: string | null = null) => ({ name, image, dark, framed: false });

let test: TestDb;
beforeEach(async () => {
  test = await testDb();
});
afterEach(() => test.close());
const saved = () => test.db.select().from(scorePictures);

describe('filling the picture library', () => {
  it('adds what is missing, and nothing the second time', async () => {
    expect(await fillPictures(test.db, [picture('a')])).toEqual({ added: ['a'], replaced: [], kept: [] });
    expect(await fillPictures(test.db, [picture('a'), picture('b')])).toEqual({ added: ['b'], replaced: [], kept: [] });
    expect(await fillPictures(test.db, [picture('a'), picture('b')])).toEqual({ added: [], replaced: [], kept: [] });
  });

  it.each([
    ['its picture', picture('a', svg('<g/>'))],
    ['its dark one', picture('a', svg(), svg('<g/>'))],
    ['its border', { ...picture('a'), framed: true }],
  ])('names one that differs in %s, and takes the file’s only when told to', async (_, mine) => {
    await fillPictures(test.db, [mine, picture('mine alone')]);
    expect(await fillPictures(test.db, [picture('a')])).toEqual({ added: [], replaced: [], kept: ['a'] });
    expect(await saved()).toContainEqual(mine);
    expect(await fillPictures(test.db, [picture('a')], true)).toEqual({ added: [], replaced: ['a'], kept: [] });
    expect(await saved()).toEqual([picture('a'), picture('mine alone')]);
  });

  it('saves nothing when one isn’t safe, its dark one included', async () => {
    const bad = svg('<script/>');
    const all = [picture('a'), picture('b', bad), picture('c', svg(), bad)];
    await expect(fillPictures(test.db, all)).rejects.toThrow('not safe to save, so nothing was: b, c');
    expect(await saved()).toEqual([]);
  });

  it('runs from the command line, on the database named', async () => {
    const env = { DEV_DB_PATH: test.path };
    expect(await run(env, [])).toBe(`score-pictures: ${SCORE_PICTURES.length} added and 0 replaced in DEV_DB_PATH.`);
    const [first] = SCORE_PICTURES;
    await test.db.update(scorePictures).set({ image: svg() }).where(like(scorePictures.name, '%'));
    expect(await run(env, [])).toContain(`(--replace takes it): ${first!.name}, `);
    expect(await run(env, ['--replace'])).toBe(
      `score-pictures: 0 added and ${SCORE_PICTURES.length} replaced in DEV_DB_PATH.`,
    );
    await expect(run(env, ['preview', 'production'])).rejects.toThrow('usage');
  });
});
