// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CARD_BOUNDS as SERVER } from '../../api/_lib/cardDraft';
import { parseCards, verifyCards, type DraftKind } from '../../api/_lib/cardDraft';
import type { WriteUpSource } from '../../api/_lib/writeUp';
import { CARD_BOUNDS as CLIENT, readCard } from '../data/gameCards';

// The bounds a card is verified against on the server and read within on the
// page are two copies of one list (`api` and `src` can't import each other),
// and whatever the server stores the page must read.

const BOOK = [
  '[Page 1]',
  'Each player takes a board and 5 tiles. You score 1 point for every 3 coins you keep.',
  'The game ends when a player has 30 points; the turn lasts one minute.',
].join('\n');
const SRC: WriteUpSource = { name: 'Azul', players: '2-4', dur: '30 min', description: 'Tiles.', rulebooks: [BOOK] };
const at = { book: 1, page: 1, quote: 'You score 1 point for every 3 coins you keep' };
const CALC = {
  type: 'scoreboard',
  why: '',
  reason: '',
  target: null,
  rounds: null,
  turnSeconds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  categories: [],
  source: at,
};

function stored(kind: DraftKind, answer: unknown) {
  const parsed = parseCards(JSON.stringify({ [kind]: answer }), [kind]);
  if ('refused' in parsed) throw new Error(parsed.refused);
  return verifyCards(parsed, SRC, [kind]).cards[kind];
}
const readsBack = (kind: DraftKind, card: unknown) =>
  card === undefined || readCard(kind, JSON.stringify(card)) !== null;

describe('the card bounds', () => {
  it('are the same on the server and in the page', () => {
    expect(SERVER).toEqual(CLIENT);
  });

  it('keep a rulebook that takes a point off for each unused item', () => {
    const card = stored('calculator', {
      ...CALC,
      type: 'sheet',
      categories: [{ label: 'Unused food', count: 1, points: -1, ...at }],
    });
    expect(card).toBeDefined();
    expect(readsBack('calculator', card)).toBe(true);
  });

  it('store only a calculator the page reads, for any number the model gives', () => {
    const n = fc.option(fc.integer({ min: -200000, max: 200000 }), { nil: null });
    fc.assert(
      fc.property(n, n, n, n, (rounds, turn, count, points) => {
        for (const answer of [
          { ...CALC, rounds },
          { ...CALC, type: 'teams', turnSeconds: turn },
          { ...CALC, type: 'sheet', categories: [{ label: 'Coins', count, points, ...at }] },
        ])
          expect(readsBack('calculator', stored('calculator', answer))).toBe(true);
      }),
    );
  });

  it('store only a setup line the page reads, for any braces and counts the model gives', () => {
    const word = fc.string({ maxLength: 30 }).map((s) => s.replace(/[{}]/g, ''));
    const text = fc
      .array(
        fc.oneof(
          word,
          word.map((w) => `{${w}}`),
        ),
        { maxLength: 80 },
      )
      .map((parts) => `Take ${parts.join('')} tiles`);
    fc.assert(
      fc.property(text, fc.array(fc.integer({ min: -3, max: 40 }), { maxLength: 30 }), (line, counts) => {
        const card = stored('setup', {
          counts,
          lines: [
            {
              text: line,
              counts: null,
              level: null,
              starts: false,
              book: 1,
              page: 1,
              quote: 'Each player takes a board and 5 tiles',
            },
          ],
        });
        expect(readsBack('setup', card)).toBe(true);
      }),
    );
  });

  it('drop a calculator whose rounds or turn the page would refuse', () => {
    expect(stored('calculator', { ...CALC, rounds: 0 })).toBeUndefined();
    expect(stored('calculator', { ...CALC, type: 'teams', turnSeconds: 0 })).toBeUndefined();
  });
});
