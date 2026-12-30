// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { coverageBlock, tokensOf, uncitedSentences, type Uncited } from '../../api/_lib/cardCoverage';

// Whatever a rulebook holds, the list never repeats a cited sentence and never outgrows its room.

// Any line, or one long and ruleish enough for the list to take.
const anyLine = fc.string({ minLength: 0, maxLength: 120 }).map((s) => s.replace(/\s+/g, ' ').trim());
const ruleLine = anyLine.map((s) => `Each player must draw two cards ${s}`.trim());
const sentence = fc.oneof(anyLine, ruleLine);
const pagesOf = fc.array(fc.tuple(fc.integer({ min: 1, max: 30 }), fc.array(sentence, { maxLength: 8 })), {
  maxLength: 6,
});
const bookOf = pagesOf.map((pages) => new Map(pages));

describe('uncitedSentences', () => {
  it('holds no sentence of a quote on its own page, and every entry is a sentence of its book', async () => {
    await fc.assert(
      fc.property(fc.array(bookOf, { minLength: 1, maxLength: 3 }), fc.integer({ min: 0, max: 5 }), (books, take) => {
        const cited = books.flatMap((pages, i) =>
          [...pages].slice(0, take).map(([page, ss]) => ({ book: i + 1, page, quote: ss.join(' ') })),
        );
        const entries = uncitedSentences(books, cited);
        expect(entries.length).toBeLessThanOrEqual(books.flatMap((pages) => [...pages.values()].flat()).length);
        for (const e of entries) {
          expect(books[e.book - 1]!.get(e.page)![e.n - 1]).toBe(e.text);
          const quotes = cited.filter((c) => c.book === e.book && c.page === e.page);
          expect(quotes.some((c) => c.quote.includes(e.text))).toBe(false);
        }
      }),
    );
  });
});

describe('coverageBlock', () => {
  it('stays inside its room, or is none', async () => {
    const entry = fc.record({
      book: fc.integer({ min: 1, max: 3 }),
      page: fc.integer({ min: 1, max: 99 }),
      n: fc.integer({ min: 1, max: 60 }),
      text: fc.string({ minLength: 25, maxLength: 200 }).map((s) => s.replace(/\s+/g, ' ')),
    });
    await fc.assert(
      fc.property(fc.array(entry, { maxLength: 80 }), fc.integer({ min: 0, max: 5000 }), (entries: Uncited[], room) => {
        const block = coverageBlock(entries, { name: 'HOWTO', lines: 3, max: 60 }, room);
        if (block !== null) expect(tokensOf(block.length)).toBeLessThanOrEqual(room + 20);
      }),
    );
  });
});
