// The Rule Helper's campaign pickers: Setup follows the floor or game picked.
import { expect, test } from './fixtures';

test('Dungeon Crawler Carl picks a floor', async ({ page }) => {
  await page.goto('/rules/dungeon-crawler-carl-unstoppable');
  await page.getByRole('button', { name: 'Rule Helper' }).click();
  await page.getByRole('button', { name: /Floor 1 Next/ }).click();
  const sheet = page.getByRole('dialog', { name: 'What you’re playing' });
  await sheet.getByRole('button', { name: 'Floor 2', exact: true }).click();
  await sheet.getByRole('button', { name: /^Close/ }).click();
  await expect(page.getByText('Looking ahead.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Floor 1' }).click();
  await expect(page.getByRole('button', { name: /Floor 1 Next/ })).toBeVisible();
});

test('Hogwarts Battle picks a game', async ({ page }) => {
  await page.goto('/rules/hogwarts-battle');
  await page.getByRole('button', { name: 'Rule Helper' }).click();
  await page.getByRole('button', { name: 'Game 1 Campaign' }).click();
  const sheet = page.getByRole('dialog', { name: 'What you’re playing' });
  await sheet.getByRole('button', { name: 'Game 3' }).click();
  await expect(page).toHaveURL(/hogwarts-battle\/game-3/);
});
