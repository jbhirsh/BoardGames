// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { MAX_CARD_CHARS } from '../../api/_resolvers/gameCards';
import { rulebooks } from '../../api/_db/schema';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { curated, seed as seedRows } from './helpers/rows';

/** `expect.arrayContaining` answers `any`; this hands the matcher over as `unknown`. */
const containing = (items: unknown[]): unknown => expect.arrayContaining(items);

// Drafted cards (#517) through the API: read, draft, approve, discard by
// owner only, JSON, per part.

const COLLECTION = seed.collection as CollectionGame[];
const AT = { sources: [{ book: 1, page: 2, quote: 'You score 1 point for every 3 coins' }] };
// Cards as the API keeps them: the part's shape, its fields in the order the shape has them.
const SETUP = {
  counts: [2, 3],
  levels: false,
  lines: [{ id: 's1', text: ['Deal ', { n: '5' }], counts: null, level: null, starts: false, ...AT }],
};
const SCORING = { rules: [{ id: 'r1', text: 'A coin is **1** point.', outcome: null, ...AT }] };
const NONE = { type: 'none', why: 'It has no score.', sources: [] };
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

  it('approves a part the game also has in code (#575)', async () => {
    await start();
    expect((await save('setup', json(SETUP), true, 'azul')).errors).toEqual([]);
    expect((await save('scoring', json(SCORING), true, '7-wonders')).errors).toEqual([]);
  });

  it('takes a card for a part that is only a rulebook tab', async () => {
    await start();
    const id = 'dungeon-crawler-carl-rpg-starter-set';
    await (
      await api.db()
    )
      .insert(rulebooks)
      .values({ key: 'dcc-appendix', gameId: id, slug: 'appendix', label: 'Appendix', position: 9 });
    const tab = { id, part: 'appendix', kind: 'setup', body: json(SETUP), approve: false };
    expect((await asOwner(SAVE_PART, tab)).errors).toEqual([]);
  });

  it('refuses to approve a Dominion setup card that would drop its Kingdom step, and saves it as a draft', async () => {
    await start();
    const refused = await save('setup', json(SETUP), true, 'dominion');
    expect([refused.status, codeOf(refused)]).toEqual([409, 'NEEDS_KINGDOM']);
    expect((await save('setup', json(SETUP), false, 'dominion')).errors).toEqual([]);
    const withStep = { ...SETUP, lines: [{ ...SETUP.lines[0]!, id: 'kingdom' }, ...SETUP.lines] };
    expect((await save('setup', json(withStep), true, 'dominion')).errors).toEqual([]);
    // Only the setup card holds that step.
    expect((await save('scoring', json(SCORING), true, 'dominion')).errors).toEqual([]);
    const intrigue = { id: 'dominion', part: 'intrigue', kind: 'setup', body: json(SETUP), approve: true };
    expect(codeOf(await asOwner(SAVE_PART, intrigue))).toBe('NEEDS_KINGDOM');
  });

  it('names each line with a sentence over the limits, in a saved card and a listed one, until it is shortened', async () => {
    await start();
    const id = 'dungeon-crawler-carl-rpg-starter-set';
    const saving = `mutation($id: String!, $kind: String!, $body: String!, $approve: Boolean!) {
      saveGameCard(id: $id, kind: $kind, body: $body, approve: $approve) { tooLong { line note } }
    }`;
    const listing = 'query($id: String!) { gameCards(id: $id) { tooLong { line note } } }';
    const rules = (text: string) => ({
      id,
      kind: 'scoring',
      body: json({ rules: [{ ...SCORING.rules[0]!, text }] }),
      approve: false,
    });
    const tooLong = [{ line: 'r1', note: '23 words, over 20' }];
    const saved = await asOwner(saving, rules(`A coin${' and a coin'.repeat(6)} is a point.`));
    expect(saved.data).toEqual({ saveGameCard: { tooLong } });
    expect((await asOwner(listing, { id })).data).toEqual({ gameCards: [{ tooLong }] });
    await asOwner(saving, rules('A coin is a point.'));
    expect((await asOwner(listing, { id })).data).toEqual({ gameCards: [{ tooLong: [] }] });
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
    const JSON_RULE = 'The card must be a JSON object of at most 80 000 characters.';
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
    const cards = [{ gameId: 'dungeon-crawler-carl-rpg-starter-set', kind: 'setup', body: json(SETUP) }];
    const res = await api.run(`query { approvedCards { gameId kind body } }`, {});
    expect(res.errors).toEqual([]);
    expect(res.data).toEqual({ approvedCards: cards });
    // A page built before approvedCards still asks for them with the games.
    const old = await api.run(`query { games { cards { gameId kind body } } }`, {});
    expect(old.errors).toEqual([]);
    expect(old.data).toEqual({ games: { cards } });
  });
});

// A game's cards for one of its parts (#575): a sub-game or a rulebook tab, by its slug.
const LIST_PART = `query($id: String!, $part: String) { gameCards(id: $id, part: $part) { part kind status body } }`;
const SAVE_PART = `mutation($id: String!, $kind: String!, $body: String!, $approve: Boolean!, $part: String) {
  saveGameCard(id: $id, kind: $kind, body: $body, approve: $approve, part: $part) { part kind status }
}`;
const DISCARD_PART = `mutation($id: String!, $kind: String!, $part: String) {
  discardGameCard(id: $id, kind: $kind, part: $part)
}`;
const HEARTS = { id: 'card-deck', part: 'hearts' };

describe('a game’s parts', () => {
  it('keeps a card for each part and kind apart from the game’s own and from the other parts', async () => {
    await start();
    await asOwner(SAVE_PART, { ...HEARTS, kind: 'setup', body: json(SETUP), approve: false });
    await asOwner(SAVE_PART, {
      id: 'card-deck',
      part: 'spades',
      kind: 'setup',
      body: json({ ...SETUP, counts: [4] }),
      approve: false,
    });
    await asOwner(SAVE_PART, { id: 'card-deck', kind: 'setup', body: json({ ...SETUP, counts: [5] }), approve: false });
    const of = async (part?: string) =>
      (await asOwner(LIST_PART, { id: 'card-deck', part })).data as {
        gameCards: { part: string; kind: string; body: string }[];
      };
    expect((await of('hearts')).gameCards).toEqual([
      { part: 'hearts', kind: 'setup', status: 'draft', body: json(SETUP) },
    ]);
    expect((await of('spades')).gameCards[0]!.body).toBe(json({ ...SETUP, counts: [4] }));
    expect((await of()).gameCards).toHaveLength(1);
    expect((await of()).gameCards[0]).toMatchObject({ part: '', body: json({ ...SETUP, counts: [5] }) });
  });

  it('replaces only the part saved, and discards only that part', async () => {
    await start();
    await asOwner(SAVE_PART, { ...HEARTS, kind: 'setup', body: json(SETUP), approve: false });
    const more = { ...SETUP, counts: [2, 3, 4] };
    await asOwner(SAVE_PART, { ...HEARTS, kind: 'setup', body: json(more), approve: true });
    await asOwner(SAVE_PART, { id: 'card-deck', kind: 'setup', body: json(SETUP), approve: false });
    const gone = await asOwner(DISCARD_PART, { ...HEARTS, kind: 'setup' });
    expect(gone.data).toEqual({ discardGameCard: true });
    const own = await asOwner(LIST_PART, { id: 'card-deck' });
    expect((own.data as { gameCards: unknown[] }).gameCards).toHaveLength(1);
    const hearts = await asOwner(LIST_PART, HEARTS);
    expect((hearts.data as { gameCards: unknown[] }).gameCards).toEqual([]);
  });

  it('refuses a part the game does not have', async () => {
    await start();
    const saved = await asOwner(SAVE_PART, {
      id: 'card-deck',
      part: 'no-such-part',
      kind: 'setup',
      body: json(SETUP),
      approve: false,
    });
    expect(codeOf(saved)).toBe('INVALID_CARD');
    expect(codeOf(await asOwner(LIST_PART, { id: 'card-deck', part: 'no-such-part' }))).toBe('INVALID_CARD');
    expect(codeOf(await asOwner(DISCARD_PART, { id: 'card-deck', part: 'no-such-part', kind: 'setup' }))).toBe(
      'INVALID_CARD',
    );
    // Another game's part is no part of this one.
    expect(codeOf(await asOwner(LIST_PART, { id: 'card-deck', part: 'cities-and-knights' }))).toBe('INVALID_CARD');
  });

  it('answers an approved part’s card to everyone under the game, a dot and the part', async () => {
    await start();
    await asOwner(SAVE_PART, { ...HEARTS, kind: 'setup', body: json(SETUP), approve: true });
    await asOwner(SAVE_PART, { id: 'card-deck', kind: 'setup', body: json(SETUP), approve: true });
    const res = await api.run(`query { games { cards { gameId kind } } }`, {});
    expect(res.errors).toEqual([]);
    const ids = (res.data as { games: { cards: { gameId: string }[] } }).games.cards.map((c) => c.gameId).toSorted();
    expect(ids).toEqual(['card-deck', 'card-deck.hearts']);
  });

  it('keeps a part’s pick link, and refuses a segment that is neither text, a number nor a pick', async () => {
    await start();
    const withPick = { ...SETUP, lines: [{ ...SETUP.lines[0]!, text: [{ pick: 'Pick a player' }, ' to go first.'] }] };
    expect(
      (await asOwner(SAVE_PART, { ...HEARTS, kind: 'setup', body: json(withPick), approve: false })).errors,
    ).toEqual([]);
    const bad = { ...SETUP, lines: [{ ...SETUP.lines[0]!, text: [{ other: 'x' }] }] };
    expect(codeOf(await asOwner(SAVE_PART, { ...HEARTS, kind: 'setup', body: json(bad), approve: false }))).toBe(
      'INVALID_CARD',
    );
  });
});
