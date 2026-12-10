// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { shortProblem } from '../../api/_lib/writeUp';

// The one-line description is one sentence, however wide the gap after a full stop.
describe('shortProblem, a second sentence', () => {
  const first = 'Race around the board collecting sets of cards to score';
  it('is found after one space, or after more than one', () => {
    for (const gap of [' ', '  ', '   ']) {
      const text = `${first}.${gap}Win it`;
      expect(text.length).toBeGreaterThanOrEqual(60);
      expect(text.length).toBeLessThanOrEqual(78);
      expect(shortProblem(text)).toBe('the one-line description is more than one sentence');
    }
  });
  it('is not found in a line that ends on its full stop', () => {
    expect(shortProblem(`${first} fast.`)).toBeNull();
  });
});
