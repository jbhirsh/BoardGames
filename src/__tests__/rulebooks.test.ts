// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  cardBooks,
  rulebooks,
  rulebookPath,
  citedPageParam,
  chatParts,
  chatScope,
  rulesPathFor,
  starterQuestions,
} from '../utils/rulebooks';
import { initialFilterState } from '../data/initialFilterState';
import { COLLECTION } from './helpers/collection';
import { quickGame } from './testData';
import type { Game, SubGame } from '../data/types';

const sub = (over: Partial<SubGame>): SubGame => ({
  name: 'Sub',
  slug: 'sub',
  kind: 'card-game',
  players: '2',
  min: 2,
  max: 2,
  dur: '5 min',
  mins: 5,
  short: 'A sub-game.',
  yt: 'how to play sub',
  ...over,
});

describe('rulebooks', () => {
  it("leaves out the game's own tab while it has no rulebook", () => {
    const noBook = { ...quickGame, rules: undefined };
    expect(rulebooks(noBook).map((b) => b.label)).toEqual([]);
    expect(rulebooks(quickGame).map((b) => b.label)).toEqual(['Base game']);
  });

  it("is just the game's own rulebook when nothing is inside it", () => {
    expect(rulebooks(quickGame)).toEqual([
      { label: 'Base game', name: 'Quick Game', short: 'A quick card game.', pdf: '/rules/quick-game.pdf' },
    ]);
  });

  it("lists each game inside that has a rulebook, after the game's own", () => {
    const game: Game = {
      ...quickGame,
      subgames: [
        sub({ name: 'Expansion', slug: 'exp', kind: 'expansion', rules: '/rules/quick-game.exp.pdf' }),
        sub({ name: 'In the box', slug: 'box', kind: 'expansion' }),
      ],
    };
    expect(rulebooks(game)).toEqual([
      { label: 'Base game', name: 'Quick Game', short: 'A quick card game.', pdf: '/rules/quick-game.pdf' },
      {
        part: 'exp',
        label: 'Expansion',
        name: 'Expansion',
        short: 'A sub-game.',
        pdf: '/rules/quick-game.exp.pdf',
        kind: 'expansion',
      },
    ]);
  });

  it("calls a deck's own sheet the overview, but not when anything inside is an add-on", () => {
    const deck: Game = { ...quickGame, subgames: [sub({ rules: '/rules/quick-game.sub.pdf' })] };
    expect(rulebooks(deck)[0].label).toBe('Overview');
    const mixed: Game = { ...quickGame, subgames: [sub({}), sub({ slug: 'ext', kind: 'extension' })] };
    expect(rulebooks(mixed)[0].label).toBe('Base game');
  });
});

describe('rulebookPath', () => {
  it('points at the game, or at one of its rulebooks', () => {
    expect(rulebookPath('catan')).toBe('/rules/catan');
    expect(rulebookPath('catan', 'cities-and-knights')).toBe('/rules/catan/cities-and-knights');
  });

  it('asks the reader for a page in the query', () => {
    expect(rulebookPath('catan', undefined, 5)).toBe('/rules/catan?page=5');
    expect(rulebookPath('catan', 'cities-and-knights', 12)).toBe('/rules/catan/cities-and-knights?page=12');
  });
});

describe('citedPageParam', () => {
  it.each([
    ['?page=5', 5],
    ['?page=1234', 1234],
    ['?x=1&page=7', 7],
    ['', null],
    ['?page=', null],
    ['?page=0', null],
    ['?page=05', null],
    ['?page=-2', null],
    ['?page=2.5', null],
    ['?page=five', null],
    ['?page=12345', null],
  ] as const)('reads %j as %j', (search, page) => {
    expect(citedPageParam(search)).toBe(page);
  });
});

describe('chatParts', () => {
  const withRules = (slug: string, kind: SubGame['kind']) =>
    sub({ name: slug, slug, kind, rules: `/rules/quick-game.${slug}.pdf` });

  it("reads only the open game's rulebook for a deck, and none on the overview", () => {
    const deck: Game = {
      ...quickGame,
      subgames: [withRules('euchre', 'card-game'), withRules('speed', 'card-game'), sub({ slug: 'none' })],
    };
    const [overview, euchre] = rulebooks(deck);
    expect(chatParts(deck, overview)).toEqual([]);
    expect(chatParts(deck, euchre)).toEqual(['euchre']);
  });

  it("reads only the open add-on's rulebook, and none on the base game tab", () => {
    const game: Game = { ...quickGame, subgames: [withRules('ext', 'extension'), withRules('exp', 'expansion')] };
    const [base, ext, exp] = rulebooks(game);
    expect(chatParts(game, base)).toEqual([]);
    expect(chatParts(game, ext)).toEqual(['ext']);
    expect(chatParts(game, exp)).toEqual(['exp']);
  });

  it('reads nothing extra for a game with nothing inside', () => {
    expect(chatParts(quickGame, rulebooks(quickGame)[0])).toEqual([]);
  });
});

describe("a game's further rulebooks", () => {
  const more = [
    { slug: 'game-2', label: 'Game 2', pdf: '/rules/quick-game.game-2.pdf' },
    { slug: 'game-3', label: 'Game 3', pdf: '/rules/quick-game.game-3.pdf' },
  ];

  it('come after its own, which takes the label it names', () => {
    const game: Game = { ...quickGame, rulesLabel: 'Game 1', moreRules: more };
    expect(rulebooks(game)).toEqual([
      { label: 'Game 1', name: 'Quick Game', short: 'A quick card game.', pdf: '/rules/quick-game.pdf' },
      {
        part: 'game-2',
        label: 'Game 2',
        name: 'Quick Game: Game 2',
        short: 'A quick card game.',
        pdf: '/rules/quick-game.game-2.pdf',
      },
      {
        part: 'game-3',
        label: 'Game 3',
        name: 'Quick Game: Game 3',
        short: 'A quick card game.',
        pdf: '/rules/quick-game.game-3.pdf',
      },
    ]);
  });

  it("go to the rules assistant up to the one on screen, and all of them for an add-on's tab", () => {
    const exp = sub({ name: 'Box', slug: 'box', kind: 'expansion', rules: '/rules/quick-game.box.pdf' });
    const game: Game = { ...quickGame, moreRules: more, subgames: [exp] };
    const [base, game2, game3, box] = rulebooks(game);
    expect(chatParts(game, base)).toEqual([]);
    expect(chatParts(game, game2)).toEqual(['game-2']);
    expect(chatParts(game, game3)).toEqual(['game-2', 'game-3']);
    expect(chatParts(game, box)).toEqual(['game-2', 'game-3', 'box']);
  });

  it('sends a deck game only its own part', () => {
    const deck: Game = {
      ...quickGame,
      subgames: [
        sub({ slug: 'speed', rules: '/rules/quick-game.speed.pdf' }),
        sub({ slug: 'golf', rules: '/rules/quick-game.golf.pdf' }),
      ],
    };
    const books = rulebooks(deck);
    expect(books.slice(1).map((b) => chatParts(deck, b))).toEqual([['speed'], ['golf']]);
  });
});

describe('a deck, whatever else the game has', () => {
  it("sends a deck game only its own part, never the game's further rulebooks", () => {
    const deck: Game = {
      ...quickGame,
      moreRules: [{ slug: 'g2', label: 'Game 2', pdf: '/rules/quick-game.g2.pdf' }],
      subgames: [
        sub({ slug: 'speed', rules: '/rules/quick-game.speed.pdf' }),
        sub({ slug: 'golf', rules: '/rules/quick-game.golf.pdf' }),
      ],
    };
    const speed = rulebooks(deck).find((b) => b.part === 'speed')!;
    expect(chatParts(deck, speed)).toEqual(['speed']);
    expect(chatScope(deck, speed)).toBe(`Reading ${speed.label}…`);
  });

  it("names the game's own rulebook for a deck overview when it is the only one", () => {
    const deck: Game = { ...quickGame, subgames: [sub({ slug: 'speed' }), sub({ slug: 'golf' })] };
    const books = rulebooks(deck);
    expect(books).toHaveLength(1);
    expect(chatScope(deck, books[0])).toBe('Reading Quick Game Rulebook…');
  });
});

describe("an add-on's further rulebooks", () => {
  const more = [{ slug: 'game-2', label: 'Game 2', pdf: '/rules/quick-game.game-2.pdf' }];
  const box = sub({
    name: 'Box',
    slug: 'box',
    kind: 'expansion',
    rules: '/rules/quick-game.box.pdf',
    rulesLabel: 'Box 1',
    moreRules: [
      { slug: 'box-2', label: 'Box 2', pdf: '/rules/quick-game.box-2.pdf' },
      { slug: 'box-3', label: 'Box 3', pdf: '/rules/quick-game.box-3.pdf' },
    ],
  });
  const game: Game = { ...quickGame, rulesLabel: 'Game 1', moreRules: more, subgames: [box] };

  it('follow its own tab, named and marked as the add-on', () => {
    expect(rulebooks(game).slice(2)).toEqual([
      {
        part: 'box',
        label: 'Box 1',
        name: 'Box',
        short: 'A sub-game.',
        pdf: '/rules/quick-game.box.pdf',
        kind: 'expansion',
      },
      {
        part: 'box-2',
        label: 'Box 2',
        name: 'Box: Box 2',
        short: 'A sub-game.',
        pdf: '/rules/quick-game.box-2.pdf',
        kind: 'expansion',
      },
      {
        part: 'box-3',
        label: 'Box 3',
        name: 'Box: Box 3',
        short: 'A sub-game.',
        pdf: '/rules/quick-game.box-3.pdf',
        kind: 'expansion',
      },
    ]);
  });

  it("go to the rules assistant up to the box on screen, after all of the game's own", () => {
    const books = rulebooks(game);
    expect(chatParts(game, books[2])).toEqual(['game-2', 'box']);
    expect(chatParts(game, books[3])).toEqual(['game-2', 'box', 'box-2']);
    expect(chatParts(game, books[4])).toEqual(['game-2', 'box', 'box-2', 'box-3']);
  });

  it('say what the assistant is reading, numbered tabs run together', () => {
    const books = rulebooks(game);
    expect(chatScope(game, books[0])).toBe('Reading Game 1…');
    expect(chatScope(game, books[1])).toBe('Reading Game 2, plus Game 1…');
    expect(chatScope(game, books[4])).toBe('Reading Box 3, plus Game 1–2 and Box 1–2…');
  });
});

describe('chatScope', () => {
  it('names the game when it has one rulebook', () => {
    expect(chatScope(quickGame, rulebooks(quickGame)[0])).toBe(`Reading ${quickGame.name} Rulebook…`);
  });

  it('lists unnumbered rulebooks by name', () => {
    const exp = sub({ name: 'Knights', slug: 'knights', kind: 'expansion', rules: '/rules/quick-game.knights.pdf' });
    const game: Game = { ...quickGame, subgames: [exp] };
    expect(chatScope(game, rulebooks(game)[1])).toBe('Reading Knights, plus Base game…');
  });

  it('names the open game for a deck', () => {
    const deck: Game = {
      ...quickGame,
      subgames: [
        sub({ slug: 'a', rules: '/rules/quick-game.a.pdf' }),
        sub({ slug: 'b', rules: '/rules/quick-game.b.pdf' }),
      ],
    };
    const books = rulebooks(deck);
    expect(chatScope(deck, books[1])).toBe(`Reading ${books[1].label}…`);
  });

  it('keeps a gap in the numbers as separate runs', () => {
    const game: Game = {
      ...quickGame,
      rulesLabel: 'Part 1',
      moreRules: [
        { slug: 'p3', label: 'Part 3', pdf: '/rules/quick-game.p3.pdf' },
        { slug: 'p4', label: 'Part 4', pdf: '/rules/quick-game.p4.pdf' },
      ],
    };
    expect(chatScope(game, rulebooks(game)[2])).toBe('Reading Part 4, plus Part 1 and Part 3…');
  });
});

describe('rulesPathFor', () => {
  const catan = COLLECTION.find((g) => g.slug === 'catan')!;
  const deck = COLLECTION.find((g) => g.slug === 'card-deck')!;
  const at = (players: number) => ({ ...initialFilterState, players });

  it('opens the add-on a game fits the filters through, not its base game', () => {
    expect(rulesPathFor(catan, at(5))).toBe('/rules/catan/5-6-player-extension');
    expect(rulesPathFor(catan, at(6))).toBe('/rules/catan/5-6-player-extension');
  });

  it("opens the game's own rulebook when it fits on its own or nothing is filtered", () => {
    expect(rulesPathFor(catan, at(4))).toBe('/rules/catan');
    expect(rulesPathFor(catan, initialFilterState)).toBe('/rules/catan');
    expect(rulesPathFor(quickGame, at(2))).toBe('/rules/quick-game');
  });

  it('keeps a deck on its overview, which lists every game in it', () => {
    expect(rulesPathFor(deck, at(4))).toBe('/rules/card-deck');
  });

  it('skips a fitting add-on with no rulebook of its own', () => {
    const game: Game = {
      ...quickGame,
      min: 2,
      max: 4,
      subgames: [sub({ name: 'Big Box', slug: 'big', kind: 'expansion', min: 5, max: 8 })],
    };
    expect(rulesPathFor(game, at(6))).toBe('/rules/quick-game');
  });
});

describe('starterQuestions', () => {
  const game = (slug: string) => COLLECTION.find((g) => g.slug === slug)!;

  it("asks setup, turn, win and end for a game's own rulebook, at a table it seats", () => {
    const wonders = game('7-wonders');
    expect(starterQuestions(wonders, rulebooks(wonders)[0])).toEqual([
      'How do we set up for 4 players?',
      'How does a turn go?',
      'How do you win?',
      'When does the game end?',
    ]);
    const two: Game = { ...quickGame, min: 2, max: 2 };
    expect(starterQuestions(two, rulebooks(two)[0])[0]).toBe('How do we set up for 2 players?');
    const solo: Game = { ...quickGame, min: 1, max: 1 };
    expect(starterQuestions(solo, rulebooks(solo)[0])[0]).toBe('How do we set up for 1 player?');
    const big: Game = { ...quickGame, min: 5, max: 10 };
    expect(starterQuestions(big, rulebooks(big)[0])[0]).toBe('How do we set up for 5 players?');
  });

  it("asks across a deck's games on its overview, and how to deal on a game's tab", () => {
    const deck = game('card-deck');
    const [overview, first] = rulebooks(deck);
    const [a, b] = deck.subgames!;
    expect(starterQuestions(deck, overview)).toEqual([
      'Which of these games work for 4 players?',
      `How do you play ${a.name}?`,
      `How do you win at ${b.name}?`,
      `When does ${a.name} end?`,
    ]);
    expect(starterQuestions(deck, first)).toEqual([
      `How do we deal ${a.name} for ${Math.min(Math.max(4, a.min), a.max)} players?`,
      `How does a turn go in ${a.name}?`,
      `How do you win at ${a.name}?`,
      `When does ${a.name} end?`,
    ]);
    const solitaire = rulebooks(deck).find((r) => deck.subgames!.find((s) => s.slug === r.part)?.max === 1)!;
    expect(starterQuestions(deck, solitaire)[0]).toBe(`How do we deal ${solitaire.name}?`);
    const lone: Game = { ...quickGame, subgames: [sub({ name: 'Snap', slug: 'snap', rules: '/rules/q.snap.pdf' })] };
    expect(starterQuestions(lone, rulebooks(lone)[0])[2]).toBe('How do you win at Snap?');
  });

  it('asks what an add-on changes, at a table the add-on seats', () => {
    const catan = game('catan');
    const ext = rulebooks(catan).find((r) => r.part === '5-6-player-extension')!;
    expect(starterQuestions(catan, ext)).toEqual([
      'What does 5–6 Player Extension change?',
      'How do we set up for 5 players?',
      'How do you win?',
      'When does the game end?',
    ]);
  });

  it("asks what an add-on's further rulebook changes too", () => {
    const game: Game = {
      ...quickGame,
      subgames: [
        sub({
          name: 'Big Box',
          slug: 'big',
          kind: 'expansion',
          rulesLabel: 'Box 1',
          rules: '/rules/q.big.pdf',
          moreRules: [{ slug: 'big-2', label: 'Box 2', pdf: '/rules/q.big-2.pdf' }],
        }),
      ],
    };
    expect(starterQuestions(game, rulebooks(game)[2])[0]).toBe('What does Box 2 change?');
  });

  it('asks what is new in a further rulebook of the same game', () => {
    const more: Game = { ...quickGame, moreRules: [{ slug: 'game-2', label: 'Game 2', pdf: '/rules/q.2.pdf' }] };
    expect(starterQuestions(more, rulebooks(more)[1])[0]).toBe("What's new in Game 2?");
  });
});

describe('the rulebooks’ sizes', () => {
  it('carry the bytes the games answer gives, on every kind of rulebook', () => {
    const game: Game = {
      ...quickGame,
      rulesBytes: 100,
      moreRules: [{ slug: 'g2', label: 'Game 2', pdf: '/rules/q.g2.pdf', bytes: 200 }],
      subgames: [
        sub({
          slug: 'box',
          kind: 'expansion',
          rules: '/rules/q.box.pdf',
          rulesBytes: 300,
          moreRules: [{ slug: 'box-2', label: 'Box 2', pdf: '/rules/q.box-2.pdf', bytes: 400 }],
        }),
      ],
    };
    expect(rulebooks(game).map((b) => b.bytes)).toEqual([100, 200, 300, 400]);
  });

  it('leave bytes out where the answer gives none', () => {
    const game: Game = {
      ...quickGame,
      moreRules: [{ slug: 'g2', label: 'Game 2', pdf: '/rules/q.g2.pdf' }],
      subgames: [
        sub({
          slug: 'box',
          kind: 'expansion',
          rules: '/rules/q.box.pdf',
          moreRules: [{ slug: 'box-2', label: 'Box 2', pdf: '/rules/q.box-2.pdf' }],
        }),
      ],
    };
    for (const book of rulebooks(game)) expect(Object.keys(book)).not.toContain('bytes');
  });
});

describe('chatParts with several add-ons', () => {
  it('finds the add-on a further rulebook belongs to, not the first with any further rulebooks', () => {
    const rules = (slug: string) => `/rules/q.${slug}.pdf`;
    const game: Game = {
      ...quickGame,
      subgames: [
        sub({
          slug: 'a',
          kind: 'expansion',
          rules: rules('a'),
          moreRules: [
            { slug: 'a-2', label: 'A 2', pdf: rules('a-2') },
            { slug: 'a-3', label: 'A 3', pdf: rules('a-3') },
          ],
        }),
        sub({
          name: 'Box B',
          slug: 'b',
          min: 3,
          max: 8,
          kind: 'expansion',
          rules: rules('b'),
          moreRules: [
            { slug: 'b-2', label: 'B 2', pdf: rules('b-2') },
            { slug: 'b-3', label: 'B 3', pdf: rules('b-3') },
          ],
        }),
      ],
    };
    const books = rulebooks(game);
    const b2 = books.find((b) => b.part === 'b-2')!;
    expect(chatParts(game, b2)).toEqual(['b', 'b-2']);
    expect(starterQuestions(game, b2).slice(0, 2)).toEqual([
      'What does B 2 change?',
      'How do we set up for 4 players?',
    ]);
    const b = books.find((x) => x.part === 'b')!;
    expect(chatParts(game, b)).toEqual(['b']);
    expect(starterQuestions(game, b)[0]).toBe('What does Box B change?');
  });
});

describe('chatScope wording', () => {
  const more = (slug: string, label: string) => ({ slug, label, pdf: `/rules/q.${slug}.pdf` });

  it('joins three or more rulebooks with commas and a last "and"', () => {
    const game: Game = {
      ...quickGame,
      rulesLabel: 'Alpha',
      moreRules: [more('beta', 'Beta'), more('gamma', 'Gamma'), more('delta', 'Delta')],
    };
    const books = rulebooks(game);
    expect(chatScope(game, books[3])).toBe('Reading Delta, plus Alpha, Beta and Gamma…');
    expect(chatScope(game, books[2])).toBe('Reading Gamma, plus Alpha and Beta…');
  });

  it('runs two-digit numbers together', () => {
    const game: Game = {
      ...quickGame,
      rulesLabel: 'Game 8',
      moreRules: [more('g9', 'Game 9'), more('g10', 'Game 10'), more('g11', 'Game 11'), more('g12', 'Game 12')],
    };
    expect(chatScope(game, rulebooks(game)[4])).toBe('Reading Game 12, plus Game 8–11…');
  });

  it('only runs together labels with the same words before the number', () => {
    const game: Game = {
      ...quickGame,
      rulesLabel: 'Game 1',
      moreRules: [more('box-2', 'Box 2'), more('box-3', 'Box 3')],
    };
    expect(chatScope(game, rulebooks(game)[2])).toBe('Reading Box 3, plus Game 1 and Box 2…');
  });

  it('leaves a label that only has a number inside it as it is', () => {
    const game: Game = {
      ...quickGame,
      rulesLabel: 'Base',
      moreRules: [more('x1', 'Game 1 Extra'), more('x2', 'Game 2 Extra'), more('x3', 'Game 3 Extra')],
    };
    expect(chatScope(game, rulebooks(game)[3])).toBe('Reading Game 3 Extra, plus Base, Game 1 Extra and Game 2 Extra…');
  });
});

describe('rulesPathFor for a deck that does not fit', () => {
  it('keeps the overview even when a game inside it with a rulebook would seat the table', () => {
    const deck: Game = {
      ...quickGame,
      min: 2,
      max: 4,
      subgames: [sub({ slug: 'big', kind: 'card-game', min: 5, max: 8, rules: '/rules/q.big.pdf' })],
    };
    expect(rulesPathFor(deck, { ...initialFilterState, players: 8 })).toBe('/rules/quick-game');
  });
});

describe('cardBooks', () => {
  const extra = (slug: string) => ({ slug, label: slug, pdf: `/${slug}.pdf` });
  const game: Game = {
    ...quickGame,
    moreRules: [extra('five-six')],
    subgames: [
      sub({ slug: 'box', kind: 'expansion', rules: '/box.pdf', moreRules: [extra('box-2'), extra('box-3')] }),
      sub({ slug: 'deck-game', rules: '/deck.pdf' }),
    ],
  };

  it("numbers the game's own books for the game", () => {
    expect(cardBooks(game)).toEqual([undefined, 'five-six']);
  });

  it("puts a tab's own book first, then the game's", () => {
    expect(cardBooks(game, 'five-six')).toEqual(['five-six', undefined]);
    expect(cardBooks(game, 'box')).toEqual(['box', undefined, 'five-six']);
  });

  it('puts the earlier boxes before the game for a later box', () => {
    expect(cardBooks(game, 'box-3')).toEqual(['box-3', 'box', 'box-2', undefined, 'five-six']);
  });

  it('lists none for a game inside a deck, or an unknown part', () => {
    expect(cardBooks(game, 'deck-game')).toBeUndefined();
    expect(cardBooks(game, 'nowhere')).toBeUndefined();
  });
});

describe('cardBooks at its edges', () => {
  it('lists the game’s own book alone for a game with no tabs, and nothing for a part it has not got', () => {
    expect(cardBooks(quickGame)).toEqual([undefined]);
    expect(cardBooks(quickGame, 'nowhere')).toBeUndefined();
  });

  it('reads an extension like an expansion, with or without tabs of its own', () => {
    const game = { ...quickGame, subgames: [sub({ slug: 'five-six', kind: 'extension', rules: '/x.pdf' })] };
    expect(cardBooks(game, 'five-six')).toEqual(['five-six', undefined]);
  });

  it('puts only the tabs before it behind the tab of a game inside that is no add-on', () => {
    const extra = (slug: string) => ({ slug, label: slug, pdf: `/${slug}.pdf` });
    const game = {
      ...quickGame,
      subgames: [sub({ slug: 'deck-game', rules: '/d.pdf', moreRules: [extra('two'), extra('three')] })],
    };
    expect(cardBooks(game, 'two')).toEqual(['two', 'deck-game']);
    expect(cardBooks(game, 'three')).toEqual(['three', 'deck-game', 'two']);
  });
});
