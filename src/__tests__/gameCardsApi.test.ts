// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { MAX_CARD_CHARS } from '../../api/_resolvers/gameCards';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { curated, seed as seedRows } from './helpers/rows';

/** `expect.arrayContaining` answers `any`; this hands the matcher over as `unknown`. */
const containing = (items: unknown[]): unknown => expect.arrayContaining(items);

// A game's cards drafted from its rulebook (#517), through the whole API:
// read, saved as a draft or approved, and discarded by the owner alone, as
// JSON, one part at a time.

const COLLECTION = seed.collection as CollectionGame[];
const AT = { book: 1, page: 2, quote: 'You score 1 point for every 3 coins' };
// Cards as the API keeps them: the part's shape, its fields in the order the shape has them.
const SETUP = {
  counts: [2, 3],
  levels: false,
  lines: [{ id: 's1', text: ['Deal ', { n: '5' }], counts: null, level: null, starts: false, ...AT }],
};
const SCORING = { rules: [{ id: 'r1', text: 'A coin is **1** point.', end: false, ...AT }] };
const NONE = { type: 'none', why: 'It has no score.', source: null };
const json = (card: object) => JSON.stringify(card);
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
const save = (kind: string, body: string, approve = false, id = 'dungeon-crawler-carl-rpg-starter-set') =>
  asOwner(SAVE, { id, kind, body, approve });

describe('saveGameCard and gameCards', () => {
  it('saves a draft, shows it back, and replaces it when saved again as approved', async () => {
    await start();
    expect((await asOwner(LIST, { id: 'dungeon-crawler-carl-rpg-starter-set' })).data).toEqual({ gameCards: [] });
    const draft = await save('setup', json(SETUP));
    expect(draft.errors).toEqual([]);
    expect(draft.data).toMatchObject({ saveGameCard: { kind: 'setup', status: 'draft', body: json(SETUP) } });
    const more = { ...SETUP, counts: [2, 3, 4] };
    const approved = await save('setup', json(more), true);
    expect(approved.data).toMatchObject({ saveGameCard: { status: 'approved', body: json(more) } });
    await save('calculator', json(NONE));
    const list = await asOwner(LIST, { id: 'dungeon-crawler-carl-rpg-starter-set' });
    expect(list.data).toMatchObject({
      gameCards: containing([
        expect.objectContaining({ kind: 'setup', status: 'approved', body: json({ ...SETUP, counts: [2, 3, 4] }) }),
        expect.objectContaining({ kind: 'calculator', status: 'draft' }),
      ]),
    });
    expect((list.data as { gameCards: unknown[] }).gameCards).toHaveLength(2);
  });

  it('refuses to approve a part the game has written in code, and still saves it as a draft', async () => {
    await start();
    // Azul has its setup card in code, 7 Wonders its Scoring Rules and Score Calculator.
    const refused = await save('setup', json(SETUP), true, 'azul');
    expect([refused.status, codeOf(refused)]).toEqual([409, 'CODE_CARD']);
    expect((await save('setup', json(SETUP), false, 'azul')).errors).toEqual([]);
    expect(codeOf(await save('calculator', json(NONE), true, '7-wonders'))).toBe('CODE_CARD');
    expect(codeOf(await save('scoring', json(SCORING), true, '7-wonders'))).toBe('CODE_CARD');
    // A part the code lacks for the game is free: Azul has no pad in code.
    expect((await save('scoring', json(SCORING), true, 'azul')).errors).toEqual([]);
  });

  it('stamps the time of the save from the API’s clock', async () => {
    await start();
    const res = await save('scoring', json(SCORING));
    expect(res.data).toMatchObject({ saveGameCard: { updatedAt: 5000 } });
  });

  it('refuses a kind no part has, and a body that is not a JSON object within the limit', async () => {
    await start();
    expect(codeOf(await save('lore', '{}'))).toBe('INVALID_CARD');
    for (const body of ['nope', '[1]', '3', 'null', `{"a":"${'x'.repeat(MAX_CARD_CHARS)}"}`]) {
      const res = await save('setup', body);
      expect([res.status, codeOf(res)]).toEqual([400, 'INVALID_CARD']);
    }
    // Within the limit, a body still has to be the part's card.
    const edge = `{"a":"${'x'.repeat(MAX_CARD_CHARS - 8)}"}`;
    expect(edge).toHaveLength(MAX_CARD_CHARS);
    expect(codeOf(await save('setup', edge))).toBe('INVALID_CARD');
  });

  it('says the JSON rule for text that is too long or no object, and the part’s own rule for an object that fits', async () => {
    await start();
    const message = async (body: string) => (await save('setup', body)).errors[0]?.message;
    const JSON_RULE = 'The card must be a JSON object of at most 30 000 characters.';
    const wrapped = (n: number) => `{"a":"${'x'.repeat(n - 8)}"}`;
    for (const body of ['nope', '[1]', '3', '"text"', 'null', wrapped(MAX_CARD_CHARS + 1)])
      expect(await message(body), body.slice(0, 20)).toBe(JSON_RULE);
    // Exactly the limit is a JSON object: it is the part's shape that it fails.
    const fits = await message(wrapped(MAX_CARD_CHARS));
    expect(fits).toMatch(/is not a setup card/);
    expect(fits).not.toBe(JSON_RULE);
  });

  it('works for a wishlist game, and refuses an unknown one and a bad id', async () => {
    await start();
    expect((await save('setup', json(SETUP), false, 'seti')).errors).toEqual([]);
    expect((await save('setup', json(SETUP), false, 'no-such')).status).toBe(404);
    expect((await save('setup', json(SETUP), false, 'Not A Slug')).status).toBe(400);
  });

  it('is the owner’s alone, and sent as JSON', async () => {
    await start();
    const stranger = await api.run(SAVE, {
      id: 'dungeon-crawler-carl-rpg-starter-set',
      kind: 'setup',
      body: json(SETUP),
      approve: false,
    });
    expect([stranger.status, codeOf(stranger)]).toEqual([403, 'FORBIDDEN']);
    const read = await api.run(LIST, { id: 'dungeon-crawler-carl-rpg-starter-set' });
    expect([read.status, codeOf(read)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(
      LIST,
      { id: 'dungeon-crawler-carl-rpg-starter-set' },
      { cookie: OWNER_COOKIE, contentType: 'text/plain' },
    );
    expect(form.status).toBe(415);
  });
});

describe('discardGameCard', () => {
  it('deletes only the part named', async () => {
    await start();
    await save('setup', json(SETUP));
    await save('scoring', json(SCORING));
    expect((await asOwner(DISCARD, { id: 'dungeon-crawler-carl-rpg-starter-set', kind: 'setup' })).data).toEqual({
      discardGameCard: true,
    });
    const list = await asOwner(LIST, { id: 'dungeon-crawler-carl-rpg-starter-set' });
    expect((list.data as { gameCards: { kind: string }[] }).gameCards.map((c) => c.kind)).toEqual(['scoring']);
  });

  it('refuses a kind no part has, and is the owner’s alone', async () => {
    await start();
    expect(codeOf(await asOwner(DISCARD, { id: 'dungeon-crawler-carl-rpg-starter-set', kind: 'lore' }))).toBe(
      'INVALID_CARD',
    );
    const stranger = await api.run(DISCARD, { id: 'dungeon-crawler-carl-rpg-starter-set', kind: 'setup' });
    expect(codeOf(stranger)).toBe('FORBIDDEN');
  });
});

describe('the games answer', () => {
  it('carries the approved cards to everyone and never a draft', async () => {
    await start();
    await save('setup', json(SETUP), true);
    await save('scoring', json(SCORING), false);
    const res = await api.run(`query { games { cards { gameId kind body } } }`, {});
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({
      games: { cards: [{ gameId: 'dungeon-crawler-carl-rpg-starter-set', kind: 'setup', body: json(SETUP) }] },
    });
  });
});
