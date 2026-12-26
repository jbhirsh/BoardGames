// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { voteLabel } from '../utils/voteLabel';

// A game's name can come from a friend's suggestion, so any string is one.
describe('voteLabel', () => {
  it('starts with the words the button shows and keeps the name whole', async () => {
    await fc.assert(
      fc.property(fc.boolean(), fc.nat(), fc.string(), (voted, count, name) => {
        const verb = voted ? 'Voted' : 'Vote';
        const label = voteLabel(voted, count, name);
        expect(label.startsWith(count === 0 ? verb : `${verb} · ${count}`)).toBe(true);
        expect(label).toContain(name);
      }),
    );
  });
});
