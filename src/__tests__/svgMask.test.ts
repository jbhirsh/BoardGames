// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { svgMask } from '../utils/svgMask';

describe('svgMask', () => {
  it('holds the whole drawing in one address, with nothing that ends it early', () => {
    const mask = svgMask(40, 20, '<path d="M0 0h9"/>');
    const [, address] = /^url\("data:image\/svg\+xml,([^"#<>]+)"\)$/.exec(mask)!;
    expect(decodeURIComponent(address!)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><path d="M0 0h9"/></svg>',
    );
  });
});
