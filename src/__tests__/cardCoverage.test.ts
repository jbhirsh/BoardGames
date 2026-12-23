// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  COVERAGE_MIN_CHARS,
  coverageBlock,
  isRuleLike,
  tokensOf,
  uncitedSentences,
  type Uncited,
} from '../../api/_lib/cardCoverage';

// What a review is shown that no line cites (api/_lib/cardCoverage.ts).

const book = (pages: Record<number, string[]>) => new Map(Object.entries(pages).map(([n, s]) => [Number(n), s]));
const PART = { name: 'HOWTO', lines: 7, max: 60 };

describe('isRuleLike', () => {
  it.each([
    'You must discard down to 7 cards.',
    'A player may trade once a turn.',
    'No one can pass; a ship cannot move.',
    "A player can't build here.",
    'Instead, take two coins now.',
    'Only the first player scores.',
    'Never reveal your hand to others.',
    'Always play a card face up.',
    'The bank pays out unless it runs dry.',
    'Draw 3 cards at the start.',
  ])('reads %s as a rule', (text) => expect(isRuleLike(text)).toBe(true));
  it.each([
    'The wizards of Hogwarts gather in the hall.',
    'Plastic tokens are shown actual size.',
    'Art by a very fine illustrator.',
  ])('does not read %s as one', (text) => expect(isRuleLike(text)).toBe(false));
  it('needs the sentence long enough', () => {
    expect(isRuleLike('Never. 3')).toBe(false);
    expect(isRuleLike('Never'.padEnd(COVERAGE_MIN_CHARS - 1, '.'))).toBe(false);
    expect(isRuleLike('You never'.padEnd(COVERAGE_MIN_CHARS, ' x'))).toBe(true);
  });
  it('matches a rule word whole, in any case', () => {
    expect(isRuleLike('Mayhem erupts across the entire board.')).toBe(false);
    expect(isRuleLike('MUST you ask about this one now?')).toBe(true);
  });
});

describe('uncitedSentences', () => {
  const pages = [
    book({
      1: ['Each player must take a board.', 'Pink tokens look pretty on the table.'],
      2: ['Never show your hand to the others.'],
    }),
    book({ 1: ['Players may trade 2 coins for 1.'] }),
  ];
  it('lists the rule-like sentences no quote holds, by book, page and number', () => {
    const cited = [{ book: 1, page: 1, quote: 'Each player must take a board.' }];
    expect(uncitedSentences(pages, cited)).toEqual([
      { book: 1, page: 2, n: 1, text: 'Never show your hand to the others.' },
      { book: 2, page: 1, n: 1, text: 'Players may trade 2 coins for 1.' },
    ]);
  });
  it('counts a sentence as cited inside a longer quote of its own page and book only', () => {
    const cited = [
      { book: 1, page: 1, quote: 'Each player must take a board. Pink tokens look pretty on the table.' },
      { book: 2, page: 2, quote: 'Never show your hand to the others.' },
      { book: 1, page: 1, quote: 'Players may trade 2 coins for 1.' },
    ];
    expect(uncitedSentences(pages, cited).map((e) => `${e.book}.${e.page}`)).toEqual(['1.2', '2.1']);
  });
  it('counts a quote that crosses a page break as cited on both its pages', () => {
    const quote = 'Each player must take a board. Never show your hand to the others.';
    const cited = [{ book: 1, page: 1, endPage: 2, quote }];
    expect(uncitedSentences(pages, cited).map((e) => `${e.book}.${e.page}`)).toEqual(['2.1']);
  });
  it('lists everything rule-like when nothing is cited', () => {
    expect(uncitedSentences(pages, [])).toHaveLength(3);
  });
});

describe('coverageBlock', () => {
  const entry = (n: number, text = `You must do thing number ${n} before the turn ends today.`): Uncited => ({
    book: 1,
    page: 3,
    n,
    text,
  });
  it('writes each as book, page, number and its first eight words', () => {
    const block = coverageBlock([entry(4)], PART, 10_000)!;
    expect(block).toContain(
      '<uncited-sentences>\nbook 1, page 3, [s4] You must do thing number 4 before the…\n</uncited-sentences>',
    );
  });
  it('keeps a short sentence whole, without an ellipsis', () => {
    const block = coverageBlock([entry(1, 'You must never pass.')], PART, 10_000)!;
    expect(block).toContain('[s1] You must never pass.\n');
  });
  it('names the part, its lines and its limit', () => {
    const block = coverageBlock([entry(1)], { name: 'SCORING', lines: 12, max: 40 }, 10_000)!;
    expect(block).toContain('rule of SCORING');
    expect(block).toContain('The draft has 12 of the 40 lines the card keeps');
    expect(block).toContain('a line past 40 is lost');
  });
  it('keeps the first entries that fit the room and stops at the first that does not', () => {
    const many = Array.from({ length: 50 }, (_, i) => entry(i + 1));
    const head = coverageBlock(many.slice(0, 1), PART, 10_000)!;
    const room = tokensOf(head.length) + 40;
    const block = coverageBlock(many, PART, room)!;
    const kept = block.split('\n').filter((l) => l.startsWith('book '));
    expect(kept.length).toBeGreaterThan(1);
    expect(kept.length).toBeLessThan(50);
    expect(kept[0]).toContain('[s1]');
    expect(kept.at(-1)).toContain(`[s${kept.length}]`);
    expect(tokensOf(block.length)).toBeLessThanOrEqual(room + 10);
  });
  it('shows eight words whole and cuts a ninth with an ellipsis', () => {
    const eight = 'one two three four five six seven eight';
    expect(coverageBlock([entry(1, eight)], PART, 10_000)).toContain(`[s1] ${eight}\n`);
    expect(coverageBlock([entry(1, `${eight} nine`)], PART, 10_000)).toContain(`[s1] ${eight}…\n`);
  });
  it('fits an entry exactly to the room, whatever its length', () => {
    for (const extra of [0, 1, 2]) {
      const e = entry(1, `${'x'.repeat(10 + extra)} must do it`);
      const whole = coverageBlock([e], PART, 10_000)!;
      const line = whole.split('\n').find((l) => l.startsWith('book '))!;
      const head = whole.slice(0, whole.indexOf('\n<uncited-sentences>'));
      const need = tokensOf(head.length + 40) + tokensOf(line.length + 1);
      expect(coverageBlock([e], PART, need)).toBe(whole);
      expect(coverageBlock([e], PART, need - 1)).toBeNull();
    }
  });
  it('is none for no entries or no room for one', () => {
    expect(coverageBlock([], PART, 10_000)).toBeNull();
    expect(coverageBlock([entry(1)], PART, 1)).toBeNull();
  });
});
