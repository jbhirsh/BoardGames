// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { POLL_KEY_RE, bggKey, cleanTitle } from '../../api/_lib/polls';

// A poll's title and keys (api/_lib/polls.ts) over whatever a person or a link hands over.

describe('cleanTitle, for any text', () => {
  it('never throws, stays within 60 characters, holds no control character and is never empty', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (raw) => {
        const title = cleanTitle(raw);
        expect(Array.from(title).length).toBeLessThanOrEqual(60);
        expect(/\p{C}/u.test(title)).toBe(false);
        expect(title.length).toBeGreaterThan(0);
        expect(title).toBe(title.trim());
      }),
    );
  });

  it('leaves an already clean title alone', async () => {
    await fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,40}[A-Za-z0-9]$/), (raw) => {
        expect(cleanTitle(raw)).toBe(raw);
      }),
    );
  });
});

describe('bggKey', () => {
  it('always makes a key the pattern takes, for any BoardGameGeek id the API accepts', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 999_999_999 }), (id) => {
        expect(POLL_KEY_RE.test(bggKey(id))).toBe(true);
      }),
    );
  });
});
