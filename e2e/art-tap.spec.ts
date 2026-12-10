import { test, expect } from './fixtures';

test('tapping a card’s box art opens its pop-up', async ({ page }) => {
  await page.goto('/?v=grid');
  const art = page.getByRole('img', { name: 'Azul box art' });
  await art.scrollIntoViewIfNeeded();
  const box = (await art.boundingBox())!;
  // The card's one button reaches over the art, so a tap on it lands on that button.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('dialog', { name: 'About Azul' })).toBeVisible();
});
