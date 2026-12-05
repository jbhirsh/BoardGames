import { describe, expect, it } from 'vitest';
import { KW, KEYWORD_GROUPS } from '../data/keywords';

// The keywords sheet's groups (#408): every keyword sits in exactly one.
describe('KEYWORD_GROUPS', () => {
  it('holds every keyword exactly once', () => {
    const ids = KEYWORD_GROUPS.flatMap((g) => g.ids);
    expect([...ids].sort()).toEqual(Object.keys(KW).sort());
  });
});
