// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { blindSearch, parseLimit } from '../../eval/rulebook/run';
import { classify, overlap, tally } from '../../eval/rulebook/overlap';

// The blind rulebook eval's measure (eval/rulebook): how much of the stored
// rulebook a found copy holds, what outcome that is, and the search over a
// fake model, fetch and extractor. The run itself is real Claude calls and
// is only done by hand.

const BOOK =
  'Each player draws five cards and plays one card to an expedition each turn until the deck runs out. '.repeat(3);

describe('overlap', () => {
  it('is 1 for the same text, ignoring page markers and case, and 0 for another book', () => {
    expect(overlap(BOOK, `[Page 1]\n${BOOK.toUpperCase()}`)).toBe(1);
    expect(overlap(BOOK, 'Roll the dice and move your pawn around the board collecting coins from every shop.')).toBe(
      0,
    );
  });

  it('is 0 for a stored text too short to hold a run, and never leaves 0 to 1', () => {
    expect(overlap('too short', BOOK)).toBe(0);
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        const n = overlap(a, b);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(1);
      }),
    );
  });
});

describe('classify and tally', () => {
  it('names an outcome by overlap, and none for no pick', () => {
    expect(classify(null)).toBe('none');
    expect(classify(0.9)).toBe('same');
    expect(classify(0.3)).toBe('different-edition');
    expect(classify(0.02)).toBe('wrong');
  });

  it('counts each outcome and the hit rate', () => {
    expect(tally(['same', 'same', 'none', 'wrong'])).toEqual({
      counts: { same: 2, 'different-edition': 0, none: 1, wrong: 1 },
      hitRate: 0.5,
    });
    expect(tally([]).hitRate).toBe(0);
  });
});

describe('blindSearch', () => {
  const game = { id: 'lost-cities', name: 'Lost Cities', bggId: 1, players: '2', description: 'A card game.' };
  const report = (url: string) => ({
    candidates: [
      {
        url,
        publisher: 'Kosmos',
        publisherSite: true,
        game: { ok: true, note: '' },
        edition: { ok: true, note: '' },
        english: { ok: true, note: '' },
        complete: { ok: true, note: '' },
        pages: 8,
      },
    ],
  });
  const deps = (url: string | null, text = BOOK) => ({
    search: async () => (url === null ? null : report(url)),
    fetchPdf: async () => new Uint8Array([1]),
    textOf: async () => text,
  });

  it('finds the same rulebook, a wrong one, or none, and counts a pick that can’t be read as wrong', async () => {
    expect((await blindSearch(deps('https://kosmos.de/a.pdf'), game, BOOK)).outcome).toBe('same');
    expect(
      (await blindSearch(deps('https://kosmos.de/a.pdf', 'Something else entirely, about trains.'), game, BOOK))
        .outcome,
    ).toBe('wrong');
    expect((await blindSearch(deps(null), game, BOOK)).outcome).toBe('none');
    const broken = { ...deps('https://kosmos.de/a.pdf'), fetchPdf: async () => Promise.reject(new Error('404')) };
    expect(await blindSearch(broken, game, BOOK)).toMatchObject({ outcome: 'wrong', host: 'kosmos.de', overlap: null });
  });

  it('refuses an eval argument it doesn’t know', () => {
    expect(parseLimit([])).toBeNull();
    expect(parseLimit(['--limit', '5'])).toBe(5);
    expect(() => parseLimit(['--limit', '0'])).toThrow('usage');
    expect(() => parseLimit(['--all'])).toThrow('usage');
  });
});
