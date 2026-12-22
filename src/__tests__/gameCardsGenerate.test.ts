// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../../api/_db/collectionRules';
import { eq } from 'drizzle-orm';
import { gameCards, games, rulebookText } from '../../api/_db/schema';
import type { AskBacks, DraftKind } from '../../api/_lib/cardDraft';
import type { DraftReply, WriteUpSource } from '../../api/_lib/writeUp';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { importCollection } from './helpers/importCollection';
import { curated, seed as seedRows } from './helpers/rows';

/** `expect.arrayContaining` and `expect.any` answer `any`; these hand matchers over as `unknown`. */
const containing = (items: unknown[]): unknown => expect.arrayContaining(items);
const anyString: unknown = expect.any(String);

// Generate for a game's cards (#517), through the whole API over a fake
// model: the owner's alone, as JSON, from the rulebook text, each part saved
// as a draft, an approved part never overwritten, a line whose quote isn't on
// its page left out.

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }));
vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  captureMessage: sentry.captureMessage,
}));

const COLLECTION = seed.collection as CollectionGame[];
const GENERATE = `mutation($id: String!, $kinds: [String!]) {
  generateGameCards(id: $id, kinds: $kinds) {
    cards { kind status body updatedAt } kept notStored unsourced { kind text reason }
  }
}`;
const AT = { sources: [{ book: 1, page: 1, quote: 'Each player takes a board' }] };
const SCORING_BODY = { rules: [{ id: 'r1', text: 'A tile is **1** point.', counts: null, outcome: null, ...AT }] };
const SCORING_BODY2 = { rules: [{ id: 'r1', text: 'A tile is **2** points.', counts: null, outcome: null, ...AT }] };
const json = (card: object) => JSON.stringify(card);
const SAVE = `mutation($id: String!, $kind: String!, $body: String!, $approve: Boolean!) {
  saveGameCard(id: $id, kind: $kind, body: $body, approve: $approve) { kind }
}`;

const BOOK = '[Page 3]\nEach player takes a board and 5 tiles.\n[Page 4]\nThe game ends when a player has 30 points.';
const SETUP_QUOTE = 'Each player takes a board and 5 tiles.';
const END_QUOTE = 'The game ends when a player has 30 points.';
const SETUP = {
  counts: [2, 3, 4],
  lines: [
    {
      text: 'Give each player a board and {5} tiles.',
      counts: null,
      level: null,
      starts: false,
      sources: [{ book: 1, page: 3, quote: SETUP_QUOTE }],
    },
    {
      text: 'Invented step.',
      counts: null,
      level: null,
      starts: false,
      sources: [{ book: 1, page: 3, quote: 'a step the rulebook never says' }],
    },
  ],
};
const SCORING = {
  rules: [
    {
      text: 'The game ends at **30** points.',
      counts: null,
      outcome: 'win',
      sources: [{ book: 1, page: 4, quote: END_QUOTE }],
    },
  ],
};
const HOWTO = {
  lines: [
    {
      section: 'goal',
      text: 'Reach 30 points first.',
      counts: null,
      level: null,
      sources: [{ book: 1, page: 4, quote: END_QUOTE }],
    },
  ],
};
const CALC = {
  type: 'none',
  why: 'It has no points to add up.',
  reason: '',
  target: null,
  rounds: null,
  turnSeconds: null,
  direction: null,
  start: null,
  negatives: null,
  categories: [],
  sources: [],
};
const reply = (body: unknown): DraftReply => ({ text: JSON.stringify(body), stop: 'end_turn', refusal: null });
const ANSWER = { setup: SETUP, scoring: SCORING, calculator: CALC, howto: HOWTO };

type Ask = (
  source: WriteUpSource,
  kinds: readonly DraftKind[],
  timeoutMs: number,
  draft?: string,
) => Promise<DraftReply>;
/** The requests for a first draft: each part is then asked again with that draft (the review), which these tests leave be. */
const firsts = (draftCards: { mock: { calls: Parameters<Ask>[] } }) =>
  draftCards.mock.calls.filter((c) => c[3] === undefined);

let api: TestApi;
afterEach(async () => {
  sentry.captureMessage.mockClear();
  await api.close();
});

async function start(
  draftCards = vi.fn<Ask>(async () => reply(ANSWER)),
  text: string | null = BOOK,
  draftBacks?: AskBacks,
) {
  api = testApi((base) => ({ writeUp: { ...base.writeUp, draftCards, draftBacks } }));
  const db = await api.db();
  await importCollection(db, COLLECTION);
  await seedRows(db, { gameRows: [curated()] });
  if (text !== null) await db.insert(rulebookText).values({ key: 'azul', text });
  return draftCards;
}
const asOwner = (variables: Record<string, unknown>) => api.run(GENERATE, variables, { cookie: OWNER_COOKIE });
const codeOf = (res: Awaited<ReturnType<TestApi['run']>>) => res.errors[0]?.extensions?.code;
const rows = async () => (await (await api.db()).select().from(gameCards)).map((r) => [r.kind, r.status, r.body]);

describe('generateGameCards', () => {
  it('asks again with the first draft of each part, and saves the second answer', async () => {
    const second = { ...SETUP, lines: [{ ...SETUP.lines[0]!, text: 'Hand each player a board and {5} tiles.' }] };
    const draftCards = await start(
      vi.fn<Ask>(async (_s, _k, _ms, draft) => reply(draft === undefined ? ANSWER : { ...ANSWER, setup: second })),
    );
    await asOwner({ id: 'azul', kinds: ['setup'] });
    expect(draftCards.mock.calls.some((c) => c[3] !== undefined)).toBe(true);
    expect(JSON.stringify(await rows())).toContain('Hand each player a board');
  });

  it('sends the rulebook text and the kinds, saves each part as a draft and answers them with what it left out', async () => {
    const draftCards = await start();
    const res = await asOwner({ id: 'azul' });
    expect(res.errors).toEqual([]);
    const [source, kinds, ms] = firsts(draftCards)[0]!;
    expect(source.rulebooks).toEqual([BOOK]);
    // Each part is asked for on its own: three together can outgrow one answer, and all four are too large a grammar.
    expect(kinds).toEqual(['setup']);
    expect(
      firsts(draftCards)
        .map((c) => c[1][0])
        .toSorted(),
    ).toEqual(['calculator', 'howto', 'scoring', 'setup']);
    expect(ms).toBeGreaterThan(30_000);
    const setup = {
      counts: [2, 3, 4],
      levels: false,
      lines: [
        {
          id: 's1',
          text: ['Give each player a board and ', { n: '5' }, ' tiles.'],
          counts: null,
          level: null,
          starts: false,
          sources: [{ book: 1, page: 3, quote: SETUP_QUOTE }],
        },
      ],
    };
    const { text, counts, outcome, sources } = SCORING.rules[0];
    const scoring = { rules: [{ id: 'r1', text, counts, outcome, sources }] };
    const none = { type: 'none', why: 'It has no points to add up.', sources: [] };
    const howto = {
      lines: HOWTO.lines.slice(0, 1).map(({ section, ...rest }) => ({ id: 'h1', section, phase: null, ...rest })),
    };
    expect(res.data).toEqual({
      generateGameCards: {
        cards: containing([
          { kind: 'setup', status: 'draft', body: JSON.stringify(setup), updatedAt: 5000 },
          { kind: 'scoring', status: 'draft', body: JSON.stringify(scoring), updatedAt: 5000 },
          { kind: 'calculator', status: 'draft', body: JSON.stringify(none), updatedAt: 5000 },
          { kind: 'howto', status: 'draft', body: JSON.stringify(howto), updatedAt: 5000 },
        ]),
        kept: [],
        notStored: [],
        unsourced: [{ kind: 'setup', text: 'Invented step.', reason: 'its quote is not on page 3 of rulebook 1' }],
      },
    });
    expect((res.data as { generateGameCards: { cards: unknown[] } }).generateGameCards.cards).toHaveLength(4);
    expect(await rows()).toHaveLength(4);
  });

  it('leaves out a line whose quote backs nothing it says when the API has the pass, listing it', async () => {
    const draftBacks = vi.fn<AskBacks>(async () => ({
      text: JSON.stringify({ items: [{ id: 'howto:h1#0', backs: '' }] }),
      stop: 'end_turn',
      refusal: null,
    }));
    await start(undefined, BOOK, draftBacks);
    const res = await asOwner({ id: 'azul' });
    expect(res.errors).toEqual([]);
    expect(draftBacks).toHaveBeenCalledTimes(1);
    const out = (
      res.data as { generateGameCards: { cards: { kind: string }[]; unsourced: unknown[]; notStored: string[] } }
    ).generateGameCards;
    expect(out.cards.map((c) => c.kind).sort()).toEqual(['calculator', 'scoring', 'setup']);
    expect(out.notStored).toEqual(['howto']);
    expect(out.unsourced).toEqual(
      containing([
        { kind: 'howto', text: 'Reach 30 points first.', reason: 'its quote does not state anything the line says' },
      ]),
    );
  });
  it('asks only for the kinds named, each once and in the parts’ order, and saves only those', async () => {
    const draftCards = await start();
    const res = await asOwner({ id: 'azul', kinds: ['scoring', 'scoring'] });
    expect(res.errors).toEqual([]);
    expect(firsts(draftCards)[0]![1]).toEqual(['scoring']);
    expect((await rows()).map((r) => r[0])).toEqual(['scoring']);
    await asOwner({ id: 'azul', kinds: ['calculator', 'setup'] });
    expect(
      firsts(draftCards)
        .slice(1)
        .map((c) => c[1]),
    ).toEqual([['setup'], ['calculator']]);
  });

  it('refuses a kind no part has, without asking the model', async () => {
    const draftCards = await start();
    const res = await asOwner({ id: 'azul', kinds: ['setup', 'poster'] });
    expect([res.status, codeOf(res)]).toEqual([400, 'INVALID_CARD']);
    expect(draftCards).not.toHaveBeenCalled();
  });

  it('replaces an earlier draft, and never an approved part: that comes back untouched, in kept', async () => {
    const draftCards = await start();
    await asOwner({ id: 'azul' });
    await api.run(
      SAVE,
      { id: 'azul', kind: 'scoring', body: json(SCORING_BODY), approve: true },
      { cookie: OWNER_COOKIE },
    );
    const res = await asOwner({ id: 'azul' });
    expect(res.errors).toEqual([]);
    const out = (
      res.data as { generateGameCards: { cards: { kind: string; status: string; body: string }[]; kept: string[] } }
    ).generateGameCards;
    expect(out.kept).toEqual(['scoring']);
    expect(
      firsts(draftCards)
        .slice(4)
        .map((c) => c[1][0])
        .toSorted(),
    ).toEqual(['calculator', 'howto', 'setup']);
    expect(out.cards.find((c) => c.kind === 'scoring')).toMatchObject({ status: 'approved', body: json(SCORING_BODY) });
    expect(out.cards.map((c) => c.kind).toSorted()).toEqual(['calculator', 'howto', 'scoring', 'setup']);
    expect((await rows()).find((r) => r[0] === 'scoring')).toEqual(['scoring', 'approved', SCORING_BODY]);
  });

  it('does not ask the model at all when every part asked for is approved', async () => {
    const draftCards = await start();
    await api.run(
      SAVE,
      { id: 'azul', kind: 'scoring', body: json(SCORING_BODY), approve: true },
      { cookie: OWNER_COOKIE },
    );
    const res = await asOwner({ id: 'azul', kinds: ['scoring'] });
    expect(res.errors).toEqual([]);
    expect(draftCards).not.toHaveBeenCalled();
    expect(res.data).toMatchObject({
      generateGameCards: {
        kept: ['scoring'],
        notStored: [],
        unsourced: [],
        cards: [{ kind: 'scoring', status: 'approved' }],
      },
    });
  });

  it('keeps a part the owner approves while Claude drafts', async () => {
    const draftCards = await start();
    draftCards.mockImplementation(async () => {
      await api.run(
        SAVE,
        { id: 'azul', kind: 'scoring', body: json(SCORING_BODY2), approve: true },
        { cookie: OWNER_COOKIE },
      );
      return reply(ANSWER);
    });
    const res = await asOwner({ id: 'azul' });
    expect(res.errors).toEqual([]);
    expect(res.data).toMatchObject({ generateGameCards: { kept: ['scoring'] } });
    expect((await rows()).find((r) => r[0] === 'scoring')).toEqual(['scoring', 'approved', SCORING_BODY2]);
  });

  it('answers 409, saving nothing, when the game is taken off the list while Claude drafts', async () => {
    const draftCards = await start();
    draftCards.mockImplementation(async () => {
      await (await api.db()).update(games).set({ status: 'removed' }).where(eq(games.id, 'azul'));
      return reply(ANSWER);
    });
    const res = await asOwner({ id: 'azul' });
    expect(res.status).toBe(409);
    expect(await rows()).toEqual([]);
  });

  it('lists a part with nothing sourced in notStored and saves nothing for it', async () => {
    await start(
      vi.fn<Ask>(async () =>
        reply({
          ...ANSWER,
          scoring: { rules: [{ ...SCORING.rules[0], sources: [{ book: 1, page: 3, quote: END_QUOTE }] }] },
        }),
      ),
    );
    const res = await asOwner({ id: 'azul' });
    expect(res.data).toMatchObject({
      generateGameCards: {
        notStored: ['scoring'],
        unsourced: containing([{ kind: 'scoring', text: 'The game ends at **30** points.', reason: anyString }]),
      },
    });
    expect((await rows()).map((r) => r[0]).toSorted()).toEqual(['calculator', 'howto', 'setup']);
  });

  it('says nothing of the calculator when none was asked for', async () => {
    await start();
    const res = await asOwner({ id: 'azul', kinds: ['setup'] });
    expect(res.data).toMatchObject({ generateGameCards: { notStored: [] } });
    expect(JSON.stringify(res.data)).not.toContain('Score Calculator');
  });

  describe('a hands calculator', () => {
    const handsAnswer = (giveJson: string) => ({
      ...ANSWER,
      calculator: {
        ...CALC,
        type: 'hands',
        direction: 'high',
        target: 30,
        sources: [{ book: 1, page: 4, quote: END_QUOTE }],
        extraJson: JSON.stringify({
          handSides: ['North', 'South'],
          handInputs: [
            { id: 'makers', kind: 'pick', label: 'Who bid?', per: 'hand', min: 0, max: 1 },
            { id: 'tricks', kind: 'number', label: 'Tricks taken', per: 'hand', min: 0, max: 13 },
          ],
          handRules: [
            {
              id: 'made',
              for: 'hand',
              whenJson: '[{"a":{"in":"tricks"},"cmp":">","b":6}]',
              giveJson,
              countersJson: '[]',
              sources: [{ book: 1, page: 4, quote: END_QUOTE }],
            },
          ],
        }),
      },
    });
    const GOOD = '[{"to":{"pick":"makers"},"points":{"op":"-","a":{"in":"tricks"},"b":6}}]';
    it('is saved as a draft when the page can read it', async () => {
      await start(vi.fn<Ask>(async () => reply(handsAnswer(GOOD))));
      const res = await asOwner({ id: 'azul' });
      expect(res.errors).toEqual([]);
      expect(res.data).toMatchObject({ generateGameCards: { notStored: [] } });
      expect((await rows()).map((r) => r[0]).toSorted()).toEqual(['calculator', 'howto', 'scoring', 'setup']);
    });
    it('is left out, saying why, when its rules are not the shape the page reads', async () => {
      await start(vi.fn<Ask>(async () => reply(handsAnswer('[{"to":"nobody","points":1}]'))));
      const res = await asOwner({ id: 'azul' });
      expect(res.data).toMatchObject({
        generateGameCards: {
          notStored: ['calculator'],
          unsourced: containing([{ kind: 'calculator', text: 'Score Calculator', reason: anyString }]),
        },
      });
      expect((await rows()).map((r) => r[0]).toSorted()).toEqual(['howto', 'scoring', 'setup']);
    });
  });

  it('is the owner’s alone', async () => {
    const draftCards = await start();
    const res = await api.run(GENERATE, { id: 'azul' });
    expect(res.status).toBe(403);
    expect(draftCards).not.toHaveBeenCalled();
  });

  it('refuses an unknown or removed game, or an invalid id', async () => {
    await start();
    expect((await asOwner({ id: 'nope' })).status).toBe(404);
    expect((await asOwner({ id: 'No Way!' })).status).toBe(400);
  });

  it('is refused, without asking the model, for a game with no rulebook text', async () => {
    const draftCards = await start(undefined, null);
    const res = await asOwner({ id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([409, 'NO_SOURCES']);
    expect(draftCards).not.toHaveBeenCalled();
  });

  it('is refused when the spend cap is reached, reporting it', async () => {
    await start(
      vi.fn<Ask>(async () => {
        throw Object.assign(new Error('spent'), { status: 400, type: 'billing_error' });
      }),
    );
    const res = await asOwner({ id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([429, 'SPEND_LIMIT']);
    expect(sentry.captureMessage).toHaveBeenCalledWith('cards: the Claude spend cap or credit is spent', 'warning');
  });

  it('is refused when the model declines, with its category reported, and saves nothing', async () => {
    await start(vi.fn<Ask>(async () => ({ text: '', stop: 'refusal', refusal: 'cyber' })));
    const res = await asOwner({ id: 'azul' });
    expect([res.status, codeOf(res)]).toEqual([502, 'MODEL_REFUSED']);
    expect(sentry.captureMessage).toHaveBeenCalledWith('cards: the model declined to draft', {
      level: 'warning',
      tags: { refusal_category: 'cyber' },
    });
    expect(await rows()).toEqual([]);
  });

  it('is refused when it takes too long or the answer is no cards', async () => {
    const draftCards = await start(
      vi.fn<Ask>(async () => {
        throw Object.assign(new Error('slow'), { name: 'APIConnectionTimeoutError' });
      }),
    );
    expect([codeOf(await asOwner({ id: 'azul' }))]).toEqual(['MODEL_TIMEOUT']);
    draftCards.mockResolvedValue(reply({}));
    expect(codeOf(await asOwner({ id: 'azul' }))).toBe('DRAFT_UNUSABLE');
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('tries once more at once when Anthropic fails for a moment', async () => {
    const draftCards = await start();
    draftCards.mockRejectedValueOnce(Object.assign(new Error('overloaded'), { status: 529 }));
    expect((await asOwner({ id: 'azul' })).errors).toEqual([]);
    // The failed request again, and the other three parts' requests beside it.
    expect(firsts(draftCards)).toHaveLength(5);
  });
});

// Generate for one part of a game (#575): a sub-game's or a tab's own rulebook is book 1.
const GENERATE_PART = `mutation($id: String!, $kinds: [String!], $part: String) {
  generateGameCards(id: $id, kinds: $kinds, part: $part) {
    cards { part kind status } kept notStored unsourced { kind text reason }
  }
}`;

describe('generateGameCards for a part', () => {
  /** Gives the rulebook `key` (imported with the collection) the text `text`, or none. */
  async function text(key: string, text?: string) {
    const db = await api.db();
    await db.delete(rulebookText).where(eq(rulebookText.key, key));
    if (text !== undefined) await db.insert(rulebookText).values({ key, text });
  }
  const part = (variables: Record<string, unknown>) => api.run(GENERATE_PART, variables, { cookie: OWNER_COOKIE });

  it('reads a game inside a deck by its own rulebook alone, and saves the drafts under that part', async () => {
    const draftCards = await start(undefined, null);
    await text('card-deck', '[Page 1]\nThe base text.');
    await text('card-deck.hearts', BOOK);
    const res = await part({ id: 'card-deck', part: 'hearts', kinds: ['setup'] });
    expect(res.errors).toEqual([]);
    expect(draftCards.mock.calls[0]![0].rulebooks).toEqual([BOOK]);
    // The model is told the game inside, not the deck.
    expect(draftCards.mock.calls[0]![0]).toMatchObject({ name: 'Hearts' });
    expect(draftCards.mock.calls[0]![0].players).not.toBe('1–8');
    const saved = (await (await api.db()).select().from(gameCards)).map((r) => [r.gameId, r.part, r.kind, r.status]);
    expect(saved).toEqual([['card-deck', 'hearts', 'setup', 'draft']]);
  });

  it('reads an extension’s own rulebook first and the game’s own after it, as book 2, and never another game inside', async () => {
    const draftCards = await start(undefined, null);
    await text('catan', '[Page 1]\nBase.');
    await text('catan.5-6-player-extension', '[Page 1]\nExtension.');
    await text('catan.cities-and-knights', '[Page 1]\nCities.');
    await part({ id: 'catan', part: '5-6-player-extension', kinds: ['setup'] });
    expect(draftCards.mock.calls[0]![0].rulebooks).toEqual(['[Page 1]\nExtension.', '[Page 1]\nBase.']);
  });

  it('reads the base game’s rulebook after an expansion’s own, where the expansion is a game of its own', async () => {
    const draftCards = await start();
    await text('catan', '[Page 1]\nBase.');
    await (await api.db()).update(games).set({ expands: 'Catan' }).where(eq(games.id, 'azul'));
    await asOwner({ id: 'azul', kinds: ['setup'] });
    expect(draftCards.mock.calls[0]![0].rulebooks).toEqual([BOOK, '[Page 1]\nBase.']);
  });

  it('is refused, without asking the model, for a part with no rulebook text of its own', async () => {
    const draftCards = await start(undefined, null);
    await text('card-deck', '[Page 1]\nThe base text.');
    await text('card-deck.hearts');
    const res = await part({ id: 'card-deck', part: 'hearts' });
    expect([res.status, codeOf(res)]).toEqual([409, 'NO_SOURCES']);
    expect(draftCards).not.toHaveBeenCalled();
  });

  it('gives a draft the 270 s of three requests in a row before it answers that it took too long', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await start(vi.fn<Ask>(() => new Promise<DraftReply>(() => {})));
      let res: Awaited<ReturnType<typeof asOwner>> | undefined;
      const run = asOwner({ id: 'azul' }).then((r) => (res = r));
      await vi.advanceTimersByTimeAsync(269_000);
      expect(res).toBeUndefined();
      await vi.advanceTimersByTimeAsync(2_000);
      await run;
      expect(res?.errors[0]?.message).toBe('That took too long. Please try again.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses a part the game does not have', async () => {
    await start();
    expect(codeOf(await part({ id: 'azul', part: 'nope' }))).toBe('INVALID_CARD');
  });
});
