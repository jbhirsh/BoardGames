// @vitest-environment node
import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  BACKS_SCHEMA,
  BACKS_TIMEOUT_MS,
  claimsOf,
  keepBacked,
  PLAIN_POINT_KIND,
  requestBacks,
  unbackedIn,
  UNBACKED,
  type Claim,
} from '../../api/_lib/cardBacks';
import type { CalculatorBody } from '../../api/_lib/cardBodies';
import { cardsFrom, type AskBacks, type AskCards, type DraftKind } from '../../api/_lib/cardDraft';
import type { DraftReply, WriteUpSource } from '../../api/_lib/writeUp';

// The pass that asks which part of a line its quote backs (api/_lib/cardBacks.ts), over a fake model.

const BOOK = [
  '[Page 1]',
  'Each player takes a board and 5 tiles.',
  'The youngest player goes first, then play passes left.',
  'Keep your tiles hidden from the other players.',
  '[Page 2]',
  'You score 1 point for every 3 coins you keep and 2 points for each building you built.',
  'The game ends when a player has 30 points; the player with the most points wins.',
  'Each team turn lasts 60 seconds and a card guessed is worth 1 point.',
].join('\n');
const SRC: WriteUpSource = { name: 'Azul', players: '2–4', dur: null, description: 'Tiles.', rulebooks: [BOOK] };
const at = (page: number, quote: string) => ({ book: 1, page, quote });
const Q_SETUP = 'Each player takes a board and 5 tiles.';
const Q_FIRST = 'The youngest player goes first, then play passes left.';
const Q_HIDDEN = 'Keep your tiles hidden from the other players.';
const Q_COINS = 'You score 1 point for every 3 coins you keep and 2 points for each building you built.';
const Q_END = 'The game ends when a player has 30 points; the player with the most points wins.';
const Q_TEAM = 'Each team turn lasts 60 seconds and a card guessed is worth 1 point.';

const ANSWER = {
  setup: {
    counts: [2, 3, 4],
    lines: [
      { text: 'Deal the {5} pieces.', counts: null, level: 'new', starts: false, sources: [at(1, Q_SETUP)] },
      { text: 'Pick a starter.', counts: null, level: null, starts: true, sources: [at(1, Q_FIRST)] },
      { text: 'Hide the tokens.', counts: null, level: null, starts: false, sources: [at(1, Q_HIDDEN)] },
    ],
  },
  scoring: {
    rules: [
      { text: 'Earn rewards.', counts: null, outcome: null, sources: [at(2, Q_COINS)] },
      { text: 'Stop playing.', counts: null, outcome: 'win', sources: [at(2, Q_END)] },
    ],
  },
  howto: { lines: [{ section: 'goal', text: 'Be quickest.', counts: null, level: null, sources: [at(2, Q_END)] }] },
  calculator: {
    type: 'scoreboard',
    why: '',
    reason: '',
    target: 30,
    rounds: null,
    turnSeconds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    categories: [],
    sources: [at(2, Q_END)],
  },
};

const asks: AskCards = (...[, kinds]) =>
  Promise.resolve({
    text: JSON.stringify(Object.fromEntries(kinds.map((k) => [k, ANSWER[k]]))),
    stop: 'end_turn',
    refusal: null,
  });
const said = (...items: [string, string][]): DraftReply => ({
  text: JSON.stringify({ items: items.map(([id, backs]) => ({ id, backs })) }),
  stop: 'end_turn',
  refusal: null,
});
const draft = (askBacks: AskBacks, kinds: DraftKind[] = ['setup', 'scoring', 'howto', 'calculator'], answer = asks) =>
  cardsFrom(answer, SRC, kinds, { askBacks });

describe('claimsOf', () => {
  it('lists every cited line with its part, id, plain words and quote', async () => {
    const claims = claimsOf((await cardsFrom(asks, SRC, ['setup', 'scoring', 'howto', 'calculator'])).cards);
    expect(claims.map((c) => [c.kind, c.id])).toEqual([
      ['setup', 'setup:s1#0'],
      ['setup', 'setup:s2#0'],
      ['setup', 'setup:s3#0'],
      ['scoring', 'scoring:r1#0'],
      ['scoring', 'scoring:r2#0'],
      ['howto', 'howto:h1#0'],
    ]);
    expect(claims[0]).toEqual({
      kind: 'setup',
      id: 'setup:s1#0',
      line: 'setup:s1',
      text: 'Deal the 5 pieces.',
      quote: Q_SETUP,
    });
  });
  it('lists a score sheet’s categories, a team game’s kinds and a hands calculator’s rules', async () => {
    const sheet = await cardsFrom(
      () =>
        Promise.resolve({
          text: JSON.stringify({
            calculator: {
              ...ANSWER.calculator,
              type: 'sheet',
              sources: [],
              categories: [
                { label: 'Gems', count: 3, points: 1, sources: [at(2, Q_COINS)] },
                { label: 'Tokens', count: null, points: null, held: 2, sources: [at(2, Q_COINS)] },
                { label: 'Notes', count: null, points: null, sources: [at(2, Q_COINS)] },
              ],
            },
          }),
          stop: 'end_turn',
          refusal: null,
        }),
      SRC,
      ['calculator'],
    );
    expect(claimsOf(sheet.cards).map((c) => [c.id, c.text])).toEqual([
      ['calc:c1#0', 'Gems: 3 for 1 points'],
      ['calc:c2#0', 'Tokens: held 2'],
      ['calc:c3#0', 'Notes: typed in'],
    ]);
    const teams = await cardsFrom(
      () =>
        Promise.resolve({
          text: JSON.stringify({
            calculator: {
              ...ANSWER.calculator,
              type: 'teams',
              turnSeconds: 60,
              extraJson: JSON.stringify({
                pointKinds: [
                  { label: 'Winning', note: 'extra bonus', points: 1, to: 'self', sources: [at(2, Q_TEAM)] },
                ],
                bands: [{ from: 60, name: 'Great' }],
              }),
              target: null,
              sources: [at(2, Q_TEAM)],
            },
          }),
          stop: 'end_turn',
          refusal: null,
        }),
      SRC,
      ['calculator'],
    );
    expect(claimsOf(teams.cards).map((c) => [c.id, c.text])).toEqual([['calc:k1#0', 'Winning: extra bonus']]);
    // a kind with no note is claimed by its label alone
    const calc = teams.cards.calculator as Extract<CalculatorBody, { type: 'teams' }>;
    const bare = { ...calc, kinds: calc.kinds.map((k) => ({ ...k, note: '' })) } as CalculatorBody;
    expect(claimsOf({ ...teams.cards, calculator: bare }).map((c) => c.text)).toEqual(['Winning']);
  });
  it('lists nothing for a none or needs-custom calculator, whose source is a bonus', async () => {
    const out = await cardsFrom(
      () =>
        Promise.resolve({
          text: JSON.stringify({ calculator: { ...ANSWER.calculator, type: 'none', why: 'A party game.' } }),
          stop: 'end_turn',
          refusal: null,
        }),
      SRC,
      ['calculator'],
    );
    expect(claimsOf(out.cards)).toEqual([]);
  });
});

describe('unbackedIn', () => {
  const claims: Claim[] = [
    { kind: 'setup', id: 'setup:s1', line: 'setup:s1', text: 'a', quote: 'q' },
    { kind: 'setup', id: 'setup:s2', line: 'setup:s2', text: 'b', quote: 'q' },
  ];
  it('names the ids that back nothing, blank or just spaces, and only those it was asked about', () => {
    expect(unbackedIn(said(['setup:s1', ''], ['setup:s2', ' '], ['setup:s9', '']), claims)).toEqual(
      new Set(['setup:s1', 'setup:s2']),
    );
    expect(unbackedIn(said(['setup:s1', '5 tiles'], ['setup:s2', 'x']), claims)).toEqual(new Set());
  });
  it('keeps a line that is mostly its quote’s own words, whatever the answer said', () => {
    const echo: Claim[] = [
      {
        kind: 'setup',
        id: 'setup:s1',
        line: 'setup:s1',
        text: 'Seat each player where they cannot see their hands.',
        quote: 'Each player is seated in a position where they cannot see the hands of others.',
      },
      {
        kind: 'setup',
        id: 'setup:s2',
        line: 'setup:s2',
        text: 'Seat each player where they cannot see.',
        quote: 'Draw two cards.',
      },
      { kind: 'setup', id: 'setup:s3', line: 'setup:s3', text: '5 3 1', quote: 'Draw two cards.' },
    ];
    expect(unbackedIn(said(['setup:s1', ''], ['setup:s2', ''], ['setup:s3', '']), echo)).toEqual(
      new Set(['setup:s2', 'setup:s3']),
    );
  });
  it('counts a line as its quote’s echo at three words in five, and not at two', () => {
    const claim = (text: string): Claim[] => [
      { kind: 'setup', id: 'setup:s1', line: 'setup:s1', text, quote: 'Draw seven fresh cards.' },
    ];
    expect(unbackedIn(said(['setup:s1', '']), claim('Draw seven fresh tiles quickly.'))).toEqual(new Set());
    expect(unbackedIn(said(['setup:s1', '']), claim('Draw seven wooden tiles quickly.'))).toEqual(
      new Set(['setup:s1']),
    );
  });
  it('takes a plural, “-ed” and “-ing” off a word before it compares', () => {
    const claim = (text: string, quote: string): Claim[] => [
      { kind: 'setup', id: 'setup:s1', line: 'setup:s1', text, quote },
    ];
    expect(unbackedIn(said(['setup:s1', '']), claim('Count tests.', 'Count test.'))).toEqual(new Set());
    expect(unbackedIn(said(['setup:s1', '']), claim('Counting tests.', 'Count test.'))).toEqual(new Set());
    expect(unbackedIn(said(['setup:s1', '']), claim('Counted tests.', 'Count test.'))).toEqual(new Set());
  });
  it('throws for text that is not JSON, and names none for one that is not the items', () => {
    expect(() => unbackedIn({ text: 'nope', stop: 'end_turn', refusal: null }, claims)).toThrow(SyntaxError);
  });
  it('names none for an answer that is cut off, not JSON, or not the items', () => {
    expect(unbackedIn({ ...said(['setup:s1', '']), stop: 'max_tokens' }, claims)).toEqual(new Set());
    expect(unbackedIn({ text: '{"items":[{"id":1}]}', stop: 'end_turn', refusal: null }, claims)).toEqual(new Set());
  });
});

describe('cardsFrom with the pass', () => {
  it('leaves out a line whose quote backs nothing, renumbers the rest and lists it', async () => {
    const askBacks = vi.fn((): Promise<DraftReply> =>
      Promise.resolve(said(['setup:s3#0', ''], ['setup:s1', 'a board and 5 tiles'])),
    );
    const out = await draft(askBacks);
    expect(askBacks).toHaveBeenCalledTimes(1);
    expect(askBacks).toHaveBeenCalledWith(expect.any(Array), BACKS_TIMEOUT_MS);
    expect(out.cards.setup?.lines.map((l) => l.id)).toEqual(['s1', 's2']);
    expect(out.cards.scoring?.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(out.cards.howto?.lines.map((l) => l.id)).toEqual(['h1']);
    expect(out.unsourced).toEqual([{ kind: 'setup', text: 'Hide the tokens.', reason: UNBACKED }]);
    expect(out.missing).toEqual([]);
  });
  it('recomputes whether the setup card has levels when the only leveled line goes', async () => {
    const out = await draft(() => Promise.resolve(said(['setup:s1#0', ''])));
    expect(out.cards.setup?.levels).toBe(false);
    expect(await draft(() => Promise.resolve(said(['setup:s2#0', '']))).then((o) => o.cards.setup?.levels)).toBe(true);
  });
  it('drops the setup card when every line goes, as missing', async () => {
    const out = await draft(() => Promise.resolve(said(['setup:s1#0', ''], ['setup:s2#0', ''], ['setup:s3#0', ''])));
    expect(out.cards.setup).toBeUndefined();
    expect(out.missing).toEqual(['setup']);
    expect(out.cards.scoring?.rules).toHaveLength(2);
    expect(out.cards.howto?.lines).toHaveLength(1);
  });
  it('keeps a none calculator whatever else is dropped', async () => {
    const none = (kinds: readonly DraftKind[]): Promise<DraftReply> =>
      Promise.resolve({
        text: JSON.stringify({
          ...Object.fromEntries(kinds.filter((k) => k !== 'calculator').map((k) => [k, ANSWER[k]])),
          calculator: { ...ANSWER.calculator, type: 'none', why: 'A party game.' },
        }),
        stop: 'end_turn',
        refusal: null,
      });
    const out = await draft(
      () => Promise.resolve(said(['setup:s1#0', ''])),
      ['setup', 'calculator'],
      async (_s, kinds) => none(kinds),
    );
    expect(out.cards.calculator).toMatchObject({ type: 'none', why: 'A party game.' });
    expect(out.cards.setup?.lines).toHaveLength(2);
  });
  it('drops a part left with no line, as missing', async () => {
    const out = await draft(() =>
      Promise.resolve(said(['scoring:r1#0', ''], ['scoring:r2#0', ''], ['howto:h1#0', ''])),
    );
    expect(out.cards.scoring).toBeUndefined();
    expect(out.cards.howto).toBeUndefined();
    expect(out.cards.setup).toBeDefined();
    expect(out.missing).toEqual(['scoring', 'howto']);
    expect(out.unsourced.map((u) => u.kind)).toEqual(['scoring', 'scoring', 'howto']);
  });
  it('does not ask about a scoreboard’s one source, which is cited for its figures', async () => {
    const out = await draft(() => Promise.resolve(said(['calc', ''])), ['calculator']);
    expect(out.cards.calculator).toMatchObject({ type: 'scoreboard', target: 30 });
    expect(out.unsourced).toEqual([]);
  });
  it('keeps the draft untouched when every line is backed, an id is left out, or nothing can be read', async () => {
    const plain = await cardsFrom(asks, SRC, ['setup', 'scoring', 'howto', 'calculator']);
    expect(await draft(() => Promise.resolve(said()))).toEqual(plain);
    expect(await draft(() => Promise.resolve(said(['setup:s1#0', 'a board'])))).toEqual(plain);
    expect(await draft(() => Promise.resolve({ text: 'x', stop: 'end_turn', refusal: null }))).toEqual(plain);
    expect(
      await draft(() => {
        return Promise.reject(new Error('overloaded'));
      }),
    ).toEqual(plain);
  });
  it('does not ask when no line is cited, and does not run without the seam', async () => {
    const askBacks = vi.fn((): Promise<DraftReply> => Promise.resolve(said()));
    const none = await cardsFrom(
      () =>
        Promise.resolve({
          text: JSON.stringify({ setup: { counts: [2], lines: [] } }),
          stop: 'end_turn',
          refusal: null,
        }),
      SRC,
      ['setup'],
      { askBacks },
    );
    expect(none.missing).toEqual(['setup']);
    expect(askBacks).not.toHaveBeenCalled();
    await expect(cardsFrom(asks, SRC, ['setup'], {})).resolves.toHaveProperty('cards.setup');
  });
  it('keeps a score sheet’s other categories and drops the sheet when none is left', async () => {
    const two = (): Promise<DraftReply> =>
      Promise.resolve({
        text: JSON.stringify({
          calculator: {
            ...ANSWER.calculator,
            type: 'sheet',
            sources: [],
            categories: [
              { label: 'Gems', count: 3, points: 1, sources: [at(2, Q_COINS)] },
              { label: 'Notes', count: null, points: null, sources: [at(2, Q_COINS)] },
            ],
          },
        }),
        stop: 'end_turn',
        refusal: null,
      });
    const some = await draft(() => Promise.resolve(said(['calc:c1#0', ''])), ['calculator'], two);
    expect(some.cards.calculator).toMatchObject({ categories: [{ id: 'c1', label: 'Notes' }] });
    const none = await draft(() => Promise.resolve(said(['calc:c1#0', ''], ['calc:c2#0', ''])), ['calculator'], two);
    expect(none.cards.calculator).toBeUndefined();
    expect(none.missing).toEqual(['calculator']);
  });
  it('leaves a team game its plain kind when every kind it cited is dropped, and keeps one it is not dropped from', async () => {
    const team = (extra: object) => (): Promise<DraftReply> =>
      Promise.resolve({
        text: JSON.stringify({
          calculator: {
            ...ANSWER.calculator,
            type: 'teams',
            turnSeconds: 60,
            target: null,
            extraJson: JSON.stringify(extra),
            sources: [at(2, Q_TEAM)],
          },
        }),
        stop: 'end_turn',
        refusal: null,
      });
    const kinds = {
      pointKinds: [{ label: 'Winning', note: 'extra bonus', points: 1, to: 'self', sources: [at(2, Q_TEAM)] }],
    };
    const out = await draft(() => Promise.resolve(said(['calc:k1#0', ''])), ['calculator'], team(kinds));
    expect(out.cards.calculator).toMatchObject({ type: 'teams', kinds: [PLAIN_POINT_KIND] });
    const two = {
      pointKinds: [
        ...kinds.pointKinds,
        { label: 'Losing', note: 'a penalty', points: 1, to: 'minus', sources: [at(2, Q_TEAM)] },
      ],
    };
    const some = await draft(() => Promise.resolve(said(['calc:k1#0', ''])), ['calculator'], team(two));
    expect(some.cards.calculator).toMatchObject({ kinds: [{ label: 'Losing' }] });
    expect((some.cards.calculator as { kinds: unknown[] }).kinds).toHaveLength(1);
    const plainOnly = await draft(() => Promise.resolve(said()), ['calculator'], team({}));
    expect(claimsOf(plainOnly.cards)).toEqual([]);
    const kept = await draft(() => Promise.resolve(said(['calc:k1#0', 'a card guessed'])), ['calculator'], team(kinds));
    expect(kept.cards.calculator).toMatchObject({ kinds: [{ label: 'Winning' }] });
  });
});

describe('a line citing several quotes', () => {
  const two = (): Promise<DraftReply> =>
    Promise.resolve({
      text: JSON.stringify({
        scoring: {
          rules: [
            { text: 'Gather wooden pieces.', counts: null, outcome: null, sources: [at(2, Q_COINS), at(1, Q_HIDDEN)] },
            { text: 'Stop playing.', counts: null, outcome: 'win', sources: [at(2, Q_END)] },
          ],
        },
      }),
      stop: 'end_turn',
      refusal: null,
    });
  it('asks about each quote, with its own id and the line’s', async () => {
    const out = await cardsFrom(two, SRC, ['scoring']);
    expect(claimsOf(out.cards).map((c) => [c.id, c.line, c.quote])).toEqual([
      ['scoring:r1#0', 'scoring:r1', Q_COINS],
      ['scoring:r1#1', 'scoring:r1', Q_HIDDEN],
      ['scoring:r2#0', 'scoring:r2', Q_END],
    ]);
  });
  it('drops a quote that backs nothing alone, and the line stays on the others', async () => {
    const out = await draft(() => Promise.resolve(said(['scoring:r1#1', ''])), ['scoring'], two);
    expect(out.cards.scoring?.rules[0]?.sources).toEqual([at(2, Q_COINS)]);
    expect(out.unsourced).toEqual([]);
  });
  it('leaves the line out, listed once, when none of its quotes backs it', async () => {
    const out = await draft(() => Promise.resolve(said(['scoring:r1#0', ''], ['scoring:r1#1', ''])), ['scoring'], two);
    expect(out.cards.scoring?.rules.map((r) => [r.id, r.text])).toEqual([['r1', 'Stop playing.']]);
    expect(out.unsourced).toEqual([{ kind: 'scoring', text: 'Gather wooden pieces.', reason: UNBACKED }]);
  });
});

describe('keepBacked', () => {
  it('leaves a hands calculator’s rules alone, and nothing to keep leaves nothing', async () => {
    const hands = (): Promise<DraftReply> =>
      Promise.resolve({
        text: JSON.stringify({
          calculator: {
            ...ANSWER.calculator,
            type: 'hands',
            extraJson: JSON.stringify({
              handSides: ['North', 'South'],
              handRules: ['a', 'b'].map((id) => ({
                id,
                for: 'hand',
                whenJson: '[]',
                giveJson: '[]',
                countersJson: '[]',
                sources: [at(2, Q_COINS)],
              })),
            }),
            sources: [at(2, Q_END)],
          },
        }),
        stop: 'end_turn',
        refusal: null,
      });
    const out = await draft(() => Promise.resolve(said(['calc:a#0', ''])), ['calculator'], hands);
    expect(out.cards.calculator).toMatchObject({ rules: [{ id: 'a' }, { id: 'b' }] });
    expect(claimsOf(out.cards)).toEqual([]);
    expect(keepBacked({}, new Set(), [])).toEqual({ cards: {}, dropped: [], missing: [] });
  });
});

describe('requestBacks', () => {
  const claims: Claim[] = [{ kind: 'setup', id: 'setup:s1', line: 'setup:s1', text: 'Deal 5 tiles.', quote: Q_SETUP }];
  const clientOf = (create: ReturnType<typeof vi.fn>) => ({ messages: { create } }) as unknown as Anthropic;
  it('asks Sonnet at low effort, with only the id, line and quote of each claim', async () => {
    const create = vi.fn(() =>
      Promise.resolve({
        content: [{ type: 'text', text: '{"items":[]}' }],
        stop_reason: 'end_turn',
        stop_details: null,
      }),
    );
    const reply = await requestBacks(clientOf(create), claims, { timeoutMs: 12_345.9 });
    expect(reply).toEqual({ text: '{"items":[]}', stop: 'end_turn', refusal: null });
    const [body, options] = create.mock.calls[0] as unknown as [Record<string, unknown>, { timeout: number }];
    expect(options).toEqual({ timeout: 12_345 });
    expect(body).toMatchObject({
      model: 'claude-sonnet-5-6',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: BACKS_SCHEMA } },
      messages: [
        { role: 'user', content: JSON.stringify([{ id: 'setup:s1', text: 'Deal 5 tiles.', quote: Q_SETUP }]) },
      ],
    });
    expect(String(body.system)).toContain('empty string');
    expect(body.thinking).toBeUndefined();
  });
  it('sends with a whole millisecond left', async () => {
    const create = vi.fn(() => Promise.resolve({ content: [], stop_reason: 'end_turn', stop_details: null }));
    await requestBacks(clientOf(create), claims, { timeoutMs: 1 });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('the review pass, a second answer to the first draft', () => {
  const setupOf = async (ask: AskCards, review = true) =>
    (await cardsFrom(ask, SRC, ['setup'], { review })).cards.setup?.lines.map((l) =>
      l.text.map((t) => (typeof t === 'string' ? t : JSON.stringify(t))).join(' '),
    );
  const corrected = {
    setup: { ...ANSWER.setup, lines: [{ ...ANSWER.setup.lines[0], text: 'Deal 5 tiles to each player.' }] },
  };
  const reviewing =
    (second: (draft: string) => Promise<DraftReply>) =>
    (_src: WriteUpSource, kinds: readonly DraftKind[], _ms: number, draft?: string) =>
      draft === undefined ? asks(_src, kinds, _ms) : second(draft);

  it('asks again with the first answer and keeps the second', async () => {
    const seen: (string | undefined)[] = [];
    const ask: AskCards = async (src, kinds, ms, draft) => {
      seen.push(draft);
      return draft === undefined
        ? asks(src, kinds, ms)
        : { text: JSON.stringify(corrected), stop: 'end_turn', refusal: null };
    };
    expect(await setupOf(ask)).toEqual(['Deal 5 tiles to each player.']);
    expect(seen[0]).toBeUndefined();
    expect(seen[1]).toBe(JSON.stringify({ setup: ANSWER.setup }));
  });

  it('asks only once when the review is not asked for', async () => {
    const ask = vi.fn<AskCards>(asks);
    expect(await setupOf(ask, false)).toHaveLength(3);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('keeps the first draft when the second answer is cut off, though it reads as the cards', async () => {
    const cut = reviewing(() =>
      Promise.resolve({ text: JSON.stringify(corrected), stop: 'max_tokens', refusal: null }),
    );
    expect(await setupOf(cut)).toHaveLength(3);
  });

  it('keeps the first draft when the second answer fails, is cut off, is refused or is not the cards', async () => {
    const fail = reviewing(() => {
      return Promise.reject(new Error('boom'));
    });
    const cut = reviewing(() => Promise.resolve({ text: '{', stop: 'max_tokens', refusal: null }));
    const declined = reviewing(() => Promise.resolve({ text: '', stop: 'refusal', refusal: null }));
    const junk = reviewing(() => Promise.resolve({ text: '{"setup":5}', stop: 'end_turn', refusal: null }));
    for (const ask of [fail, cut, declined, junk]) expect(await setupOf(ask)).toHaveLength(3);
  });
});

describe('the setup card’s sentences beside its steps', () => {
  const source = { book: 1, page: 1, quote: 'Shuffle the deck.' };
  const line = { id: 's1', text: ['Shuffle.'], counts: null, level: null, starts: false, sources: [source] };
  const fact = { text: 'The youngest begins.', sources: [source, source] };
  const cards = { setup: { counts: [2], levels: false, lines: [line], starter: fact, startingTeam: fact } };

  it('are claims like the steps', () => {
    expect(claimsOf(cards).map((c) => c.id)).toEqual([
      'setup:s1#0',
      'setup:starter#0',
      'setup:starter#1',
      'setup:startingTeam#0',
      'setup:startingTeam#1',
    ]);
  });

  it('lose an unbacked quote, and go with their last one', () => {
    const unbacked = new Set(['setup:starter#0', 'setup:startingTeam#0', 'setup:startingTeam#1']);
    const out = keepBacked(cards, unbacked, claimsOf(cards));
    expect(out.cards.setup?.starter).toEqual({ ...fact, sources: [source] });
    expect(out.cards.setup).not.toHaveProperty('startingTeam');
    expect(out.dropped).toEqual([{ kind: 'setup', text: fact.text, reason: UNBACKED }]);
  });
});
