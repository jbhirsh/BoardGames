// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { KEYWORD_GROUPS, KW } from '../data/keywords';

describe('KEYWORD_GROUPS order', () => {
  it('lists each group’s keywords alphabetically by their labels', () => {
    for (const g of KEYWORD_GROUPS) {
      const labels = g.keywords.map((k) => KW[k]);
      expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
    }
  });
});
