import { test, expect } from './fixtures';

// Throwaway: logs every fit of the header's chips, and prints them for a load that ends with four.
test('chip fits', async ({ page }) => {
  const fits: string[] = [];
  page.on('console', (m) => {
    if (m.text().startsWith('FIT ')) fits.push(m.text());
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/rules/codenames');
  await page.getByRole('button', { name: /Rule Helper/ }).click();
  await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '2', exact: true }).click();
  await expect(page.getByRole('group', { name: /^Page 1 of \d+$/ })).toBeVisible();
  await page.screenshot();
  const shown = await page.locator('.card-kw [data-kw]').allTextContents();
  console.log(`SHOWN ${shown.join()}`);
  if (shown.length > 3) console.log(`FLIP\n${fits.join('\n')}`);
});
