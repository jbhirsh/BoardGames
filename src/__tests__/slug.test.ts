// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { SLUG_RE, isSuggestionId } from '../../api/_lib/slug';

describe('SLUG_RE', () => {
  it('takes 1 to 64 lowercase letters, digits and hyphens, a letter or digit first', () => {
    for (const ok of ['a', '7', 'azul', 'two-player', 'a-', `a${'-'.repeat(63)}`, 'x'.repeat(64)])
      expect(SLUG_RE.test(ok), ok).toBe(true);
    for (const bad of ['', '-a', 'A', 'a_b', 'a b', 'a.b', 'x'.repeat(65), 'ab\n', 'ab\ncd', 'ab/'])
      expect(SLUG_RE.test(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('isSuggestionId', () => {
  it('is true for an id starting sug-, and for nothing else', () => {
    expect(isSuggestionId('sug-abc123')).toBe(true);
    expect(isSuggestionId('sug-')).toBe(true);
    for (const other of ['', 'sug', 'azul', 'xsug-abc', 'abc-sug-', 'abc-sug-def', 'SUG-abc', 'suggestions:active'])
      expect(isSuggestionId(other), other).toBe(false);
  });
});
