// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { sectionsProblem, trimmed } from '../../api/_lib/writeUp';
import { flagsStillThere, publishProblem, type EditSection } from '../utils/writeUpEdit';

// Typed write-ups are outside input. The sheet's pre-Publish check must
// agree with the API's.

/** Text as the owner might type it: words and spaces, blanks, line breaks, now and then past a limit. */
const typed = fc.oneof(
  fc.stringMatching(/^[A-Za-z0-9 ,!?'-]{0,30}$/),
  fc.constantFrom('', '   ', 'Same', ' Same ', 'Line one\nline two'),
  fc.stringMatching(/^[a-z ]{55,65}$/),
  fc.stringMatching(/^[a-z ]{995,1005}$/),
);
const section = fc.record({
  heading: typed,
  body: typed,
  unsourced: fc.array(fc.string(), { maxLength: 2 }),
  tooLong: fc.array(fc.string(), { maxLength: 0 }),
});

describe('publishProblem, for anything typed', () => {
  it.each([
    ['a few sections', { maxLength: 3 }, 250],
    ['more than a few, up to the most allowed', { minLength: 4, maxLength: 5 }, 125],
    ['more than the most allowed', { minLength: 6, maxLength: 7 }, 125],
  ])('never throws, and passes exactly what the API would, for %s', async (_, size, numRuns) => {
    await fc.assert(
      fc.property(fc.array(section, size), (typedSections: EditSection[]) => {
        const sheet = publishProblem(typedSections);
        // The API takes no sections at all as clearing the write-up (publishWriteUp), and judges the rest.
        const api = typedSections.length === 0 ? null : sectionsProblem(trimmed(typedSections));
        expect(sheet === null).toBe(api === null);
      }),
      { numRuns },
    );
  });
});

describe('flagsStillThere, for any section and flags', () => {
  it('never throws, and keeps exactly the flags still in the section, in their order', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.string(), fc.array(fc.string(), { maxLength: 6 }), (heading, body, unsourced) => {
        const kept = flagsStillThere({ heading, body, unsourced, tooLong: [] });
        const text = `${heading}\n${body}`;
        expect(kept).toEqual(unsourced.filter((word) => text.includes(word)));
        for (const word of kept) expect(text).toContain(word);
      }),
      { numRuns: 500 },
    );
  });

  it('keeps a flag whose word is still there, whatever else the owner changed', async () => {
    await fc.assert(
      fc.property(
        fc.string(),
        fc.string({ minLength: 1 }),
        fc.string(),
        fc.string(),
        (before, word, after, heading) => {
          expect(
            flagsStillThere({ heading, body: `${before}${word}${after}`, unsourced: [word], tooLong: [] }),
          ).toEqual([word]);
        },
      ),
    );
  });
});
