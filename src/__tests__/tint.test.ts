// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { shiftHue } from '../utils/tint';

describe('shiftHue', () => {
  it('turns a green to a purple', () => {
    expect(shiftHue('#3d8621', 160)).toBe('#482186');
  });
  it('leaves greys alone and comes back after a full turn', async () => {
    expect(shiftHue('#808080', 90)).toBe('#808080');
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffff }), fc.integer({ min: -720, max: 720 }), (rgb, deg) => {
        const hex = `#${rgb.toString(16).padStart(6, '0')}`;
        expect(shiftHue(hex, deg)).toMatch(/^#[0-9a-f]{6}$/);
        expect(shiftHue(hex, 360)).toBe(hex);
      }),
    );
  });
});
