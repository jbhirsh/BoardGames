// The owner’s box art picker (#408).
import { coverUrl, serveCovers } from '../covers';
import type { Page } from '@playwright/test';
import { answer, CASCADIA_PREVIEW, type Scenario } from './kit';
import { operationOf, expect } from '../fixtures';

/** The owner's box art picker (#408): English editions of one game, drawn covers from the preview origin (covers.ts). */
const EDITIONS = {
  outcome: 'found',
  covers: [
    { imageId: 11, thumbnail: coverUrl('wide', 0), name: 'Faraway', year: 2021, main: true },
    { imageId: 12, thumbnail: coverUrl('tall', 1), name: 'Faraway, second printing', year: 2022, main: false },
    { imageId: 13, thumbnail: coverUrl('square', 2), name: 'Faraway, deluxe', year: 2023, main: false },
    { imageId: 14, thumbnail: coverUrl('tall', 3), name: 'Faraway, retail', year: 2024, main: false },
  ],
};

/** The add form, looked up, with the picker's answer to `covers` (stubbed, or never answered when null). */
async function openAddPicker(page: Page, covers: unknown): Promise<void> {
  await answer(page, 'Session', { session: { admin: true } });
  await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
  await answer(page, 'PreviewGame', {
    previewGame: { ...CASCADIA_PREVIEW, details: { ...CASCADIA_PREVIEW.details, name: 'Faraway', bggId: 385761 } },
  });
  if (covers === null) {
    await page.route(
      (url) => url.pathname === '/api/graphql',
      (route) =>
        operationOf(route.request())?.operationName === 'BoxArtCovers'
          ? new Promise(() => undefined)
          : route.fallback(),
    );
  } else await answer(page, 'BoxArtCovers', { boxArtCovers: covers });
  await serveCovers(page);
  await page.goto('/?c=want&v=grid');
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
  const form = page.getByRole('form', { name: 'Add a game' });
  await form.getByLabel('Game').fill('Faraway');
  await form.getByRole('button', { name: 'Look up' }).click();
}

/** Opens the Box art sheet from the match card's cover. */
const openArtSheet = async (page: Page, game = 'Faraway') => {
  await page.getByRole('button', { name: `Change box art for ${game}` }).click();
  await expect(page.getByRole('dialog', { name: 'Box art' })).toBeVisible();
};

/** Opens the Add picker on Faraway's editions, its Box art sheet, and the second printing; returns the framing preview. */
const openFarawayPreview = async (page: Page) => {
  await openAddPicker(page, EDITIONS);
  await openArtSheet(page);
  await page.getByRole('radio', { name: 'Faraway, second printing (2022)' }).check();
  const preview = page.getByRole('slider', { name: 'Frame the box art for Faraway' });
  await expect(preview.getByRole('presentation')).toBeVisible();
  return preview;
};

/** The owner's box art picker in every state. */
export const BOX_ART_PICKER: Scenario[] = [
  {
    name: 'box-art-picker-loading',
    open: async (page) => {
      await openAddPicker(page, null);
      await openArtSheet(page);
      await expect(page.getByText('Looking up the covers…')).toBeVisible();
    },
  },
  {
    name: 'box-art-picker-covers',
    open: async (page) => {
      await openAddPicker(page, EDITIONS);
      await openArtSheet(page);
      const strip = page.getByRole('radiogroup', { name: 'Box art for Faraway' });
      await expect(strip.getByRole('radio')).toHaveCount(4);
      await strip.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'box-art-picker-framing',
    open: async (page) => {
      const preview = await openFarawayPreview(page);
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await preview.press('ArrowDown');
      await preview.scrollIntoViewIfNeeded();
    },
  },
  {
    // Zoomed out past filling: the whole cover inside the square, its border showing.
    name: 'box-art-picker-whole-cover',
    open: async (page) => {
      const preview = await openFarawayPreview(page);
      const out = page.getByRole('button', { name: 'Zoom out' });
      while (await out.isEnabled()) await out.click();
      await preview.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'box-art-picker-none',
    open: async (page) => {
      await openAddPicker(page, { outcome: 'none', covers: [] });
      await openArtSheet(page);
      await expect(page.getByRole('radiogroup', { name: 'Box art for Faraway' })).toHaveCount(0);
      await expect(page.getByText(/keeps its main image/)).toBeVisible();
    },
  },
  {
    name: 'box-art-picker-failed',
    open: async (page) => {
      await openAddPicker(page, { outcome: 'unavailable', covers: [] });
      await openArtSheet(page);
      const retry = page.getByRole('button', { name: 'Try again' });
      await expect(retry).toBeVisible();
      await retry.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'box-art-picker-edit',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await answer(page, 'BoxArtCovers', { boxArtCovers: EDITIONS });
      await serveCovers(page);
      await page.goto('/?c=want&v=grid');
      await page
        .getByRole('button', { name: /^Edit / })
        .first()
        .click();
      await page.getByRole('button', { name: /^Change box art for / }).click();
      const strip = page.getByRole('radiogroup', { name: /^Box art for / });
      await expect(strip.getByRole('radio')).toHaveCount(4);
    },
  },
];
