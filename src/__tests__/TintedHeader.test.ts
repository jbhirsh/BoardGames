// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { INK } from '../components/sharedClasses';
import { BAND_SHARE, bandInk, shiftHue } from '../utils/tint';
import { BLOCKS, token } from './themeTokens';

const lum = (hex: string) => {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** The band's top colour in a theme, as the browser mixes it: the edge's complement over white or the theme's surface. */
const mixed = (edge: string, theme: 'light' | 'dark') => {
  const base = theme === 'dark' ? token(BLOCKS.dark, 'surface') : '#ffffff';
  const share = BAND_SHARE[theme];
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          share * parseInt(shiftHue(edge, 180).slice(i, i + 2), 16) + (1 - share) * parseInt(base.slice(i, i + 2), 16),
        )
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('TintedHeader ink', () => {
  it('writes dark ink in the light theme and light ink in the dark one', () => {
    expect(bandInk(false)).toBe('dark');
    expect(bandInk(true)).toBe('light');
  });

  for (const theme of ['light', 'dark'] as const)
    it(`keeps every writing and accent colour at 4.5:1 on the ${theme} band of any edge colour`, () => {
      const steps = [0, 51, 102, 153, 204, 255];
      const ink = INK[bandInk(theme === 'dark')];
      for (const r of steps)
        for (const g of steps)
          for (const b of steps) {
            const edge = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
            for (const key of ['--color-text', '--color-text2', '--color-text3', '--color-blue', '--color-blue2'])
              expect(ratio(ink[key]!, mixed(edge, theme)), `${key} on ${edge}`).toBeGreaterThanOrEqual(4.5);
          }
    });
});
