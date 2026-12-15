// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { MAX_CARD_CHARS } from '../../api/_resolvers/gameCards';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { curated, seed as seedRows } from './helpers/rows';

// A game's cards drafted from its rulebook (#517), through the whole API:
// read, saved as a draft or approved, and discarded by the owner alone, as
// JSON, one part at a time.

const COLLECTION = seed.collection as CollectionGame[];
const LIST = `query($id: String!) { gameCards(id: $id) { kind status body updatedAt } }`;
const SAVE = `mutation($id: String!, $kind: String!, $body: String!, $approve: Boolean!) {
  saveGameCard(id: $id, kind: $kind, body: $body, approve: $approve) { kind status body updatedAt }
}`;
const DISCARD = `mutation($id: String!, $kind: String!) { discardGameCard(id: $id, kind: $kind) }`;

let api: TestApi;
afterEach(() => api.close());

async function start() {
  api = testApi();
  const db = await api.db();
  await importCollection(db, COLLECTION);
  await seedRows(db, { gameRows: [curated()] });
}
const asOwner = (query: string, variables: Record<string, unknown>) =>
  api.run(query, variables, { cookie: OWNER_COOKIE });
const codeOf = (res: Awaited<ReturnType<TestApi['run']>>) => res.errors[0]?.extensions?.code;
const save = (kind: string, body: string, approve = false, id = 'azul') => asOwner(SAVE, { id, kind, body, approve });

describe('saveGameCard and gameCards', () => {
  it('saves a draft, shows it back, and replaces it when saved again as approved', async () => {
    await start();
    expect((await asOwner(LIST, { id: 'azul' })).data).toEqual({ gameCards: [] });
    const draft = await save('setup', '{"lines":[1]}');
    expect(draft.errors).toEqual([]);
    expect(draft.data).toMatchObject({ saveGameCard: { kind: 'setup', status: 'draft', body: '{"lines":[1]}' } });
    const approved = await save('setup', '{"lines":[2]}', true);
    expect(approved.data).toMatchObject({ saveGameCard: { status: 'approved', body: '{"lines":[2]}' } });
    await save('calculator', '{"type":"none"}');
    const list = await asOwner(LIST, { id: 'azul' });
    expect(list.data).toMatchObject({
      gameCards: expect.arrayContaining([
        expect.objectContaining({ kind: 'setup', status: 'approved', body: '{"lines":[2]}' }),
        expect.objectContaining({ kind: 'calculator', status: 'draft' }),
      ]),
    });
    expect((list.data as { gameCards: unknown[] }).gameCards).toHaveLength(2);
  });

  it('stamps the time of the save from the API’s clock', async () => {
    await start();
    const res = await save('scoring', '{}');
    expect(res.data).toMatchObject({ saveGameCard: { updatedAt: 5000 } });
  });

  it('refuses a kind no part has, and a body that is not a JSON object within the limit', async () => {
    await start();
    expect(codeOf(await save('lore', '{}'))).toBe('INVALID_CARD');
    for (const body of ['nope', '[1]', '3', 'null', `{"a":"${'x'.repeat(MAX_CARD_CHARS)}"}`]) {
      const res = await save('setup', body);
      expect([res.status, codeOf(res)]).toEqual([400, 'INVALID_CARD']);
    }
    const edge = `{"a":"${'x'.repeat(MAX_CARD_CHARS - 8)}"}`;
    expect(edge).toHaveLength(MAX_CARD_CHARS);
    expect((await save('setup', edge)).errors).toEqual([]);
  });

  it('works for a wishlist game, and refuses an unknown one and a bad id', async () => {
    await start();
    expect((await save('setup', '{}', false, 'seti')).errors).toEqual([]);
    expect((await save('setup', '{}', false, 'no-such')).status).toBe(404);
    expect((await save('setup', '{}', false, 'Not A Slug')).status).toBe(400);
  });

  it('is the owner’s alone, and sent as JSON', async () => {
    await start();
    const stranger = await api.run(SAVE, { id: 'azul', kind: 'setup', body: '{}', approve: false });
    expect([stranger.status, codeOf(stranger)]).toEqual([403, 'FORBIDDEN']);
    const read = await api.run(LIST, { id: 'azul' });
    expect([read.status, codeOf(read)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(LIST, { id: 'azul' }, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
    expect(form.status).toBe(415);
  });
});

describe('discardGameCard', () => {
  it('deletes only the part named', async () => {
    await start();
    await save('setup', '{}');
    await save('scoring', '{}');
    expect((await asOwner(DISCARD, { id: 'azul', kind: 'setup' })).data).toEqual({ discardGameCard: true });
    const list = await asOwner(LIST, { id: 'azul' });
    expect((list.data as { gameCards: { kind: string }[] }).gameCards.map((c) => c.kind)).toEqual(['scoring']);
  });

  it('refuses a kind no part has, and is the owner’s alone', async () => {
    await start();
    expect(codeOf(await asOwner(DISCARD, { id: 'azul', kind: 'lore' }))).toBe('INVALID_CARD');
    const stranger = await api.run(DISCARD, { id: 'azul', kind: 'setup' });
    expect(codeOf(stranger)).toBe('FORBIDDEN');
  });
});

describe('the games answer', () => {
  it('carries the approved cards to everyone and never a draft', async () => {
    await start();
    await save('setup', '{"steps":[]}', true);
    await save('scoring', '{"lines":[]}', false);
    const res = await api.run(`query { games { cards { gameId kind body } } }`, {});
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({ games: { cards: [{ gameId: 'azul', kind: 'setup', body: '{"steps":[]}' }] } });
  });
});
