// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { sectionsProblem, trimmed } from '../../api/_lib/writeUp';
import { flagsStillThere, publishProblem, type EditSection } from '../utils/writeUpEdit';

// What the owner types in the write-up sheet is outside input: any text, in
// any number of sections. The sheet's check before Publish must agree with
// the API's on everything they both check, so a write-up the sheet passes
// isn't refused for its count, lengths or headings, and one the API takes
// isn't blocked.

/** Text as the owner might type it: words and spaces, blanks, line breaks, now and then past a limit. */
const typed = fc.oneof(
  fc.stringMatching(/^[A-Za-z0-9 ,!?'-]{0,30}$/),
  fc.constantFrom('', '   ', 'Same', ' Same ', 'Line one\nline two'),
  fc.stringMatching(/^[a-z ]{55,65}$/),
  fc.stringMatching(/^[a-z ]{995,1005}$/),
);
const sections = fc.array(
  fc.record({ heading: typed, body: typed, unsourced: fc.array(fc.string(), { maxLength: 2 }) }),
  { maxLength: 7 },
);

describe('publishProblem, for anything typed', () => {
  it('never throws, and passes exactly what the API would', () => {
    fc.assert(
      fc.property(sections, (typedSections: EditSection[]) => {
        const sheet = publishProblem(typedSections);
        // The API takes no sections at all as clearing the write-up (publishWriteUp), and judges the rest.
        const api = typedSections.length === 0 ? null : sectionsProblem(trimmed(typedSections));
        expect(sheet === null).toBe(api === null);
      }),
      { numRuns: 500 },
    );
  });
});

describe('flagsStillThere, for any section and flags', () => {
  it('never throws, and keeps exactly the flags still in the section, in their order', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.array(fc.string(), { maxLength: 6 }), (heading, body, unsourced) => {
        const kept = flagsStillThere({ heading, body, unsourced });
        const text = `${heading}\n${body}`;
        expect(kept).toEqual(unsourced.filter((word) => text.includes(word)));
        for (const word of kept) expect(text).toContain(word);
      }),
      { numRuns: 500 },
    );
  });

  it('keeps a flag whose word is still there, whatever else the owner changed', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.string({ minLength: 1 }),
        fc.string(),
        fc.string(),
        (before, word, after, heading) => {
          expect(flagsStillThere({ heading, body: `${before}${word}${after}`, unsourced: [word] })).toEqual([word]);
        },
      ),
    );
  });
});
