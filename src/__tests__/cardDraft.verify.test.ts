// verifyCards, part by part (split from cardDraft.test.ts).
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  citedIn,
  repeatedCitations,
  checkSources,
  DRAFT_KINDS,
  pagesOf,
  parseCards,
  sourceProblem,
  verifyCards,
  type DraftKind,
} from '../../api/_lib/cardDraft';
import { CARD_BOUNDS } from '../data/gameCards';
import type { WriteUpSource } from '../../api/_lib/writeUp';

// cardDraft.ts over a fake model: prompts, parsing, and dropping lines whose
// quote isn't on the cited page. Site answers: gameCardsGenerate.test.ts.

const BOOK = [
  '[Page 1]',
  'Each player takes a board and 5 tiles.',
  'The youngest player goes first, then play passes left.',
  '[Page 2]',
  'You score 1 point for every 3 coins you keep and 2 points for each',
  'building you built. The game ends when a player has 30 points; the',
  'player with the most points wins. Scores never go below zero.',
  'A de-',
  'velopment card is worth 4 points.',
  'A team turn lasts 60 seconds and the team to reach 25 points wins.',
].join('\n');
const SRC: WriteUpSource = { name: 'Azul', players: '2–4', dur: '30 min', description: 'Tiles.', rulebooks: [BOOK] };

const at = (page: number, quote: string, book = 1) => ({ book, page, quote });
const Q_SETUP = 'Each player takes a board and 5 tiles.';
const Q_FIRST = 'The youngest player goes first, then play passes left.';
const Q_COINS = 'You score 1 point for every 3 coins you keep and 2 points for each building you built.';
const Q_TEAM = 'A team turn lasts 60 seconds and the team to reach 25 points wins.';
const Q_END = 'The game ends when a player has 30 points; the player with the most points wins.';

const SETUP = {
  counts: [4, 2, 3, 3],
  lines: [
    {
      text: 'Give each player a board and {5} tiles.',
      counts: null,
      level: null,
      starts: false,
      sources: [at(1, Q_SETUP)],
    },
    { text: 'The youngest goes first.', counts: [2, 9], level: 'new', starts: true, sources: [at(1, Q_FIRST)] },
  ],
};
const SCORING = {
  rules: [
    { text: 'Score **1** point for every **3** coins.', counts: null, outcome: null, sources: [at(2, Q_COINS)] },
    { text: 'The game ends at **30** points.', counts: null, outcome: 'win', sources: [at(2, Q_END)] },
  ],
};
const CALC = {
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
};
const HOWTO = {
  lines: [
    { section: 'turn', text: 'Play passes to the left.', counts: null, level: null, sources: [at(1, Q_FIRST)] },
    { section: 'goal', text: 'Reach **30** points first.', counts: [2, 9], level: null, sources: [at(2, Q_END)] },
  ],
};
const calc = (over: Record<string, unknown>) => ({ ...CALC, ...over });
/** A line with its first source changed: another page, book or quote. */
const withSource = <T extends { sources: { book: number; page: number; quote: string }[] }>(
  line: T,
  over: Partial<{ book: number; page: number; quote: string }>,
): T => ({ ...line, sources: [{ ...line.sources[0], ...over }] });
const ALL = { setup: SETUP, scoring: SCORING, calculator: CALC, howto: HOWTO };

const verify = (answer: Record<string, unknown>, kinds: DraftKind[] = [...DRAFT_KINDS], src = SRC) => {
  const parsed = parseCards(JSON.stringify(answer), kinds);
  if ('refused' in parsed) throw new Error(parsed.refused);
  return verifyCards(parsed, src, kinds);
};

describe('verifyCards: a part longer than its limit', () => {
  /** A word for `n`, in letters: a figure in a line would have to be in its quote. */
  const word = (n: number): string => (n < 26 ? '' : word(Math.floor(n / 26) - 1)) + String.fromCharCode(97 + (n % 26));
  /** `n` copies of `line`, each with its own word in its text: "(a)", "(b)", … "(ba)". */
  const numbered = <T extends { text: string }>(line: T, n: number) =>
    Array.from({ length: n }, (_, i) => ({ ...line, text: `${line.text.replace(/\.$/, '')} (${word(i)}).` }));

  it('keeps the first 80 setup lines and lists the rest as dropped, never losing the card', () => {
    const lines = numbered({ ...SETUP.lines[0], text: 'Each player takes a board.' }, 82);
    const { cards, unsourced, missing } = verify({ setup: { counts: [2, 3, 4], lines } }, ['setup']);
    expect(missing).toEqual([]);
    expect(cards.setup?.lines).toHaveLength(80);
    expect(cards.setup?.lines.at(-1)?.text).toEqual(['Each player takes a board (cb).']);
    expect(unsourced).toEqual([
      { kind: 'setup', text: 'Each player takes a board (cc).', reason: "it is past the card's 80 lines" },
      { kind: 'setup', text: 'Each player takes a board (cd).', reason: "it is past the card's 80 lines" },
    ]);
  });

  it('keeps the first 40 scoring rules, the end rule among them, and lists the rest as dropped', () => {
    const rules = [...numbered(SCORING.rules[0], 41), { ...SCORING.rules[1], text: 'The game ends at **30** points.' }];
    const { cards, unsourced } = verify({ scoring: { rules } }, ['scoring']);
    expect(cards.scoring?.rules).toHaveLength(40);
    expect(cards.scoring?.rules.at(-1)?.text).toBe('Score **1** point for every **3** coins (an).');
    expect(unsourced.map((d) => [d.kind, d.text, d.reason])).toEqual([
      ['scoring', 'Score **1** point for every **3** coins (ao).', "it is past the card's 40 lines"],
      ['scoring', 'The game ends at **30** points.', "it is past the card's 40 lines"],
    ]);
  });

  it('counts a dropped line against no limit: one that fails its check leaves room for the next', () => {
    const bad = withSource(SCORING.rules[0], { quote: 'Not on the page at all, here.' });
    const rules = [bad, ...numbered(SCORING.rules[0], 40)];
    const { cards, unsourced } = verify({ scoring: { rules } }, ['scoring']);
    expect(cards.scoring?.rules).toHaveLength(40);
    expect(unsourced).toHaveLength(1);
    expect(unsourced[0]?.reason).not.toContain('past');
  });

  it('keeps the first 80 How to play lines in section order and lists the rest as dropped', () => {
    const forget = numbered({ ...HOWTO.lines[0], section: 'forget', text: 'Play passes to the left.' }, 80);
    const goal = { ...HOWTO.lines[1], counts: null };
    const { cards, unsourced, missing } = verify({ howto: { lines: [...forget, goal] } }, ['howto']);
    expect(missing).toEqual([]);
    expect(cards.howto?.lines).toHaveLength(80);
    expect(cards.howto?.lines[0]).toMatchObject({ id: 'h1', section: 'goal' });
    expect(cards.howto?.lines.at(-1)).toMatchObject({ id: 'h80', text: 'Play passes to the left (ca).' });
    expect(unsourced).toEqual([
      { kind: 'howto', text: 'Play passes to the left (cb).', reason: "it is past the card's 80 lines" },
    ]);
  });
});

describe('verifyCards: the setup card', () => {
  it('stores each sourced line with its page, quote and blue segments, and the counts the card covers', () => {
    const { cards, unsourced, missing } = verify({ setup: SETUP }, ['setup']);
    expect(unsourced).toEqual([]);
    expect(missing).toEqual([]);
    expect(cards.setup).toEqual({
      counts: [2, 3, 4],
      levels: true,
      lines: [
        {
          id: 's1',
          text: ['Give each player a board and ', { n: '5' }, ' tiles.'],
          counts: null,
          level: null,
          starts: false,
          sources: [{ book: 1, page: 1, quote: Q_SETUP }],
        },
        {
          id: 's2',
          text: ['The youngest goes first.'],
          counts: [2],
          level: 'new',
          starts: true,
          sources: [{ book: 1, page: 1, quote: Q_FIRST }],
        },
      ],
    });
  });
  it('says levels is false when every line is for both', () => {
    const lines = SETUP.lines.map((l) => ({ ...l, level: null }));
    expect(verify({ setup: { ...SETUP, lines } }, ['setup']).cards.setup).toMatchObject({ levels: false });
  });
  it('drops a line whose quote fails, lists it, and numbers the rest without a gap', () => {
    const bad = {
      text: 'Each player gets 7 tiles.',
      counts: null,
      level: null,
      starts: false,
      sources: [at(1, 'Each player gets 7 tiles at the start')],
    };
    const { cards, unsourced } = verify({ setup: { ...SETUP, lines: [bad, ...SETUP.lines] } }, ['setup']);
    expect(unsourced).toEqual([
      { kind: 'setup', text: 'Each player gets 7 tiles.', reason: 'its quote is not on page 1 of rulebook 1' },
    ]);
    expect((cards.setup as { lines: { id: string }[] }).lines.map((l) => l.id)).toEqual(['s1', 's2']);
  });
  it('drops a line for a count the card does not cover, or with a link or no words', () => {
    const lines = [
      { ...SETUP.lines[0], counts: [8] },
      { ...SETUP.lines[0], text: 'See https://example.com for tiles' },
      { ...SETUP.lines[0], text: '  ' },
      SETUP.lines[0],
    ];
    const { cards, unsourced } = verify({ setup: { ...SETUP, lines } }, ['setup']);
    expect(unsourced.map((u) => u.reason)).toEqual([
      'it is for no player count the card covers',
      'the line holds a link, an address or an @name',
      'the line is blank',
    ]);
    expect((cards.setup as { lines: unknown[] }).lines).toHaveLength(1);
  });
  it('has no card when no line survives or no count is given', () => {
    const none = { ...SETUP, lines: [withSource(SETUP.lines[0], { page: 2 })] };
    expect(verify({ setup: none }, ['setup'])).toMatchObject({ cards: {}, missing: ['setup'] });
    const noPlayers = { ...SRC, players: null };
    const bad = verify({ setup: { ...SETUP, counts: [0, 99] } }, ['setup'], noPlayers);
    expect(bad.missing).toEqual(['setup']);
    expect(bad.unsourced).toContainEqual({ kind: 'setup', text: 'Setup card', reason: 'it names no player counts' });
  });

  it('takes the counts from the game’s players line when the rulebook names none', () => {
    const counts = (src: WriteUpSource) =>
      (verify({ setup: { ...SETUP, counts: [] } }, ['setup'], src).cards.setup as { counts: number[] }).counts;
    expect(counts(SRC)).toEqual([2, 3, 4]);
    expect(counts({ ...SRC, players: '4' })).toEqual([4]);
  });
});

describe('verifyCards: the scoring rules', () => {
  it('stores each rule with its page and quote, the game-end rule marked', () => {
    expect(verify({ scoring: SCORING }, ['scoring']).cards.scoring).toEqual({
      rules: [
        {
          id: 'r1',
          text: 'Score **1** point for every **3** coins.',
          counts: null,
          outcome: null,
          sources: [{ book: 1, page: 2, quote: Q_COINS }],
        },
        {
          id: 'r2',
          text: 'The game ends at **30** points.',
          counts: null,
          outcome: 'win',
          sources: [{ book: 1, page: 2, quote: Q_END }],
        },
      ],
    });
  });
  it('keeps the counts of a rule for some players, sorted and without repeats', () => {
    const rules = [{ ...SCORING.rules[0], counts: [3, 2, 3] }, SCORING.rules[1]];
    const stored = verify({ scoring: { rules } }, ['scoring']).cards.scoring as {
      rules: { counts: number[] | null }[];
    };
    expect(stored.rules.map((r) => r.counts)).toEqual([[2, 3], null]);
  });
  it('holds a rule’s counts to the setup card drafted with it, and drops a rule left with none', () => {
    const rules = [
      { ...SCORING.rules[0], counts: [2, 4, 5] },
      { ...SCORING.rules[1], counts: [99, 0] },
    ];
    const { cards, unsourced } = verify({ setup: SETUP, scoring: { rules } }, ['setup', 'scoring']);
    expect((cards.scoring as { rules: { counts: number[] | null }[] }).rules.map((r) => r.counts)).toEqual([[2, 4]]);
    expect(unsourced.map((u) => u.reason)).toEqual(['it is for no player count the card covers']);
  });
  it('holds counts only to 1 up to the most a card lists when no setup card is drafted with them', () => {
    const rules = [{ ...SCORING.rules[0], counts: [0, 5, 99] }];
    const stored = verify({ scoring: { rules } }, ['scoring']).cards.scoring as {
      rules: { counts: number[] | null }[];
    };
    expect(stored.rules.map((r) => r.counts)).toEqual([[5]]);
  });
  it('treats a rule with no counts in Claude’s answer as for every count', () => {
    const rules = SCORING.rules.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'counts')));
    const stored = verify({ scoring: { rules } }, ['scoring']).cards.scoring as {
      rules: { counts: number[] | null }[];
    };
    expect(stored.rules.map((r) => r.counts)).toEqual([null, null]);
  });
  it('keeps the outcome of every line that ends the game, a second one too', () => {
    const rules = SCORING.rules.map((r, i) => ({ ...r, outcome: i === 0 ? 'win' : 'lose' }));
    const stored = verify({ scoring: { rules } }, ['scoring']).cards.scoring as {
      rules: { outcome: string | null }[];
    };
    expect(stored.rules.map((r) => r.outcome)).toEqual(['win', 'lose']);
  });
  it('drops a rule with a quote that fails or markup that is not closed', () => {
    const rules = [
      withSource(SCORING.rules[0], { quote: 'You score 2 points for every 3 coins you keep' }),
      { ...SCORING.rules[0], text: 'Score **1 point.' },
      SCORING.rules[1],
    ];
    const { cards, unsourced } = verify({ scoring: { rules } }, ['scoring']);
    expect(unsourced.map((u) => [u.kind, u.reason])).toEqual([
      ['scoring', 'its quote is not on page 2 of rulebook 1'],
      ['scoring', 'its bold or blue markup is not closed'],
    ]);
    expect((cards.scoring as { rules: { id: string }[] }).rules.map((r) => r.id)).toEqual(['r1']);
  });
  it('has no card when nothing is left', () => {
    expect(verify({ scoring: { rules: [] } }, ['scoring']).missing).toEqual(['scoring']);
  });
});

describe('verifyCards: the calculator', () => {
  const run = (over: Record<string, unknown>) => verify({ calculator: calc(over) }, ['calculator']);

  it('stores a scoreboard with the rulebook’s own target, direction, start and negatives', () => {
    expect(run({}).cards.calculator).toEqual({
      type: 'scoreboard',
      target: 30,
      rounds: null,
      direction: 'high',
      start: 0,
      negatives: false,
      targetByCount: null,
      tokens: null,
      sources: [at(2, Q_END)],
    });
  });
  it('drops a scoreboard whose source fails or is missing, or that leaves out what the rulebook decides', () => {
    expect(run({ sources: [at(1, 'Scores never go below zero')] }).unsourced).toEqual([
      { kind: 'calculator', text: 'Score Calculator: scoreboard', reason: 'its quote is not on page 1 of rulebook 1' },
    ]);
    expect(run({ sources: [] }).unsourced[0].reason).toBe('it cites no rulebook page');
    for (const over of [{ direction: null }, { start: null }, { negatives: null }]) {
      expect(run(over)).toMatchObject({ cards: {}, missing: ['calculator'] });
      expect(run(over).unsourced[0].reason).toBe('it leaves out who wins, the start or negatives');
    }
  });
  it('stores teams with their source', () => {
    expect(run({ type: 'teams', target: 25, turnSeconds: 60, sources: [at(2, Q_TEAM)] }).cards.calculator).toEqual({
      type: 'teams',
      target: 25,
      turnSeconds: 60,
      unit: 'points',
      turns: 3,
      turnsLabel: 'Turns each',
      kinds: [
        {
          id: 'points',
          label: 'Points',
          note: '1 point each',
          points: 1,
          to: 'self',
          sources: [],
        },
      ],
      names: null,
      bands: null,
      twoPlayer: null,
      sources: [at(2, Q_TEAM)],
    });
    expect(run({ type: 'teams', sources: [] }).missing).toEqual(['calculator']);
  });
  it('stores a score sheet with its categories, a rate where the rulebook gives one', () => {
    const categories = [
      { label: 'Coins', count: 3, points: 1, sources: [at(2, Q_COINS)] },
      { label: 'Buildings', count: null, points: null, sources: [at(2, 'for each building you built')] },
      { label: 'Invented', count: null, points: null, sources: [at(2, 'a bonus for the longest road')] },
    ];
    const { cards, unsourced } = run({ type: 'sheet', categories, sources: [] });
    expect(cards.calculator).toEqual({
      type: 'sheet',
      direction: 'high',
      categories: [
        {
          id: 'c1',
          label: 'Coins',
          rate: { count: 3, points: 1 },
          held: null,
          sources: [{ book: 1, page: 2, quote: Q_COINS }],
        },
        {
          id: 'c2',
          label: 'Buildings',
          rate: null,
          held: null,
          sources: [{ book: 1, page: 2, quote: 'for each building you built' }],
        },
      ],
    });
    expect(unsourced).toEqual([
      { kind: 'calculator', text: 'Invented', reason: 'its quote is not on page 2 of rulebook 1' },
    ]);
  });
  it('drops a category with a half-given or empty rate or a label that is blank, and a sheet with none left', () => {
    const base = { label: 'Coins', count: 3, points: 1, sources: [at(2, Q_COINS)] };
    const bad = [
      { ...base, points: null },
      { ...base, count: null },
      { ...base, count: 0 },
      { ...base, label: ' ' },
      { ...base, label: 'x'.repeat(41) },
    ];
    const out = run({ type: 'sheet', categories: bad, sources: [] });
    expect(out.unsourced.map((u) => u.reason)).toEqual([
      'its rate is half given',
      'its rate is half given',
      'its rate counts fewer than one',
      'the category is blank',
      'the category is longer than 40 characters',
      'no category is sourced',
    ]);
    expect(out.missing).toEqual(['calculator']);
    expect(run({ type: 'sheet', categories: [base], direction: null, sources: [] }).unsourced[0].reason).toBe(
      'it does not say who wins',
    );
  });
  it('says a rate or a number above the greatest a card holds is too big, never that it is fewer than one', () => {
    const base = { label: 'Coins', count: 3, points: 1, sources: [at(2, Q_COINS)] };
    const out = run({ type: 'sheet', categories: [{ ...base, count: 200000 }], sources: [] });
    expect(out.unsourced[0].reason).toBe('its rate counts more than 100000');
    expect(run({ type: 'scoreboard', rounds: 200000, sources: [at(2, Q_COINS)] }).unsourced[0].reason).toBe(
      'its rounds are more than 100000',
    );
  });
  it('allows a rate of negative points, and a low-wins sheet', () => {
    const categories = [{ label: 'Debt', count: 1, points: -2, sources: [at(2, Q_COINS)] }];
    expect(run({ type: 'sheet', direction: 'low', categories }).cards.calculator).toMatchObject({
      direction: 'low',
      categories: [{ rate: { count: 1, points: -2 } }],
    });
  });
  it('stores none with its why and needs-custom with its reason, a failing source only dropped', () => {
    expect(run({ type: 'none', why: ' A party game with no points. ', sources: [] }).cards.calculator).toEqual({
      type: 'none',
      why: 'A party game with no points.',
      sources: [],
    });
    const custom = run({
      type: 'needs-custom',
      reason: 'A campaign with a sheet.',
      sources: [at(1, 'made up words on a page here')],
    });
    expect(custom.cards.calculator).toEqual({ type: 'needs-custom', reason: 'A campaign with a sheet.', sources: [] });
    expect(custom.unsourced).toEqual([
      { kind: 'calculator', text: 'A campaign with a sheet.', reason: 'its quote is not on page 1 of rulebook 1' },
    ]);
    const good = run({ type: 'needs-custom', reason: 'Why.', sources: [at(2, 'Scores never go below zero')] });
    expect(good.cards.calculator).toMatchObject({ sources: [at(2, 'Scores never go below zero')] });
    expect(good.unsourced).toEqual([]);
    const noWhy = run({ type: 'none', why: '', sources: [] });
    expect(noWhy.unsourced[0].reason).toBe('the reason is blank');
    expect(noWhy.missing).toEqual(['calculator']);
    expect(run({ type: 'needs-custom', reason: '', why: 'wrong field' }).missing).toEqual(['calculator']);
  });
});

describe('verifyCards: the kinds asked for', () => {
  it('stores each kind asked for and nothing else', () => {
    const out = verify(ALL);
    expect(Object.keys(out.cards)).toEqual(['setup', 'scoring', 'calculator', 'howto']);
    expect(out.missing).toEqual([]);
    expect(Object.keys(verify({ scoring: SCORING }, ['scoring']).cards)).toEqual(['scoring']);
  });
  it('quotes the second rulebook by its own number', () => {
    const src = { ...SRC, rulebooks: ['[Page 1]\nFirst book words here ok.', BOOK] };
    const rules = [withSource(SCORING.rules[0], { book: 2 }), withSource(SCORING.rules[1], { book: 1 })];
    const out = verify({ scoring: { rules } }, ['scoring'], src);
    expect(
      (out.cards.scoring as { rules: { sources: { quote: string }[] }[] }).rules.map((r) => r.sources[0].quote),
    ).toEqual([Q_COINS]);
    expect(out.unsourced[0].reason).toBe('rulebook 1 has no page 2');
  });
});

describe('verifyCards: the How to play lines', () => {
  const run = (lines: Record<string, unknown>[], kinds: DraftKind[] = ['howto']) =>
    verify({ howto: { lines }, ...(kinds.includes('setup') ? { setup: SETUP } : {}) }, kinds);
  const line = (over: Record<string, unknown>) => ({ ...HOWTO.lines[0], ...over });
  const quoted = (quote: string) => withSource(HOWTO.lines[0], { quote });

  it('stores the lines in the order of the sections, each numbered in that order', () => {
    const out = run(HOWTO.lines);
    expect(out.cards.howto).toEqual({
      lines: [
        {
          id: 'h1',
          section: 'goal',
          phase: null,
          text: 'Reach **30** points first.',
          counts: [2, 9],
          level: null,
          sources: [{ book: 1, page: 2, quote: Q_END }],
        },
        {
          id: 'h2',
          section: 'turn',
          phase: null,
          text: 'Play passes to the left.',
          counts: null,
          level: null,
          sources: [{ book: 1, page: 1, quote: Q_FIRST }],
        },
      ],
    });
  });
  it("keeps the counts a line is for within the setup card's when one is drafted with it, and drops a line left with none", () => {
    const out = run([line({ counts: [4, 9] }), line({ counts: [9] })], ['setup', 'howto']);
    expect((out.cards.howto as { lines: { counts: number[] }[] }).lines.map((l) => l.counts)).toEqual([[4]]);
    expect(out.unsourced).toContainEqual({
      kind: 'howto',
      text: 'Play passes to the left.',
      reason: 'it is for no player count the card covers',
    });
  });
  it('drops a line whose quote is not on its page, whose markup is not closed or whose text is not plain', () => {
    const out = run([
      quoted('Nothing like this is written on the page at all.'),
      line({ text: 'Reach **30 points.', sources: [at(2, Q_END)] }),
      line({ text: 'See https://example.com now.' }),
      line({}),
    ]);
    expect((out.cards.howto as { lines: unknown[] }).lines).toHaveLength(1);
    expect(out.unsourced.map((u) => u.kind)).toEqual(['howto', 'howto', 'howto']);
    expect(out.unsourced[1].reason).toBe('its bold or blue markup is not closed');
  });
  it('sorts a line’s counts, drops repeats, and keeps only 1 up to the most a card allows', () => {
    const max = CARD_BOUNDS.countsMax;
    const out = run([line({ counts: [max, 3, 0, 3, max + 1, 1, 2] })]);
    expect((out.cards.howto as { lines: { counts: number[] }[] }).lines[0].counts).toEqual([1, 2, 3, max]);
  });
  it('keeps the level a line is for', () => {
    const out = run([line({ level: 'experienced' }), line({ level: 'new' })]);
    expect((out.cards.howto as { lines: { level: string }[] }).lines.map((l) => l.level)).toEqual([
      'experienced',
      'new',
    ]);
  });
  it('refuses a level that is neither new nor experienced', () => {
    const bad = { howto: { lines: [line({ level: 'expert' })] } };
    expect(parseCards(JSON.stringify(bad), ['howto'])).toHaveProperty('refused');
    const ok = { howto: { lines: [line({ level: 'new' })] } };
    expect(parseCards(JSON.stringify(ok), ['howto'])).not.toHaveProperty('refused');
  });
  it('is missing when no line survives', () => {
    expect(run([quoted('Nothing like this is written on the page at all.')])).toMatchObject({
      cards: {},
      missing: ['howto'],
    });
  });
});

describe('citedIn', () => {
  const a = at(1, 'A.');
  const b = at(2, 'B.');
  const c = at(3, 'C.', 2);
  it('finds the places under every sources list, however deep', () => {
    const cards = { setup: { lines: [{ sources: [a, b] }, { sources: [] }] }, calculator: { sources: [c] } };
    expect(citedIn(cards)).toEqual([a, b, c]);
  });
  it('takes only a sources list: other arrays, and a sources that is not a list, are not places', () => {
    expect(citedIn({ counts: [1, 2], sources: 'abc', nested: { sources: { book: 1 } }, text: 'sources' })).toEqual([]);
    expect(citedIn(null)).toEqual([]);
    expect(citedIn('sources')).toEqual([]);
  });
});

describe('a source that crosses a page break', () => {
  const books = [
    pagesOf(
      [
        '[Page 9]',
        'Draw two cards. When the deck of',
        'action cards runs',
        'PAGE FOOTER',
        '[Page 10]',
        'out, shuffle the discard pile into a new deck. Then draw.',
      ].join('\n'),
    ),
  ];
  const over = (quote: string, page = 9) => ({ book: 1, page, endPage: page + 1, quote });
  const whole = 'When the deck of action cards runs out, shuffle the discard pile into a new deck.';

  it('stands when its words run over the break, a footer between them or not', () => {
    expect(sourceProblem(books, over(whole))).toBeNull();
    expect(sourceProblem(books, over('runs PAGE FOOTER out'))).toBeNull();
  });

  it('fails when its words are all on one side of the break', () => {
    for (const quote of ['Draw two cards.', 'shuffle the discard pile into a new deck.', 'Then draw.']) {
      expect(sourceProblem(books, over(quote))).toBe('its quote is not across pages 9 and 10 of rulebook 1');
    }
  });

  it('fails when a page is missing', () => {
    expect(sourceProblem(books, over(whole, 8))).toBe('rulebook 1 has no page 8');
    expect(sourceProblem(books, over(whole, 10))).toBe('rulebook 1 has no page 11');
  });

  it('keeps its second page when it stands', () => {
    expect(checkSources(books, [over(whole)])).toEqual({ sources: [over(whole)], problem: null });
  });

  it('counts its sentences on both pages against a repeat, and as cited on both', () => {
    const found = repeatedCitations({
      setup: { lines: [{ text: 'A', sources: [{ book: 1, page: 9, first: 2, endPage: 10, last: 1 }] }] },
      scoring: {
        rules: [
          { text: 'B', sources: [{ book: 1, page: 10, first: 1, last: 1 }] },
          { text: 'C', sources: [{ book: 1, page: 9, first: 2, last: 2 }] },
          { text: 'D', sources: [{ book: 1, page: 10, first: 2, last: 2 }] },
        ],
      },
    });
    expect(found.get('scoring')).toContain('- "B"');
    expect(found.get('scoring')).toContain('- "C"');
    expect(found.get('scoring')).not.toContain('- "D"');
  });
});

describe('a source that crosses a page break, read both ways', () => {
  const books = [
    pagesOf('[Page 1]\nShuffle the dis-\ncard pile, then ev-\n[Page 2]\nery player draws from the sup-\nply twice.'),
  ];

  it('closes up words hyphenated inside either page and at the break', () => {
    const quote = 'Shuffle the discard pile, then every player draws from the supply twice.';
    expect(sourceProblem(books, { book: 1, page: 1, endPage: 2, quote })).toBeNull();
  });

  it('trims its quote, and a one-page source gains no second page', () => {
    const quote = 'Shuffle the discard pile, then';
    expect(checkSources(books, [{ book: 1, page: 1, quote: ` ${quote} ` }]).sources).toStrictEqual([
      { book: 1, page: 1, quote },
    ]);
  });

  it('keeps the words it was given where the answer names no first or last sentence', () => {
    const quote = 'Each player takes a board and 5 tiles.';
    for (const range of [{ first: 1 }, { last: 1 }]) {
      const line = { ...SETUP.lines[0], sources: [{ ...at(1, quote), ...range }] };
      const drafted = verify({ setup: { ...SETUP, lines: [line] } }, ['setup']);
      expect(drafted.cards.setup?.lines[0]?.sources).toStrictEqual([{ book: 1, page: 1, quote }]);
    }
  });
});

describe('repeatedCitations', () => {
  const src = (first: number, last = first, page = 1) => [{ book: 1, page, first, last }];
  const line = (text: string, sources: ReturnType<typeof src>) => ({ text, sources });

  it('tells a later part the lines that cite a sentence an earlier part cites, and the earlier part nothing', () => {
    const found = repeatedCitations({
      setup: { lines: [line('Deal five cards.', src(2)), line('Shuffle.', src(1))] },
      scoring: { rules: [line('Most cards wins.', src(9))] },
      howto: { lines: [line('Draw a card, then play one.', src(3, 4)), line('Each player has five cards.', src(2))] },
    });
    expect([...found.keys()]).toEqual(['howto']);
    expect(found.get('howto')).toContain(
      '- "Each player has five cards." cites a sentence that this SETUP line cites too: "Deal five cards."',
    );
    expect(found.get('howto')).not.toContain('Draw a card');
  });
  it('reads a range of sentences, and one on another page is not the same sentence', () => {
    const found = repeatedCitations({
      setup: { lines: [line('A', src(2, 4))] },
      scoring: { rules: [line('B', src(4)), line('C', src(2, 2, 2)), line('D', src(5))] },
    });
    expect(found.get('scoring')).toContain('- "B" cites a sentence that this SETUP line cites too: "A"');
    expect(found.get('scoring')).not.toContain('"C"');
    expect(found.get('scoring')).not.toContain('"D"');
  });
  it('finds nothing in one part, in a calculator, or in parts with no sources', () => {
    expect(repeatedCitations({ setup: { lines: [line('A', src(1)), line('B', src(1))] } }).size).toBe(0);
    expect(
      repeatedCitations({ calculator: { type: 'none' }, howto: { lines: [{ text: 'x', sources: [] }] } }).size,
    ).toBe(0);
    expect(repeatedCitations({}).size).toBe(0);
  });
  it('words the finding exactly, and lists at most 20', () => {
    const one = repeatedCitations({
      setup: { lines: [line('A', src(1))] },
      scoring: { rules: [line('B', src(1))] },
    });
    expect(one.get('scoring')).toBe(
      'Found by the code: lines of this part that cite a rulebook sentence that a line of an earlier part cites too. Where one only repeats the other\'s rule, remove it from this part (the earlier part keeps it); where it adds something of its own, keep it and leave the other alone.\n<repeated-citations>\n- "B" cites a sentence that this SETUP line cites too: "A"\n</repeated-citations>',
    );
    const many = repeatedCitations({
      setup: { lines: Array.from({ length: 25 }, (_, i) => line(`S${i}`, src(i + 1))) },
      scoring: { rules: Array.from({ length: 25 }, (_, i) => line(`R${i}`, src(i + 1))) },
    });
    expect(many.get('scoring')!.match(/^- "R/gm)).toHaveLength(20);
  });
  it('lists a repeated line once for each earlier line it repeats', () => {
    const found = repeatedCitations({
      setup: { lines: [line('One', src(1)), line('Two', src(2))] },
      howto: { lines: [line('Both', src(1, 2))] },
    });
    expect(found.get('howto')!.match(/^- "Both"/gm)).toHaveLength(2);
  });
});
