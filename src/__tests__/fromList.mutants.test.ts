// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { backToPage, cameFromPage } from '../utils/fromList';

describe('cameFromPage and backToPage', () => {
  it('carry a page through the router state and back', () => {
    expect(cameFromPage('/rules/catan')).toEqual({ backTo: '/rules/catan' });
    expect(backToPage(cameFromPage('/rules/catan'))).toBe('/rules/catan');
    expect(backToPage({ backTo: '/rules/catan/' })).toBe('/rules/catan/');
  });

  it('takes only a path on this site', () => {
    expect(backToPage({ backTo: 'rules' })).toBeUndefined();
    expect(backToPage({ backTo: '//evil.example' })).toBeUndefined();
    expect(backToPage({ backTo: 7 })).toBeUndefined();
    expect(backToPage(null)).toBeUndefined();
    expect(backToPage({})).toBeUndefined();
  });
});
