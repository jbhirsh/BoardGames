// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { games, rulebookText, writeUpDrafts } from '../../api/_db/schema';
import type { DraftReply, WriteUpSource } from '../../api/_lib/writeUp';
import { OWNER_COOKIE, testApi, type GqlError, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { ApiError } from '../../api/_resolvers/errors';
import { removeGame } from '../../api/_resolvers/removal';
import { discardWriteUp, draftWriteUp, publishWriteUp, writeUpDraft } from '../../api/_resolvers/writeUps';
import { meanwhile } from './helpers/meanwhile';
import { curated, seed as seedRows } from './helpers/rows';

// Drafted write-ups (#391) through the API: owner-only, JSON, from
// rulebooks and description, stored apart.

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }));
vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  captureMessage: sentry.captureMessage,
}));

const COLLECTION = seed.collection as CollectionGame[];
const ARRIVING = COLLECTION.find((g) => g.status === 'ARRIVING')!;

const DRAFT = `query($id: String!) { writeUpDraft(id: $id) { gameId createdAt sections { heading body unsourced } } }`;
const MAKE = `mutation($id: String!) { draftWriteUp(id: $id) { gameId createdAt short shortNote sections { heading body unsourced } } }`;
const PUBLISH = `mutation($id: String!, $sections: [SectionInput!]!) { publishWriteUp(id: $id, sections: $sections) { heading body } }`;
const DISCARD = `mutation($id: String!) { discardWriteUp(id: $id) }`;
const GAMES = `{ games { collection { id detail { heading body } } } }`;

const SECTIONS = [
  { heading: 'The Draft', body: 'Take every tile of one colour from a factory, in 2018 style.' },
  { heading: 'The Wall', body: 'Fill your rows before the round ends.' },
];
const answer = (sections: unknown = SECTIONS): DraftReply => ({
  text: JSON.stringify({ sections }),
  stop: 'end_turn',
  refusal: null,
});

let api: TestApi;
afterEach(async () => {
  sentry.captureMessage.mockClear();
  await api.close();
});

/** The API with the collection imported, the wishlist's SETI, Azul's rulebook text, and `draft` as the model. */
async function withCollection(
  draft = vi.fn<(source: WriteUpSource, timeoutMs: number) => Promise<DraftReply>>(() => Promise.resolve(answer())),
) {
  api = testApi((base) => ({ writeUp: { ...base.writeUp, draft } }));
  const db = await api.db();
  await importCollection(db, COLLECTION);
  await seedRows(db, { gameRows: [curated()] });
  await db.insert(rulebookText).values({ key: 'azul', text: '[Page 1]\nAzul: draft tiles from the factories.' });
  return draft;
}

const asOwner = (query: string, variables: Record<string, unknown>) =>
  api.run(query, variables, { cookie: OWNER_COOKIE });
const codeOf = (res: Awaited<ReturnType<TestApi['run']>>) => res.errors[0]?.extensions?.code;

describe('draftWriteUp', () => {
  it('sends the game, its rulebook text and its description to the model, and saves and answers the draft', async () => {
    const draft = await withCollection();
    const res = await asOwner(MAKE, { id: 'azul' });
    expect(res.errors).toEqual([]);
    const azul = COLLECTION.find((g) => g.id === 'azul')!;
    expect(draft).toHaveBeenCalledTimes(1);
    const [source, ms] = draft.mock.calls[0];
    expect(source).toEqual({
      name: 'Azul',
      players: azul.players,
      dur: azul.dur,
      description: azul.description,
      rulebooks: ['[Page 1]\nAzul: draft tiles from the factories.'],
    });
    expect(ms).toBeGreaterThan(30_000);
    const saved = {
      gameId: 'azul',
      createdAt: 5000,
      sections: [
        { ...SECTIONS[0], unsourced: ['2018'] },
        { ...SECTIONS[1], unsourced: [] },
      ],
    };
    // The one-line description is not stored: the saved draft carries only the sections.
    expect(res.data).toEqual({
      draftWriteUp: { ...saved, short: null, shortNote: 'Claude gave no one-line description' },
    });
    expect((await asOwner(DRAFT, { id: 'azul' })).data).toEqual({ writeUpDraft: saved });
  });

  it("leaves out the rulebooks of a game inside the game: only the game's own are sent", async () => {
    const draft = await withCollection();
    await (await api.db()).insert(rulebookText).values([
      { key: 'catan', text: 'Catan base rules.' },
      { key: 'catan.cities-and-knights', text: 'Cities and Knights rules.' },
    ]);
    const res = await asOwner(MAKE, { id: 'catan' });
    expect(res.errors).toEqual([]);
    expect(draft.mock.calls[0][0].rulebooks).toEqual(['Catan base rules.']);
  });

  it('answers the one-line description Claude wrote with the draft', async () => {
    const line = 'Draft coloured tiles from factories to build a palace wall, row by row.';
    const draft = await withCollection(
      vi.fn(() => Promise.resolve({ ...answer(), text: JSON.stringify({ short: line, sections: SECTIONS }) })),
    );
    const res = await asOwner(MAKE, { id: 'azul' });
    expect(res.errors).toEqual([]);
    expect(res.data).toMatchObject({ draftWriteUp: { short: line, shortNote: null } });
    expect(draft).toHaveBeenCalledTimes(1);
  });

  it('drafts a game on its way from its description alone, and replaces an earlier draft', async () => {
    const draft = await withCollection();
    await asOwner(MAKE, { id: ARRIVING.id });
    draft.mockResolvedValueOnce(answer([{ heading: 'Again', body: 'A second go.' }]));
    await asOwner(MAKE, { id: ARRIVING.id });
    expect(draft.mock.calls[0][0].rulebooks).toEqual([]);
    expect(draft.mock.calls[0][0].description).toBe(ARRIVING.description);
    const rows = await (await api.db()).select().from(writeUpDrafts);
    expect(rows.map((r) => [r.gameId, r.sections])).toEqual([
      [ARRIVING.id, [{ heading: 'Again', body: 'A second go.' }]],
    ]);
  });

  it('is refused, without asking the model, for a game with neither a rulebook nor a description', async () => {
    const draft = await withCollection();
    await (await api.db()).update(games).set({ description: ' ' }).where(eq(games.id, ARRIVING.id));
    const res = await asOwner(MAKE, { id: ARRIVING.id });
    expect(codeOf(res)).toBe('NO_SOURCES');
    expect(res.errors[0].message).toContain('neither a rulebook nor a description');
    expect(draft).not.toHaveBeenCalled();
  });

  it('is refused when the spend cap is reached', async () => {
    await withCollection(
      vi.fn(() => {
        return Promise.reject(Object.assign(new Error('spent'), { status: 400, type: 'billing_error' }));
      }),
    );
    const res = await asOwner(MAKE, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([429, 'SPEND_LIMIT']);
  });

  it('is refused when the model takes too long', async () => {
    await withCollection(
      vi.fn(() => {
        return Promise.reject(Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' }));
      }),
    );
    const res = await asOwner(MAKE, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([504, 'MODEL_TIMEOUT']);
  });

  it('is refused when the model declines, and saves nothing', async () => {
    await withCollection(vi.fn(() => Promise.resolve({ text: '', stop: 'refusal', refusal: 'cyber' })));
    const res = await asOwner(MAKE, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([502, 'MODEL_REFUSED']);
    expect(await (await api.db()).select().from(writeUpDrafts)).toEqual([]);
  });

  it('is refused when the answer is cut off or no write-up', async () => {
    const draft = await withCollection(vi.fn(() => Promise.resolve({ ...answer(), stop: 'max_tokens' })));
    expect(codeOf(await asOwner(MAKE, { id: 'azul' }))).toBe('DRAFT_UNUSABLE');
    draft.mockResolvedValue(answer([]));
    const res = await asOwner(MAKE, { id: 'azul' });
    expect(codeOf(res)).toBe('DRAFT_UNUSABLE');
    expect(res.errors[0].message).toContain('a write-up has 1 to 5 sections');
  });

  it('tries once more at once when Anthropic fails for a moment, and no more', async () => {
    const overloaded = () => Object.assign(new Error('overloaded'), { status: 529 });
    const draft = await withCollection();
    draft.mockRejectedValueOnce(overloaded());
    expect((await asOwner(MAKE, { id: 'azul' })).errors).toEqual([]);
    draft.mockRejectedValueOnce(overloaded()).mockRejectedValueOnce(overloaded());
    const res = await asOwner(MAKE, { id: 'azul' });
    expect(res.status).toBe(500);
    expect(draft).toHaveBeenCalledTimes(4);
  });

  it('gives the retry only what is left of the one budget', async () => {
    let clock = 1000;
    const draft = vi.fn<(source: WriteUpSource, timeoutMs: number) => Promise<DraftReply>>(() =>
      Promise.resolve(answer()),
    );
    // The first try fails for a moment after 7 s of the 20 s budget.
    draft.mockImplementationOnce(() => {
      clock += 7000;
      return Promise.reject(Object.assign(new Error('overloaded'), { status: 529 }));
    });
    api = testApi((base) => ({ writeUp: { ...base.writeUp, draft, now: () => clock, budgetMs: 20_000 } }));
    const db = await api.db();
    await importCollection(db, COLLECTION);
    await db.insert(rulebookText).values({ key: 'azul', text: 'Azul rules.' });
    expect((await asOwner(MAKE, { id: 'azul' })).errors).toEqual([]);
    const [[, first], [, second]] = draft.mock.calls;
    expect([first, second]).toEqual([20_000, 13_000]);
    expect(second).toBeLessThan(first);
  });

  it('saves nothing, and says so, when the game is taken off the collection while Claude drafts', async () => {
    const draft = await withCollection();
    draft.mockImplementationOnce(async () => {
      await (await api.db()).update(games).set({ status: 'removed' }).where(eq(games.id, 'azul'));
      return answer();
    });
    const res = await asOwner(MAKE, { id: 'azul' });
    expect([res.status, res.errors[0]?.message]).toEqual([409, 'Azul was moved just now: look again']);
    expect(await (await api.db()).select().from(writeUpDrafts)).toEqual([]);
  });

  it('saves nothing, and breaks no foreign key, when Remove deletes the game just as the draft is written', async () => {
    await withCollection();
    const db = await api.db();
    const removing = meanwhile(db, 'insert', () => removeGame({ db: () => Promise.resolve(db) }, 'azul'));
    const res = await draftWriteUp({ ...api.deps.writeUp, db: () => Promise.resolve(removing) }, 'azul').catch(
      (err: unknown) => err,
    );
    expect(res).toBeInstanceOf(ApiError);
    expect([(res as ApiError).status, (res as ApiError).message]).toEqual([409, 'Azul was moved just now: look again']);
    expect(await db.select().from(writeUpDrafts)).toEqual([]);
    expect(await db.select().from(games).where(eq(games.id, 'azul'))).toEqual([]);
  });

  it('refuses a draft holding a link, an address or an @name, and saves nothing', async () => {
    await withCollection(
      vi.fn(() =>
        Promise.resolve(answer([{ heading: 'Buy', body: 'Order it at shop.example.com, or ask @publisher.' }])),
      ),
    );
    const res = await asOwner(MAKE, { id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([502, 'DRAFT_UNUSABLE']);
    expect(res.errors[0].message).toContain('holds a link, an address or an @name');
    expect(await (await api.db()).select().from(writeUpDrafts)).toEqual([]);
  });
});

describe('every write-up operation', () => {
  const each = [
    ['writeUpDraft', DRAFT, {}],
    ['draftWriteUp', MAKE, {}],
    ['publishWriteUp', PUBLISH, { sections: SECTIONS }],
    ['discardWriteUp', DISCARD, {}],
  ] as const;

  it.each(each)('%s is the owner’s alone, and only as JSON', async (_, query, more) => {
    const draft = await withCollection();
    const anyone = await api.run(query, { id: 'azul', ...more });
    expect([anyone.status, codeOf(anyone)]).toEqual([403, 'FORBIDDEN']);
    const form = await api.run(query, { id: 'azul', ...more }, { cookie: OWNER_COOKIE, contentType: 'text/plain' });
    expect(form.status).toBe(415);
    expect(draft).not.toHaveBeenCalled();
  });

  it("refuses a GET of the owner's draft, even with the owner's cookie", async () => {
    await withCollection();
    await asOwner(MAKE, { id: 'azul' });
    const params = new URLSearchParams({ query: DRAFT, variables: JSON.stringify({ id: 'azul' }) });
    const res = await api.fetch(`/api/graphql?${params}`, {
      headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER_COOKIE },
    });
    const body = (await res.json()) as { data: unknown; errors: GqlError[] };
    expect(res.status).toBe(403);
    expect(body.errors[0].message).toBe('owner actions must be sent as JSON');
    expect(JSON.stringify(body)).not.toContain('2018 style');
  });

  it.each(each)(
    '%s takes a game on the wishlist, Coming Soon or the shelf, never a removed one',
    async (_, query, more) => {
      await withCollection();
      // The wishlist's SETI has a write-up and a rulebook to find like any game (#456).
      expect(codeOf(await asOwner(query, { id: 'seti', ...more }))).not.toBe('NOT_LISTED');
      await (await api.db()).update(games).set({ status: 'removed' }).where(eq(games.id, 'seti'));
      const removed = await asOwner(query, { id: 'seti', ...more });
      expect([removed.status, codeOf(removed)]).toEqual([409, 'NOT_LISTED']);
      expect(removed.errors[0].message).toContain('is taken off the list');
      expect(codeOf(await asOwner(query, { id: 'no-such-game', ...more }))).toBe('NOT_FOUND');
      expect(codeOf(await asOwner(query, { id: 'Not A Slug', ...more }))).toBe('BAD_REQUEST');
    },
  );
});

describe('a draft', () => {
  it('is never in the games answer, and the query answers null without one', async () => {
    await withCollection();
    expect((await asOwner(DRAFT, { id: 'azul' })).data).toEqual({ writeUpDraft: null });
    await asOwner(MAKE, { id: 'azul' });
    const res = await api.run(GAMES);
    const azul = (res.data as { games: { collection: CollectionGame[] } }).games.collection.find(
      (g) => g.id === 'azul',
    );
    expect(azul?.detail).toEqual(COLLECTION.find((g) => g.id === 'azul')!.detail);
    expect(JSON.stringify(res.data)).not.toContain('2018 style');
  });
});

describe('publishWriteUp', () => {
  it("writes the sections, trimmed, as the game's write-up, and deletes the draft", async () => {
    await withCollection();
    await asOwner(MAKE, { id: 'azul' });
    const sent = [{ heading: ' Edited ', body: ' By the owner. ' }];
    const res = await asOwner(PUBLISH, { id: 'azul', sections: sent });
    expect(res.data).toEqual({ publishWriteUp: [{ heading: 'Edited', body: 'By the owner.' }] });
    const db = await api.db();
    const [azul] = await db.select().from(games).where(eq(games.id, 'azul'));
    expect(azul.detail).toEqual([{ heading: 'Edited', body: 'By the owner.' }]);
    expect(await db.select().from(writeUpDrafts)).toEqual([]);
  });

  it("clears the game's write-up when no section is sent, and deletes the draft", async () => {
    await withCollection();
    await asOwner(MAKE, { id: 'azul' });
    const res = await asOwner(PUBLISH, { id: 'azul', sections: [] });
    expect(res.data).toEqual({ publishWriteUp: [] });
    const db = await api.db();
    const [azul] = await db.select().from(games).where(eq(games.id, 'azul'));
    expect(azul.detail).toEqual([]);
    expect(await db.select().from(writeUpDrafts)).toEqual([]);
  });

  it.each([
    ['a blank body', [{ heading: 'H', body: '  ' }]],
    ['markup', [{ heading: 'H', body: '<script>x</script>' }]],
    ['a heading twice', [SECTIONS[0], { heading: SECTIONS[0].heading, body: 'Other.' }]],
    ['a body too long', [{ heading: 'H', body: 'x'.repeat(1001) }]],
  ])('refuses %s, and changes nothing', async (_, sections) => {
    await withCollection();
    const res = await asOwner(PUBLISH, { id: 'azul', sections });
    expect([res.status, codeOf(res)]).toEqual([400, 'INVALID_WRITE_UP']);
    const [azul] = await (await api.db()).select().from(games).where(eq(games.id, 'azul'));
    expect(azul.detail).toEqual(COLLECTION.find((g) => g.id === 'azul')!.detail);
  });
});

describe('discardWriteUp', () => {
  it('deletes the draft, and leaves the write-up as it was', async () => {
    await withCollection();
    await asOwner(MAKE, { id: 'azul' });
    expect((await asOwner(DISCARD, { id: 'azul' })).data).toEqual({ discardWriteUp: true });
    expect((await asOwner(DRAFT, { id: 'azul' })).data).toEqual({ writeUpDraft: null });
    const [azul] = await (await api.db()).select().from(games).where(eq(games.id, 'azul'));
    expect(azul.detail).toEqual(COLLECTION.find((g) => g.id === 'azul')!.detail);
  });
});

describe('what is reported to Sentry when a draft is refused', () => {
  it("reports a declined draft as a warning, tagged with Claude's category", async () => {
    await withCollection(vi.fn(() => Promise.resolve({ text: '', stop: 'refusal', refusal: 'cyber' })));
    await asOwner(MAKE, { id: 'azul' });
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith('write-up: the model declined to draft', {
      level: 'warning',
      tags: { refusal_category: 'cyber' },
    });
  });

  it('reports the spent cap as a plain warning, with no tags', async () => {
    await withCollection(
      vi.fn(() => {
        return Promise.reject(Object.assign(new Error('spent'), { status: 400, type: 'billing_error' }));
      }),
    );
    await asOwner(MAKE, { id: 'azul' });
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
      'write-up: the Claude spend cap or credit is spent',
      'warning',
    );
  });

  it('reports nothing for a refusal that carries no notice', async () => {
    await withCollection(vi.fn(() => Promise.resolve({ ...answer(), stop: 'max_tokens' })));
    await asOwner(MAKE, { id: 'azul' });
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });
});

describe('the write-up operations called on their own', () => {
  it('refuse an id that is not a string, even one whose text is a slug', async () => {
    await withCollection();
    const deps = { db: api.deps.writeUp.db };
    await expect(writeUpDraft(deps, 1234)).rejects.toMatchObject({ message: 'invalid id', status: 400 });
    await expect(discardWriteUp(deps, 1234)).rejects.toMatchObject({ message: 'invalid id', status: 400 });
  });

  it('answers a stored draft with no unsourced list for a section as an empty one', async () => {
    await withCollection();
    const db = await api.db();
    await db.insert(writeUpDrafts).values({ gameId: 'azul', sections: SECTIONS, unsourced: [['2018']], createdAt: 7 });
    expect(await writeUpDraft({ db: () => Promise.resolve(db) }, 'azul')).toEqual({
      gameId: 'azul',
      createdAt: 7,
      sections: [
        { ...SECTIONS[0], unsourced: ['2018'], tooLong: [] },
        { ...SECTIONS[1], unsourced: [], tooLong: [] },
      ],
    });
  });

  it('notes what in a stored draft is over a writing limit', async () => {
    await withCollection();
    const db = await api.db();
    const long = [{ heading: 'Long', body: `${'Go '.repeat(20)}go.` }];
    await db.insert(writeUpDrafts).values({ gameId: 'azul', sections: long, unsourced: [[]], createdAt: 7 });
    const draft = await writeUpDraft({ db: () => Promise.resolve(db) }, 'azul');
    expect(draft!.sections[0].tooLong).toEqual(['21 words, over 20']);
  });

  it('publish answers 409, changing nothing, when the game is moved after it was read', async () => {
    await withCollection();
    const db = await api.db();
    await db.insert(writeUpDrafts).values({ gameId: 'azul', sections: SECTIONS, unsourced: [[], []], createdAt: 7 });
    const moving = new Proxy(db, {
      get(target, key) {
        const value = Reflect.get(target, key) as unknown;
        if (key !== 'transaction') return value;
        return async (run: Parameters<typeof db.transaction>[0]) => {
          await db.update(games).set({ status: 'removed' }).where(eq(games.id, 'azul'));
          return db.transaction(run);
        };
      },
    });
    await expect(publishWriteUp({ db: () => Promise.resolve(moving) }, 'azul', SECTIONS)).rejects.toMatchObject({
      message: 'Azul was moved just now: look again',
      status: 409,
    });
    expect(await db.select().from(writeUpDrafts)).toHaveLength(1);
    const [azul] = await db.select().from(games).where(eq(games.id, 'azul'));
    expect(azul.detail).toEqual(COLLECTION.find((g) => g.id === 'azul')!.detail);
  });
});
