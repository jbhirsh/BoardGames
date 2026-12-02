// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { toolIdeas } from '../../api/_db/schema';
import { dismissIdea, liveIdeas, saveIdeas, seenNames } from '../../api/_db/toolIdeasStore';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { curated, seed as seedRows } from './helpers/rows';

// The tools Claude suggested for a collection game (#391), through the whole
// API: read and dismissed by the owner alone, as JSON, on a collection game;
// the store the run's tools job saves them with.

const COLLECTION = seed.collection as CollectionGame[];
const LIST = `query($id: String!) { toolIdeas(id: $id) { id name does how possible why } }`;
const DISMISS = `mutation($id: String!, $ideaId: Int!) { dismissToolIdea(id: $id, ideaId: $ideaId) }`;

const idea = (name: string, possible: 'yes' | 'partly' = 'yes') => ({
  name,
  does: `${name} does something.`,
  how: 'Somehow.',
  possible,
  why: 'It helps.',
});

let api: TestApi;
afterEach(() => api.close());

/** The API with the collection imported and the wishlist's SETI, Azul holding two ideas. */
async function withIdeas() {
  api = testApi();
  const db = await api.db();
  await importCollection(db, COLLECTION);
  await seedRows(db, { gameRows: [curated()] });
  await saveIdeas(db, 'azul', [idea('Tracker'), idea('Timer', 'partly')], 100);
  return db;
}
const asOwner = (query: string, variables: Record<string, unknown>) =>
  api.run(query, variables, { cookie: OWNER_COOKIE });
const codeOf = (res: Awaited<ReturnType<TestApi['run']>>) => res.errors[0]?.extensions?.code;

describe('Query.toolIdeas', () => {
  it('lists the game’s ideas in the order they were saved', async () => {
    await withIdeas();
    const res = await asOwner(LIST, { id: 'azul' });
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({
      toolIdeas: [
        { id: 1, ...idea('Tracker') },
        { id: 2, ...idea('Timer', 'partly') },
      ],
    });
  });

  it('is empty for a game with none, and refused for a game off the shelf, an unknown one and a bad id', async () => {
    await withIdeas();
    expect((await asOwner(LIST, { id: 'catan' })).data).toEqual({ toolIdeas: [] });
    const wishlist = await asOwner(LIST, { id: 'seti' });
    expect([wishlist.status, codeOf(wishlist)]).toEqual([409, 'NOT_IN_COLLECTION']);
    expect((await asOwner(LIST, { id: 'no-such' })).status).toBe(404);
    expect((await asOwner(LIST, { id: 'Not A Slug' })).status).toBe(400);
  });

  it('is the owner’s alone, and sent as JSON', async () => {
    await withIdeas();
    const stranger = await api.run(LIST, { id: 'azul' });
    expect([stranger.status, codeOf(stranger)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(LIST, { id: 'azul' }, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
    expect(form.status).toBe(415);
  });
});

describe('Mutation.dismissToolIdea', () => {
  it('hides the idea for good, keeping its name so no run suggests it again', async () => {
    const db = await withIdeas();
    expect((await asOwner(DISMISS, { id: 'azul', ideaId: 1 })).data).toEqual({ dismissToolIdea: true });
    expect((await asOwner(LIST, { id: 'azul' })).data).toEqual({ toolIdeas: [{ id: 2, ...idea('Timer', 'partly') }] });
    expect(await seenNames(db, 'azul')).toEqual(['Tracker', 'Timer']);
    expect((await db.select().from(toolIdeas)).map((r) => [r.id, r.dismissed])).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it('is refused for an idea the game does not have, another game’s included, changing nothing', async () => {
    const db = await withIdeas();
    await saveIdeas(db, 'catan', [idea('Catan tool')], 100);
    for (const ideaId of [99, 3]) {
      const res = await asOwner(DISMISS, { id: 'azul', ideaId });
      expect([res.status, codeOf(res)]).toEqual([404, 'NO_SUCH_IDEA']);
    }
    expect((await liveIdeas(db, 'catan')).map((i) => i.name)).toEqual(['Catan tool']);
    expect((await liveIdeas(db, 'azul')).length).toBe(2);
  });

  it('is the owner’s alone, as JSON, and only for a collection game', async () => {
    const db = await withIdeas();
    const stranger = await api.run(DISMISS, { id: 'azul', ideaId: 1 });
    expect([stranger.status, codeOf(stranger)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(DISMISS, { id: 'azul', ideaId: 1 }, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
    expect(form.status).toBe(415);
    expect(codeOf(await asOwner(DISMISS, { id: 'seti', ideaId: 1 }))).toBe('NOT_IN_COLLECTION');
    expect((await liveIdeas(db, 'azul')).length).toBe(2);
  });
});

describe('the store', () => {
  it('saves each idea only while its game is on Coming Soon or the shelf, and counts what it saved', async () => {
    const db = await withIdeas();
    expect(await saveIdeas(db, 'seti', [idea('Nope')], 1)).toBe(0);
    expect(await saveIdeas(db, 'azul', [], 1)).toBe(0);
    expect(await saveIdeas(db, 'azul', [idea('A'), idea('B')], 7)).toBe(2);
    expect((await db.select().from(toolIdeas)).slice(-2).map((r) => [r.name, r.createdAt, r.dismissed])).toEqual([
      ['A', 7, false],
      ['B', 7, false],
    ]);
  });

  it('dismisses nothing for an unknown idea', async () => {
    const db = await withIdeas();
    expect(await dismissIdea(db, 'azul', 42)).toBe(false);
  });
});
