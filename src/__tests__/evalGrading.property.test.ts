// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { citations, parseJudgeVerdict, withoutCitations } from '../../eval/grading';

// The judge's reply and the assistant's answer (eval/grading.ts) are a
// model's output: whatever text it writes.

const text = fc.oneof(fc.string(), fc.json(), fc.string({ unit: 'grapheme' }));
// A citation as written: optional rulebook, "p."/"pp.", pages and ranges,
// several per bracket.
const page = fc.integer({ min: 1, max: 999 });
const pages = fc
  .array(
    fc.oneof(
      page.map(String),
      fc.tuple(page, page).map(([a, b]) => `${a}–${b}`),
    ),
    { minLength: 1, maxLength: 4 },
  )
  .chain((list) => fc.constantFrom(', ', ' and ', ', and ', ' & ').map((sep) => list.join(sep)));
const one = fc
  .tuple(
    fc.constantFrom('', 'Catan ', 'Europe, ', 'see ', 'Cities And Knights '),
    fc.constantFrom('p. ', 'pp. ', 'p.'),
    pages,
  )
  .map(([name, p, list]) => `${name}${p}${list}`);
const citation = fc
  .tuple(fc.array(one, { minLength: 1, maxLength: 3 }), fc.constantFrom('; ', ', '))
  .map(([list, sep]) => `(${list.join(sep)})`);

describe('parseJudgeVerdict, for any reply', () => {
  it('never throws, and answers PASS or FAIL with a reason', async () => {
    await fc.assert(
      fc.property(text, (raw) => {
        const { verdict, reason } = parseJudgeVerdict(raw);
        expect(['PASS', 'FAIL']).toContain(verdict);
        expect(reason.length).toBeGreaterThan(0);
      }),
    );
  });

  it('reads back the verdict and reason it was given', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom('PASS', 'FAIL'),
        fc.string().filter((r) => r.trim() !== ''),
        (verdict, reason) => {
          expect(parseJudgeVerdict(JSON.stringify({ verdict, reason }))).toEqual({ verdict, reason: reason.trim() });
        },
      ),
    );
  });
});

describe('citations, for any answer', () => {
  it('never throws, finds only bracketed pieces of the answer, and removes just those', async () => {
    await fc.assert(
      fc.property(text, (answer) => {
        const found = citations(answer);
        for (const cite of found) {
          expect(answer).toContain(cite);
          expect(cite.startsWith('(') && cite.endsWith(')')).toBe(true);
        }
        expect(withoutCitations(answer).length).toBe(answer.length - found.join('').length);
      }),
    );
  });

  it('finds a citation wherever it is written, between any words', async () => {
    await fc.assert(
      fc.property(
        fc.string().map((s) => s.replace(/[()]/g, '')),
        citation,
        fc.string().map((s) => s.replace(/[()]/g, '')),
        (before, cite, after) => {
          expect(citations(`${before} ${cite} ${after}`)).toEqual([cite]);
        },
      ),
    );
  });

  it('reads a long page list, closed or not, in one pass', async () => {
    // The old pattern backtracked over every way to split such a list: 20
    // items took a minute. A list as long as a bracket group can hold is
    // read at once here, or the test times out.
    await fc.assert(
      fc.property(fc.integer({ min: 10, max: 60 }), fc.constantFrom(')', ', and the almanac)', ''), (n, end) => {
        const list = Array.from({ length: n }, (_, i) => `p. ${i + 1}`).join(', ');
        expect(Array.isArray(citations(`See (${list}${end}.`))).toBe(true);
      }),
    );
  });
});
