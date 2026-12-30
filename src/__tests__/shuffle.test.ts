// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { shuffled } from '../utils/shuffle';

describe('a shuffle', () => {
  it('draws one number for each place but the last one left', () => {
    const random = vi.fn(() => 0);
    expect(shuffled([1, 2, 3, 4], random)).toEqual([2, 3, 4, 1]);
    expect(random).toHaveBeenCalledTimes(3);
  });
});
