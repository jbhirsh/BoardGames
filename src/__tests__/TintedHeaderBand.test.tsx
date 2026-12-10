import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TintedHeader from '../components/TintedHeader';
import { stubMatchMedia } from './helpers/stubMatchMedia';

afterEach(() => vi.unstubAllGlobals());

const band = (dark: boolean, props: { grab?: boolean } = {}) => {
  stubMatchMedia(dark);
  const { container } = render(
    <TintedHeader edge="#336699" {...props}>
      x
    </TintedHeader>,
  );
  return container.firstElementChild as HTMLElement;
};

describe('TintedHeader', () => {
  it('fades the band into the sheet surface, and takes the cut-outs from the ink that is on it', () => {
    const light = band(false);
    expect(light.style.backgroundImage).toMatch(
      /^linear-gradient\(to bottom, color-mix\(.*white\), var\(--color-surface\)\)$/,
    );
    expect(light.style.getPropertyValue('--icon-cut')).toMatch(/ 40%, white\)$/);
    expect(light.style.getPropertyValue('--color-text')).toBe('#000000');
    const dark = band(true);
    expect(dark.style.backgroundImage).toMatch(/var\(--color-surface\)\), var\(--color-surface\)\)$/);
    expect(dark.style.getPropertyValue('--icon-cut')).toMatch(/ 78%, black\)$/);
    expect(dark.style.getPropertyValue('--color-text')).not.toBe('#000000');
  });

  it('marks itself as the pop-up’s swipe-down handle only when asked', () => {
    expect(band(false, { grab: true })).toHaveAttribute('data-sheet-grab', 'true');
    expect(band(false)).not.toHaveAttribute('data-sheet-grab');
  });

  it('is the art-matte grey, in dark ink, with no edge colour', () => {
    stubMatchMedia(true);
    const { container } = render(<TintedHeader>x</TintedHeader>);
    const header = container.firstElementChild as HTMLElement;
    expect(header.style.backgroundImage).toBe('');
    expect(header.style.getPropertyValue('--color-text')).toBe('#000000');
  });
});
