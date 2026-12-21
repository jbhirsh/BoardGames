// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { SLUG_RE, freeSlug, isSuggestionId, slugOfName } from '../../api/_lib/slug';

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

describe('slugOfName', () => {
  it('makes lowercase words joined by hyphens, accents and symbols dropped', () => {
    expect(slugOfName('Spirit Island')).toBe('spirit-island');
    expect(slugOfName('  Sushi Go Party!  ')).toBe('sushi-go-party');
    expect(slugOfName('Café Déjà Vu')).toBe('cafe-deja-vu');
    expect(slugOfName('Skull & Roses')).toBe('skull-and-roses');
    expect(slugOfName('7 Wonders: Duel')).toBe('7-wonders-duel');
    expect(slugOfName('!!!')).toBe('');
  });

  it('stays a valid slug, short enough to number', () => {
    const slug = slugOfName(`${'word '.repeat(30)}end`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
    expect(SLUG_RE.test(slug)).toBe(true);
  });
});

describe('freeSlug', () => {
  it('numbers a taken slug from 2', () => {
    expect(freeSlug('azul', new Set())).toBe('azul');
    expect(freeSlug('azul', new Set(['azul']))).toBe('azul-2');
    expect(freeSlug('azul', new Set(['azul', 'azul-2']))).toBe('azul-3');
  });
});
