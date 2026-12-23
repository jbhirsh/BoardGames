// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { pageLabel, pageSpoken } from '../utils/pageLabel';

describe('pageLabel', () => {
  it('names one page, or both of a quote a page break cuts', () => {
    expect(pageLabel(9)).toBe('p.9');
    expect(pageLabel(9, 10)).toBe('pp. 9–10');
    expect(pageSpoken(9)).toBe('page 9');
    expect(pageSpoken(9, 10)).toBe('pages 9 to 10');
  });
});
