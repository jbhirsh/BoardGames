// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { shortDesc as apiShortDesc } from '../../api/_lib/shortDesc';
import { shortDesc } from '../utils/shortDesc';

// The first sentence of a description exists twice, as the API and the page
// can't import each other (api/_lib/shortDesc.ts): any text must read the same in both.

const text = fc.oneof(fc.string(), fc.stringMatching(/^[A-Za-z .!?"')\]”\n]{0,60}$/));

describe('shortDesc, for any text', () => {
  it('is the same in the API and on the page', () => {
    fc.assert(
      fc.property(text, (desc) => {
        expect(apiShortDesc(desc)).toBe(shortDesc(desc));
      }),
    );
  });

  it('never throws, and is a prefix of the trimmed text', () => {
    fc.assert(
      fc.property(text, (desc) => {
        const short = apiShortDesc(desc);
        expect(desc.trim().startsWith(short)).toBe(true);
      }),
    );
  });
});
