// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { blindSearch, parseSelection, realDeps } from '../../eval/find-rulebook/run';
import { classify, overlap, tally } from '../../eval/find-rulebook/overlap';
import { isSameGame, realJudge, sameGamePrompt } from '../../eval/find-rulebook/sameGame';

// The blind rulebook eval's measure (eval/find-rulebook): how much of the stored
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
    expect(classify(0.3)).toBe('unsure');
  });

  it('counts each outcome and the hit rate', () => {
    expect(tally(['same', 'same', 'none', 'wrong'])).toEqual({
      counts: { same: 2, 'different-edition': 0, none: 1, wrong: 1 },
      hitRate: 0.5,
    });
    expect(tally(['same', 'different-edition', 'none', 'wrong']).hitRate).toBe(0.5);
    expect(tally(['none'])).toEqual({
      counts: { same: 0, 'different-edition': 0, none: 1, wrong: 0 },
      hitRate: 0,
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
        unreadable: false,
        pages: 8,
      },
    ],
  });
  const deps = (url: string | null, text = BOOK, sameGame = false) => ({
    search: async () => (url === null ? null : report(url)),
    fetchPdf: async () => new Uint8Array([1]),
    textOf: async () => text,
    sameGame: async () => sameGame,
  });

  it('finds the same rulebook, a wrong one, or none, and counts a pick that can’t be read as wrong', async () => {
    expect((await blindSearch(deps('https://kosmos.de/a.pdf'), game, BOOK)).outcome).toBe('same');
    expect(
      (await blindSearch(deps('https://kosmos.de/a.pdf', 'Something else entirely, about trains.'), game, BOOK))
        .outcome,
    ).toBe('wrong');
    // Another printing of the game: the text differs, the game is the same.
    expect(
      (await blindSearch(deps('https://kosmos.de/a.pdf', 'Another translation, other words.', true), game, BOOK))
        .outcome,
    ).toBe('different-edition');
    expect((await blindSearch(deps(null), game, BOOK)).outcome).toBe('none');
    const broken = { ...deps('https://kosmos.de/a.pdf'), fetchPdf: async () => Promise.reject(new Error('404')) };
    expect(await blindSearch(broken, game, BOOK)).toMatchObject({
      outcome: 'wrong',
      host: 'kosmos.de',
      overlap: null,
      why: '404',
    });
  });

  it('makes the search and the judge from one client, as the Console refuses a token twice', () => {
    const client = { messages: { create: async () => ({ content: [{ type: 'text', text: 'SAME' }] }) } } as never;
    const real = realDeps(client);
    expect(Object.keys(real).sort()).toEqual(['fetchPdf', 'sameGame', 'search', 'textOf']);
    return expect(real.sameGame('Azul', 'a', 'b')).resolves.toBe(true);
  });

  it('refuses an eval argument it doesn’t know', () => {
    expect(parseSelection([])).toEqual({ limit: null, games: null });
    expect(parseSelection(['--limit', '5'])).toEqual({ limit: 5, games: null });
    expect(parseSelection(['--games', 'catan,uno'])).toEqual({ limit: null, games: ['catan', 'uno'] });
    expect(() => parseSelection(['--games', 'catan,'])).toThrow('usage');
    expect(() => parseSelection(['--limit', '0'])).toThrow('usage');
    expect(() => parseSelection(['--all'])).toThrow('usage');
  });
});

describe('sameGame', () => {
  it('reads only a plain SAME as the same game, and shows the model each text’s start', () => {
    expect(isSameGame('SAME')).toBe(true);
    expect(isSameGame(' same.')).toBe(true);
    expect(isSameGame('DIFFERENT')).toBe(false);
    expect(isSameGame('Not the SAME game')).toBe(false);
    const prompt = sameGamePrompt('Azul', 'a'.repeat(5000), 'b');
    expect(prompt).toBe(`Game: Azul\n\nA:\n${'a'.repeat(3000)}\n\nB:\nb`);
  });

  it('asks the model and takes its first text block', async () => {
    const reply = (text: string) =>
      ({ messages: { create: async () => ({ content: [{ type: 'text', text }] }) } }) as never;
    expect(await realJudge(reply('SAME'))('Azul', 'a', 'b')).toBe(true);
    expect(await realJudge(reply('DIFFERENT'))('Azul', 'a', 'b')).toBe(false);
    const none = { messages: { create: async () => ({ content: [] }) } } as never;
    expect(await realJudge(none)('Azul', 'a', 'b')).toBe(false);
  });
});
