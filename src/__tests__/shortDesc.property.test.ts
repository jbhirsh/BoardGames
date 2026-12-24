// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { shortDesc as apiShortDesc } from '../../api/_lib/shortDesc';
import { shortDesc } from '../utils/shortDesc';

// The first-sentence rule exists twice (API and page can't import): both must agree.

const text = fc.oneof(fc.string(), fc.stringMatching(/^[A-Za-z .!?"')\]”\n]{0,60}$/));

describe('shortDesc, for any text', () => {
  it('is the same in the API and on the page', async () => {
    await fc.assert(
      fc.property(text, (desc) => {
        expect(apiShortDesc(desc)).toBe(shortDesc(desc));
      }),
    );
  });

  it('never throws, and is a prefix of the trimmed text', async () => {
    await fc.assert(
      fc.property(text, (desc) => {
        const short = apiShortDesc(desc);
        expect(desc.trim().startsWith(short)).toBe(true);
      }),
    );
  });
});
