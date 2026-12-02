// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { SETUP_GAMES, setupCardFor, supportedCount, type SetupLine } from '../data/setup';
import { findCited, words } from '../utils/citeMatch';

/** A line's words as plain text: the count's number in place. */
const said = (l: SetupLine) => l.text.map((t) => (typeof t === 'string' ? t : t.n)).join('');

/** One page of a rulebook, as `pdftotext -raw` reads it: an excerpt kept in fixtures/rules-text/. */
function page(book: string, n: number): string {
  return readFileSync(join(import.meta.dirname, 'fixtures', 'rules-text', `${book}-page-${n}.txt`), 'utf8');
}

/** Words and numbers only, lower case: what two readings of a page share whatever the line breaks and quotes. */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The rulebook file a line is read from: the game's own, or the tab's. */
const bookOf = (slug: string, l: SetupLine) => (l.part === undefined ? slug : `${slug}.${l.part}`);

const linesOf = (slug: string, n: number, experienced = false) => setupCardFor(slug)!.lines(n, experienced);

describe('the setup cards', () => {
  it('cover the first five games, each for the counts its rulebook allows', () => {
    expect(SETUP_GAMES.toSorted()).toEqual(['bananagrams', 'catan', 'exploding-kittens', 'love-letter', 'pandemic']);
    expect(Object.fromEntries(SETUP_GAMES.map((g) => [g, setupCardFor(g)!.counts]))).toEqual({
      'exploding-kittens': [2, 3, 4, 5],
      pandemic: [2, 3, 4],
      'love-letter': [2, 3, 4, 5, 6],
      bananagrams: [2, 3, 4, 5, 6, 7, 8],
      catan: [3, 4, 5, 6],
    });
    expect(setupCardFor('azul')).toBeUndefined();
  });

  it('say what the rulebook says for every count: the lines that change with it', () => {
    // The numbers the cards give, by game and count, against the rulebook
    // page each cites (the plan's Details table).
    const count = (slug: string, n: number) =>
      linesOf(slug, n)
        .flatMap((l) => l.text.filter((t): t is { n: string } => typeof t !== 'string'))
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
        'new-map',
        'extension-cards',
        ...(n === 5 ? ['inactive-color'] : []),
        'starting-pieces-new-map',
        'paired-players',
      ]);
      expect(own(true)).toEqual([
        'sea-frames',
        'hexes-tokens',
        'number-spiral',
        'extension-cards',
        ...(n === 5 ? ['inactive-color'] : []),
        'paired-players',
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
    expect(said(linesOf('catan', 6, true).find((l) => l.id === 'special-cards')!)).toContain('(either desert)');
    expect(said(linesOf('catan', 6).find((l) => l.id === 'special-cards')!)).not.toContain('either');
    expect(said(linesOf('catan', 4, true).find((l) => l.id === 'special-cards')!)).not.toContain('either');
  });

  it('give Pandemic four Epidemic cards to new players, five or six to experienced ones', () => {
    const epidemics = (experienced: boolean) =>
      said(linesOf('pandemic', 3, experienced).find((l) => l.id.startsWith('epidemics'))!);
    expect(epidemics(false)).toContain('4 Epidemic cards');
    expect(epidemics(true)).toContain('5 Epidemic cards (Standard) or 6 (Heroic)');
  });

  it('offer the choice only on the cards the rulebook sets up two ways', () => {
    expect(SETUP_GAMES.filter((g) => setupCardFor(g)!.levels)).toEqual(['pandemic', 'catan']);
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
            expect(l.page).toBeGreaterThan(0);
            expect(l.quote.length).toBeGreaterThan(20);
            expect(said(l).length).toBeGreaterThan(10);
            // A tab named is one the card has a chip name for.
            if (l.part !== undefined) expect(card.tags[l.part]).toBeDefined();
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
        card.lines(n, experienced).flatMap((l) => {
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
