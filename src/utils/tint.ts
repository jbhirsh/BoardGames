/** Turns a `#rrggbb` colour around the colour wheel by `degrees`, keeping its lightness and saturation. */
export function shiftHue(hex: string, degrees: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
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

/** How far each page of a game's pop-up turns the hero's colour from the game's: far enough that neighbouring versions read as different. */
export const PAGE_HUE = 160;

/** How much of the complementary colour a band keeps in each theme; the rest is the page's white, or the sheet's own dark surface. */
export const BAND_SHARE = { light: 0.3, dark: 0.38 } as const;

/**
 * The colour a box art's edge becomes as the top of a header band: its complement on the colour wheel, softened
 * toward white in the light theme and toward the sheet's surface in the dark one. The band fades down into that
 * surface (see `bandFade`), so the sheet and its header read as one.
 */
export const bandColor = (edge: string, dark: boolean): string =>
  dark
    ? `color-mix(in srgb, ${shiftHue(edge, 180)} ${BAND_SHARE.dark * 100}%, var(--color-surface))`
    : `color-mix(in srgb, ${shiftHue(edge, 180)} ${BAND_SHARE.light * 100}%, white)`;

/** The band as a background: its colour at the top, fading at the bottom into what the band sits on (the sheet's surface, or a page's own background). */
export const bandFade = (band: string, into = 'var(--color-surface)'): string =>
  `linear-gradient(to bottom, ${band}, ${into})`;

/** The writing on a band: dark ink in the light theme, light ink in the dark one. */
export const bandInk = (dark: boolean): 'dark' | 'light' => (dark ? 'light' : 'dark');
