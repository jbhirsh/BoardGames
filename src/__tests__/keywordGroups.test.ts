// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { KEYWORD_GROUPS, KW } from '../data/keywords';
import { KEYWORD_ICON_PATHS } from '../components/keywordIconPaths';

describe('the keyword groups', () => {
  it('hold every keyword exactly once', () => {
    const all = KEYWORD_GROUPS.flatMap((g) => g.keywords);
    expect([...all].sort()).toEqual(Object.keys(KW).sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('are the three groups the pickers show, in order', () => {
    expect(KEYWORD_GROUPS.map((g) => g.title)).toEqual(['How it plays', 'Kind of game', 'Good for']);
  });

  it('give every keyword its own icon', () => {
    const icons = Object.values(KEYWORD_ICON_PATHS);
    expect(Object.keys(KEYWORD_ICON_PATHS).sort()).toEqual(Object.keys(KW).sort());
    expect(new Set(icons).size).toBe(icons.length);
  });
});
