/** Turns a `#rrggbb` colour around the colour wheel by `degrees`, keeping its lightness and saturation. */
import { must } from '../../shared/must.ts';

export function shiftHue(hex: string, degrees: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(must(r), must(g), must(b));
  const min = Math.min(must(r), must(g), must(b));
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((must(g) - must(b)) / d) % 6;
    else if (max === g) h = (must(b) - must(r)) / d + 2;
    else h = (must(r) - must(g)) / d + 4;
  }
  const hue = (((h * 60 + degrees) % 360) + 360) % 360;
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Hero hue shift per pop-up page, enough to tell neighbouring versions apart. */
export const PAGE_HUE = 160;

/** Complement share kept in a band per theme; the rest is white or dark surface. */
export const BAND_SHARE = { light: 0.3, dark: 0.38 } as const;

/**
 * A header band's top: the edge colour's complement, softened toward white or the dark surface, fading into it
 * (`bandFade`).
 */
export const bandColor = (edge: string, dark: boolean): string =>
  dark
    ? `color-mix(in srgb, ${shiftHue(edge, 180)} ${BAND_SHARE.dark * 100}%, var(--color-surface))`
    : `color-mix(in srgb, ${shiftHue(edge, 180)} ${BAND_SHARE.light * 100}%, white)`;

/** The band background: its colour, fading into what it sits on. */
export const bandFade = (band: string, into = 'var(--color-surface)'): string =>
  `linear-gradient(to bottom, ${band}, ${into})`;

/** The writing on a band: dark ink in the light theme, light ink in the dark one. */
export const bandInk = (dark: boolean): 'dark' | 'light' => (dark ? 'light' : 'dark');
