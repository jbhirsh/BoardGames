import type { Page } from '@playwright/test';

// Stand-in edition covers for the box art picker (#408), same-origin. Tall, wide and square like
// real covers, each with a top band and edge ring so the crop shows.

const SHAPES = {
  tall: { width: 300, height: 450, hue: 20 },
  wide: { width: 450, height: 300, hue: 200 },
  square: { width: 400, height: 400, hue: 120 },
} as const;
export type CoverShape = keyof typeof SHAPES;

const PATH = '/e2e-covers/';

/** The address of a drawn cover: `n` makes another of the same shape, a different colour. */
export const coverUrl = (shape: CoverShape, n = 0): string => `${PATH}${shape}-${n}.svg`;

const svg = (shape: CoverShape, n: number): string => {
  const { width, height, hue } = SHAPES[shape];
  const h = (hue + n * 47) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="hsl(${h} 55% 38%)"/>
  <rect x="6" y="6" width="${width - 12}" height="${height - 12}" fill="none" stroke="hsl(${h} 70% 80%)" stroke-width="6"/>
  <rect x="${width * 0.12}" y="${height * 0.08}" width="${width * 0.76}" height="${height * 0.16}" fill="hsl(${h} 70% 90%)"/>
  <circle cx="${width / 2}" cy="${height * 0.62}" r="${Math.min(width, height) * 0.22}" fill="hsl(${(h + 40) % 360} 65% 60%)"/>
</svg>`;
};

/** Serves the drawn covers (coverUrl) on the preview's origin. */
export async function serveCovers(page: Page): Promise<void> {
  await page.route(`**${PATH}*.svg`, (route) => {
    const [, shape, n] = /(?<![a-z])([a-z]+)-(\d+)\.svg$/.exec(new URL(route.request().url()).pathname) ?? [];
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: svg((shape as CoverShape | undefined) ?? 'square', Number(n ?? 0)),
    });
  });
}
