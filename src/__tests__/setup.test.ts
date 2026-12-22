// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { countMatters, SETUP_GAMES, setupCardFor, supportedCount, type SetupLine } from '../data/setup';
import { findCited, words } from '../utils/citeMatch';

/** A line's words as plain text: the count's number in place. */
const said = (l: SetupLine) => l.text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick)).join('');

/** One page of a rulebook, as `pdftotext -raw` reads it: an excerpt kept in fixtures/rules-text/. */
function page(book: string, n: number): string {
  return readFileSync(`${import.meta.dirname}/fixtures/rules-text/${book}-page-${n}.txt`, 'utf8');
}

/** Words and numbers only, lower case: what two readings of a page share whatever the line breaks and quotes. */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The rulebook file a line is read from: the game's own, or the tab's. */
const bookOf = (slug: string, l: SetupLine) => (l.part === undefined ? slug : `${slug.split('.')[0]}.${l.part}`);

const linesOf = (slug: string, n: number, experienced = false) => setupCardFor(slug)!.lines(n, experienced);

describe('the setup cards', () => {
  it('cover the games drafted so far, each for the counts its rulebook allows', () => {
    expect(SETUP_GAMES.toSorted()).toEqual([
      '7-wonders',
      'analyze-me',
      'arkham-horror-remastered',
      'azul',
      'bananagrams',
      'cards-against-humanity',
      'caroling-charades',
      'catan',
      'catan.cities-and-knights',
      'codenames',
      'cranium',
      'dominion',
      'dominion.intrigue',
      'dungeon-crawler-carl-unstoppable',
      'exploding-kittens',
      'far-out-questions',
      'for-the-girls',
      'hogwarts-battle',
      'hogwarts-battle.game-2',
      'hogwarts-battle.game-3',
      'hogwarts-battle.game-4',
      'hogwarts-battle.game-5',
      'hogwarts-battle.game-6',
      'hogwarts-battle.game-7',
      'hogwarts-battle.monster-box-2',
      'hogwarts-battle.monster-box-3',
      'hogwarts-battle.monster-box-4',
      'hogwarts-battle.monster-box-of-monsters',
      'love-letter',
      'mysterium',
      'one-night-werewolf',
      'one-night-werewolf.daybreak',
      'one-night-werewolf.vampire',
      'pandemic',
      'poetry-for-neanderthals',
      'risk',
      'suspicion',
      'taboo',
      'taco-goat-cheese-pizza',
      'taco-vs-burrito',
      'these-cards-will-get-you-drunk',
      'throw-throw-burrito',
      'ticket-to-ride',
      'ticket-to-ride.europe',
      'truth-or-dare-tower',
      'uno',
    ]);
    expect(Object.fromEntries(SETUP_GAMES.map((g) => [g, setupCardFor(g)!.counts]))).toEqual({
      'exploding-kittens': [2, 3, 4, 5],
      pandemic: [2, 3, 4],
      'love-letter': [2, 3, 4, 5, 6],
      bananagrams: [2, 3, 4, 5, 6, 7, 8],
      catan: [3, 4, 5, 6],
      'catan.cities-and-knights': [3, 4],
      'ticket-to-ride': [2, 3, 4, 5],
      'ticket-to-ride.europe': [2, 3, 4, 5],
      azul: [2, 3, 4],
      codenames: [4, 5, 6, 7, 8],
      '7-wonders': [3, 4, 5, 6, 7],
      dominion: [2, 3, 4],
      risk: [2, 3, 4, 5],
      uno: [2, 3, 4, 5, 6, 7, 8, 9, 10],
      'taco-vs-burrito': [2, 3, 4],
      'taco-goat-cheese-pizza': [2, 3, 4, 5, 6, 7, 8],
      'throw-throw-burrito': [2, 3, 4, 5, 6],
      mysterium: [2, 3, 4, 5, 6, 7],
      suspicion: [2, 3, 4, 5, 6],
      'dominion.intrigue': [2, 3, 4, 5, 6],
      'hogwarts-battle': [2, 3, 4],
      'hogwarts-battle.game-2': [2, 3, 4],
      'hogwarts-battle.game-3': [2, 3, 4],
      'hogwarts-battle.game-4': [2, 3, 4],
      'hogwarts-battle.game-5': [2, 3, 4],
      'hogwarts-battle.game-6': [2, 3, 4],
      'hogwarts-battle.game-7': [2, 3, 4],
      'hogwarts-battle.monster-box-of-monsters': [2, 3, 4],
      'hogwarts-battle.monster-box-2': [2, 3, 4],
      'hogwarts-battle.monster-box-3': [2, 3, 4],
      'hogwarts-battle.monster-box-4': [2, 3, 4],
      'arkham-horror-remastered': [1, 2, 3, 4, 5, 6, 7, 8],
      cranium: [4, 5, 6, 7, 8, 9, 10, 11, 12],
      'for-the-girls': [3, 4, 5, 6, 7, 8, 9, 10],
      'cards-against-humanity': [4, 5, 6, 7, 8, 9, 10],
      'dungeon-crawler-carl-unstoppable': [1, 2],
      'analyze-me': [3, 4, 5, 6, 7, 8, 9, 10],
      taboo: [4, 5, 6, 7, 8, 9, 10],
      'poetry-for-neanderthals': [4, 5, 6, 7, 8, 9, 10],
      'truth-or-dare-tower': [2, 3, 4, 5, 6, 7, 8],
      'caroling-charades': [2, 3, 4, 5, 6, 7, 8],
      'far-out-questions': [2, 3, 4, 5, 6, 7, 8],
      'these-cards-will-get-you-drunk': [2, 3, 4, 5, 6, 7, 8],
      'one-night-werewolf': [3, 4, 5, 6, 7, 8, 9, 10],
      'one-night-werewolf.vampire': [3, 4, 5, 6, 7, 8, 9, 10],
      'one-night-werewolf.daybreak': [3, 4, 5, 6, 7, 8, 9, 10],
    });
    expect(setupCardFor('splendor')).toBeUndefined();
  });

  it('say what the rulebook says for every count: the lines that change with it', () => {
    // The numbers the cards give, by game and count, against the rulebook
    // page each cites (the plan's Details table).
    const count = (slug: string, n: number) =>
      linesOf(slug, n)
        .flatMap((l) => l.text.filter((t): t is { n: string } => typeof t !== 'string' && 'n' in t))
        .map((t) => t.n);
    expect([2, 3, 4, 5].map((n) => count('exploding-kittens', n))).toEqual([
      ['2', '1'],
      ['2', '2'],
      ['2', '3'],
      ['1', '4'],
    ]);
    expect([2, 3, 4].map((n) => count('pandemic', n))).toEqual([['4'], ['3'], ['2']]);
    expect([2, 3, 4, 5, 6].map((n) => count('love-letter', n))).toEqual([['6'], ['5'], ['4'], ['3'], ['3']]);
    expect([2, 3, 4, 5, 6, 7, 8].map((n) => count('bananagrams', n))).toEqual([
      ['21'],
      ['21'],
      ['21'],
      ['15'],
      ['15'],
      ['11'],
      ['11'],
    ]);
    expect([3, 4, 5, 6].map((n) => count('catan', n))).toEqual([[], [], [], []]);
  });

  it('say the numbers that change with the count, as the rulebook’s tables do', () => {
    const said = (slug: string, n: number, id: string) =>
      linesOf(slug, n)
        .find((l) => l.id.startsWith(id))!
        .text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick))
        .join('');
    expect([2, 3, 4].map((n) => said('azul', n, 'factories'))).toEqual([
      'Put 5 Factory displays in a circle in the middle of the table.',
      'Put 7 Factory displays in a circle in the middle of the table.',
      'Put 9 Factory displays in a circle in the middle of the table.',
    ]);
    expect([3, 4, 5, 6, 7].map((n) => said('7-wonders', n, 'guilds'))).toEqual(
      [5, 6, 7, 8, 9].map(
        (g) => `Age III: take out the 10 Guilds (purple), secretly keep ${g} at random and shuffle them into its deck.`,
      ),
    );
    expect([3, 4, 5, 6, 7].map((n) => said('7-wonders', n, 'age-decks'))).toEqual(
      [3, 4, 5, 6, 7].map((n) =>
        n === 3
          ? 'Make a deck for each Age, with only the cards marked 3+; the rest go back in the box.'
          : `Make a deck for each Age, with only the cards marked 3+ up to ${n}+; the rest go back in the box.`,
      ),
    );
    expect([2, 3, 4].map((n) => said('dominion', n, 'victory'))).toEqual([
      'Put out 8 each of Estate, Duchy and Province.',
      'Put out 12 each of Estate, Duchy and Province.',
      'Put out 12 each of Estate, Duchy and Province.',
    ]);
    expect([2, 3, 4].map((n) => said('dominion', n, 'curses'))).toEqual([
      'Put out 10 Curses.',
      'Put out 20 Curses.',
      'Put out 30 Curses.',
    ]);
    expect([2, 3, 4, 5, 6, 7].map((n) => said('mysterium', n, 'tokens'))).toEqual([
      'Each psychic takes 0 clairvoyancy tokens of their color.',
      'Each psychic takes 0 clairvoyancy tokens of their color.',
      'Each psychic takes 4 clairvoyancy tokens of their color.',
      'Each psychic takes 4 clairvoyancy tokens of their color.',
      'Each psychic takes 6 clairvoyancy tokens of their color.',
      'Each psychic takes 6 clairvoyancy tokens of their color.',
    ]);
    expect([2, 3, 4, 5, 6].map((n) => said('suspicion', n, 'gems').match(/of (\d) tiles/)![1])).toEqual([
      '4',
      '5',
      '6',
      '7',
      '8',
    ]);
    expect([3, 4, 5].map((n) => said('risk', n, 'armies'))).toEqual([
      'Each player picks a color and counts out 35 Infantry.',
      'Each player picks a color and counts out 30 Infantry.',
      'Each player picks a color and counts out 25 Infantry.',
    ]);
  });

  it('give Risk its own two-player setup, with the neutral army, and only that', () => {
    const ids = (n: number) => linesOf('risk', n).map((l) => l.id);
    expect(ids(2).every((id) => id.startsWith('two-'))).toBe(true);
    expect(ids(3).some((id) => id.startsWith('two-'))).toBe(false);
  });

  it('end the cards that fix who starts with that rule, from the rulebook', () => {
    const last = (slug: string) => linesOf(slug, setupCardFor(slug)!.counts[0]!).at(-1)!;
    expect(last('codenames').id).toBe('first-player');
    expect(last('risk').id).toBe('two-wilds');
    expect(linesOf('risk', 3).at(-1)!.id).toBe('first-player');
  });

  it('give Exploding Kittens the Defuse and Kitten lines of its two-or-three-player box', () => {
    const at = (n: number) => linesOf('exploding-kittens', n).map(said);
    expect(at(2)).toContain('Put 2 of the extra Defuse cards back in the deck; the rest leave the game.');
    expect(at(4)).toContain('Put 2 of the extra Defuse cards back in the deck.');
    expect(at(5)).toContain('Put 1 of the extra Defuse card back in the deck.');
    expect(at(2)).toContain('Put 1 Exploding Kitten back in the deck; the rest leave the game.');
    expect(at(5)).toContain('Put 4 Exploding Kittens back in the deck.');
  });

  it('add the 5–6 extension lines only for five or six, and the beginners’ red line only for three new players', () => {
    const ids = (n: number, experienced = false) => linesOf('catan', n, experienced).map((l) => l.id);
    for (const n of [3, 4]) expect(linesOf('catan', n).filter((l) => l.part !== undefined)).toEqual([]);
    for (const n of [5, 6]) {
      const own = (experienced: boolean) =>
        linesOf('catan', n, experienced)
          .filter((l) => l.part !== undefined)
          .map((l) => l.id);
      expect(own(false)).toEqual([
        'sea-frames',
        'extension-discs',
        'new-map',
        'extension-cards',
        ...(n === 5 ? ['inactive-color'] : []),
        'starting-pieces-new-map',
        'paired-players',
      ]);
      expect(own(true)).toEqual([
        'sea-frames-experienced',
        'extension-discs',
        'hexes-tokens',
        'number-spiral',
        'extension-cards-experienced',
        'paired-players-experienced',
      ]);
    }
    expect(ids(3)).toContain('three-players');
    for (const n of [4, 5, 6]) expect(ids(n)).not.toContain('three-players');
    expect(ids(3, true)).not.toContain('three-players');
  });

  it('give Catan two setups at every count: the beginners’ map, or a board laid out at random', () => {
    for (const n of [3, 4]) {
      expect(linesOf('catan', n).map((l) => l.id)).toContain('starting-pieces');
      expect(linesOf('catan', n, true).map((l) => l.id)).toEqual(
        expect.arrayContaining(['variable-board', 'starting-pieces-experienced']),
      );
    }
    const robber = (n: number, experienced: boolean) =>
      said(linesOf('catan', n, experienced).find((l) => l.id.startsWith('robber'))!);
    expect(robber(6, true)).toContain('(either desert)');
    expect(robber(6, false)).not.toContain('either');
    expect(robber(4, true)).not.toContain('either');
  });

  it('give Pandemic four Epidemic cards to new players, five or six to experienced ones', () => {
    const epidemics = (experienced: boolean) =>
      said(linesOf('pandemic', 3, experienced).find((l) => l.id.startsWith('epidemics'))!);
    expect(epidemics(false)).toContain('4 Epidemic cards');
    expect(epidemics(true)).toContain('5 Epidemic cards (Standard) or 6 (Heroic)');
  });

  it('give Dominion’s new players the first-game cards, and experienced ones a Kingdom to choose', () => {
    const ids = (experienced: boolean) => linesOf('dominion', 3, experienced).map((l) => l.id);
    expect(ids(false)).toContain('first-game');
    expect(ids(false)).not.toContain('kingdom');
    expect(ids(true)).toContain('kingdom');
    expect(ids(true)).not.toContain('first-game');
  });

  it('offer the choice only on the cards the rulebook sets up two ways', () => {
    expect(SETUP_GAMES.filter((g) => setupCardFor(g)!.levels)).toEqual(['pandemic', 'catan', 'dominion']);
  });

  it('deal Exploding Kittens’ hands before the extra Defuse cards go in', () => {
    const ids = linesOf('exploding-kittens', 4).map((l) => l.id);
    expect(ids.indexOf('deal-hands')).toBeLessThan(ids.findIndex((id) => id.startsWith('defuse-back')));
  });

  it('give Love Letter’s two-player extra line only at two', () => {
    for (const n of [2, 3, 4, 5, 6]) {
      expect(linesOf('love-letter', n).some((l) => l.id === 'aside-two-players')).toBe(n === 2);
    }
  });

  it('every line of every count has its own id, a page, and a quote', () => {
    for (const slug of SETUP_GAMES) {
      const card = setupCardFor(slug)!;
      for (const n of card.counts)
        for (const experienced of [false, true]) {
          const lines = card.lines(n, experienced);
          expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
          for (const l of lines) {
            // Pick a player to go first is the game's own step, with no rulebook page.
            if (l.id === 'pick-first') continue;
            expect(l.page).toBeGreaterThan(0);
            expect(l.quote!.length).toBeGreaterThan(20);
            expect(said(l).length).toBeGreaterThan(10);
            // A tab named is one the card has a chip name for, unless it is the card's own book.
            if (l.part !== undefined && !slug.endsWith(`.${l.part}`)) expect(card.tags[l.part]).toBeDefined();
          }
        }
    }
  });

  it('keep each line’s id for as long as it applies, whatever the count', () => {
    for (const slug of SETUP_GAMES) {
      const card = setupCardFor(slug)!;
      const byId = new Map<string, SetupLine>();
      for (const n of card.counts)
        for (const experienced of [false, true])
          for (const l of card.lines(n, experienced)) {
            const first = byId.get(l.id);
            // The same id is the same step of the rulebook: its page and tab never change with the count.
            if (first) expect([first.page, first.part]).toEqual([l.page, l.part]);
            else byId.set(l.id, l);
          }
    }
  });

  it('supportedCount takes a count the card covers and nothing else', () => {
    const catan = setupCardFor('catan')!;
    expect(supportedCount(catan, 5)).toBe(5);
    expect(supportedCount(catan, 2)).toBeNull();
    expect(supportedCount(catan, 0)).toBeNull();
  });
});

describe('the quotes', () => {
  // Every quote is the rulebook's own words on the page its line cites, for
  // every count: found word for word, ignoring line breaks and punctuation,
  // and found by the reader's own matcher (findCited), which is what marks
  // them on the page.
  const cases = SETUP_GAMES.flatMap((slug) => {
    const card = setupCardFor(slug)!;
    const seen = new Set<string>();
    return card.counts.flatMap((n) =>
      [false, true].flatMap((experienced) =>
        card.lines(n, experienced).flatMap((raw) => {
          if (raw.id === 'pick-first') return [];
          const l = raw as SetupLine & { page: number; quote: string };
          const key = `${slug}|${l.id}|${l.quote}`;
          if (seen.has(key)) return [];
          seen.add(key);
          return [{ name: `${slug}: ${l.id} (${l.quote.slice(0, 40)}…)`, slug, l }];
        }),
      ),
    );
  });

  it.each(cases)('$name is on its page, word for word', ({ slug, l }) => {
    expect(plain(page(bookOf(slug, l), l.page))).toContain(plain(l.quote));
  });

  it.each(cases)('$name is marked by the reader’s matcher', ({ slug, l }) => {
    const text = page(bookOf(slug, l), l.page);
    const found = findCited(text, l.quote);
    expect(found).not.toBeNull();
    // The mark covers most of the words of the quote.
    const marked = new Set(words(text.slice(found![0], found![1])).map((w) => w.stem));
    const quoted = words(l.quote).map((w) => w.stem);
    expect(quoted.filter((s) => marked.has(s)).length / quoted.length).toBeGreaterThan(0.6);
  });
});

describe('One Night Ultimate Werewolf', () => {
  it('always uses 3 more role cards than players', () => {
    const cards = (n: number) =>
      linesOf('one-night-werewolf', n)
        .flatMap((l) => l.text.filter((t): t is { n: string } => typeof t !== 'string' && 'n' in t))
        .map((t) => t.n);
    expect([3, 6, 10].map(cards)).toEqual([['6'], ['9'], ['13']]);
  });

  describe('countMatters', () => {
    it('is false for a card whose steps are the same at every count, true where a count changes one', () => {
      expect(countMatters(setupCardFor('arkham-horror-remastered')!)).toBe(false);
      expect(countMatters(setupCardFor('exploding-kittens')!)).toBe(true);
    });
  });
});

describe('Pick a player to go first', () => {
  const last = (slug: string, n: number) => setupCardFor(slug)!.lines(n, false).at(-1)!;

  it('ends the card of a game whose rulebook names no starter, from two players on', () => {
    for (const slug of [
      'truth-or-dare-tower',
      'far-out-questions',
      'suspicion',
      'taco-vs-burrito',
      'card-deck.rummy',
    ]) {
      const l = last(slug, 2);
      expect(said(l)).toBe('Pick a player to go first.');
      expect(l.page).toBeUndefined();
    }
    expect(said(last('dungeon-crawler-carl-unstoppable', 1))).not.toBe('Pick a player to go first.');
  });

  it('is not on a card whose rulebook says who starts', () => {
    for (const slug of ['analyze-me', 'risk', 'uno', 'card-deck.euchre']) {
      expect(
        setupCardFor(slug)!
          .lines(slug === 'card-deck.euchre' ? 4 : 3, false)
          .map(said),
      ).not.toContain('Pick a player to go first.');
    }
  });
});
