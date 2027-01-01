// The Rule Helper's campaign pickers: Setup follows the floor or game picked.
import { expect, test } from './fixtures';

test('Dungeon Crawler Carl picks a floor', async ({ page }) => {
  await page.goto('/rules/dungeon-crawler-carl-unstoppable');
  await page.getByRole('button', { name: 'Rule Helper' }).click();
  await page.getByRole('button', { name: /^Floor 1 Campaign with/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Dungeon Crawler Carl' });
  // The floors are tapped on the picture; by keyboard they are buttons of their own.
  await sheet.getByRole('button', { name: 'Floor 2, later' }).press('Enter');
  await sheet.getByRole('button', { name: /^Close/ }).click();
  await expect(page.getByText('Looking ahead.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Floor 1' }).click();
  await expect(page.getByRole('button', { name: /^Floor 1 Campaign with/ })).toBeVisible();
});

test('Dungeon Crawler Carl asks who plays behind the capsule alone', async ({ page }) => {
  await page.goto('/rules/dungeon-crawler-carl-unstoppable');
  await page.getByRole('button', { name: 'Rule Helper' }).click();
  const crawlers = page.getByRole('group', { name: 'Who’s playing' });
  const both = page.getByRole('button', { name: 'Floor 1 Campaign with Carl and Donut' });
  await expect(both).toBeVisible();
  await expect(crawlers).toHaveCount(0);
  await expect(page.getByText('How many are playing?')).toHaveCount(0);
  await both.click();
  await crawlers.getByRole('button', { name: 'Carl' }).click();
  await page.getByRole('button', { name: /^Close Dungeon/ }).click();
  await expect(page.getByRole('button', { name: 'Floor 1 Campaign with Donut' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Rule Helper' }).click();
  await expect(page.getByRole('button', { name: 'Floor 1 Campaign with Donut' })).toBeVisible();
});

test('Hogwarts Battle picks a game', async ({ page }) => {
  await page.goto('/rules/hogwarts-battle');
  await page.getByRole('button', { name: 'Rule Helper' }).click();
  await page.getByRole('button', { name: /^Game 1 with/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Hogwarts Campaign' });
  // The windows are tapped on the picture; by keyboard they are buttons of their own.
  await sheet.getByRole('button', { name: 'Game 3' }).press('Enter');
  await expect(page).toHaveURL(/hogwarts-battle\/game-3/);
});
