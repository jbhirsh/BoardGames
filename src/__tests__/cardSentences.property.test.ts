// @vitest-environment node
// What holds for any pages and any sentence numbers a draft may answer with.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { pagesOf, sourceProblem } from '../../api/_lib/cardDraft.ts';
import { quoteAcross, QUOTE_CHARS_MAX, sentencePages } from '../../api/_lib/cardSentences.ts';

// A page of sentences and line breaks, ending mid-sentence or not, a word perhaps hyphenated there.
const sentence = fc.stringMatching(/^[A-Z][a-z]{1,9}( [a-z0-9]{1,9}){1,20}\.$/);
const page = fc
  .tuple(fc.array(sentence, { minLength: 1, maxLength: 5 }), fc.constantFrom('', ' Then the', ' Then per-'))
  .map(([sentences, open]) => `${sentences.join('\n')}${open}`);

test('a quote across a page break is short and is found across that break', async () => {
  await fc.assert(
    fc.property(page, page, fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 4 }), (a, b, first, last) => {
      const book = `[Page 1]\n${a}\n\n[Page 2]\nform ${b}`;
      const quote = quoteAcross(sentencePages(book), 1, first, 2, last);
      expect(quote.length).toBeLessThanOrEqual(QUOTE_CHARS_MAX);
      if (quote !== '') expect(sourceProblem([pagesOf(book)], { book: 1, page: 1, endPage: 2, quote })).toBeNull();
    }),
  );
});
