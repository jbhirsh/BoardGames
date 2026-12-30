import { test, expect } from './fixtures';
import { covers, expectCover, settled, watchCovers } from './cover';
import type { Locator, Page } from '@playwright/test';

// A pop-up growing out of its cover and going back (#862), with motion on. Each check: a transition ran,
// and the page was left as it was found.

const more = (page: Page, name: string) => page.getByRole('button', { name: `More about ${name}`, exact: true });
const close = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Close' });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/** Puts a game's row in the middle of the screen. */
async function reach(row: Locator) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
}

for (const view of ['', '?v=grid']) {
  test(`a game grows out of its ${view ? 'card' : 'row'} and goes back, however it is closed`, async ({ page }) => {
    // Seven transitions, each slow where the machine draws in software.
    test.slow();
    await watchCovers(page);
    await page.goto(`/${view}`);
    const row = more(page, 'Catan');
    await reach(row);
    const at = await scrollY(page);
    // By keyboard, so the row's button has the focus to come back to.
    await row.focus();
    const open = () => expectCover(page, 'open', () => page.keyboard.press('Enter'));
    const dialog = page.getByRole('dialog');

    await open();
    await expect(dialog).toBeVisible();
    await expectCover(page, 'shut', () => close(page).click());
    await open();
    await expectCover(page, 'shut', () => page.keyboard.press('Escape'));
    await open();
    // Outside the dialog, above it.
    await expectCover(page, 'shut', () => page.mouse.click(5, 5));
    await expect(dialog).toHaveCount(0);
    expect(await scrollY(page)).toBe(at);
    await expect(row).toBeFocused();

    // Back closes it at once, with no transition, and stays on the list.
    await open();
    const before = (await covers(page)).length;
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await settled(page);
    expect(await covers(page)).toHaveLength(before);
    await expect(page).toHaveURL(new RegExp(`/${view.replace('?', '\\?')}$`));
    expect(await scrollY(page)).toBe(at);
  });
}

test('a second close never opens the game again', async ({ page }) => {
  await watchCovers(page);
  await page.goto('/');
  const row = more(page, 'Catan');
  await reach(row);
  const dialog = page.getByRole('dialog');
  const seconds = [
    () => page.evaluate(() => document.querySelector<HTMLElement>('[aria-label=Close]')?.click()),
    () => page.keyboard.press('Escape'),
    () => page.evaluate(() => history.back()),
  ];
  for (const second of seconds) {
    await row.dispatchEvent('click');
    await expect(dialog).toBeVisible();
    // Before the opening has ended.
    await close(page).dispatchEvent('click');
    await second();
    await expect(dialog).toHaveCount(0);
    await settled(page);
    await expect(dialog).toHaveCount(0);
  }
  await expect(page).toHaveURL(/\/$/);
});

test('another game tapped as one closes grows too', async ({ page }) => {
  await watchCovers(page);
  await page.goto('/');
  await expectCover(page, 'open', () => more(page, 'Catan').dispatchEvent('click'));
  // The close takes its history entry back. A tap before that lands opens with no motion.
  const popped = page.evaluate(
    () => new Promise<void>((done) => addEventListener('popstate', () => setTimeout(done), { once: true })),
  );
  await close(page).click();
  await popped;
  // Gone from the page, and still on its way back into its row.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await more(page, 'Azul').dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'About Azul' })).toBeVisible();
  await expect.poll(() => covers(page), { timeout: 20_000 }).toEqual(['open', 'shut', 'open']);
  await settled(page);
});

test('a row the pop-up can no longer reach fades instead, and is left clean', async ({ page }) => {
  await watchCovers(page);
  await page.goto('/');
  await expectCover(page, 'open', () => more(page, 'Catan').dispatchEvent('click'));
  await page.setViewportSize({ width: 1470, height: 120 });
  await expectCover(page, 'shut', () => page.keyboard.press('Escape'));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a wishlist entry, in rows and cards, and Coming Soon grow too', async ({ page }) => {
  test.slow();
  await watchCovers(page);
  for (const path of ['/?c=want', '/?c=want&v=grid']) {
    await page.goto(path);
    const row = page.getByRole('button', { name: /^More about / }).first();
    await expectCover(page, 'open', () => row.dispatchEvent('click'));
    await expectCover(page, 'shut', () => close(page).click());
  }
  await page.goto('/');
  const soon = page.getByRole('region', { name: 'Coming Soon' }).getByRole('button', { name: /^More about / });
  await expectCover(page, 'open', () => soon.first().dispatchEvent('click'));
  await expectCover(page, 'shut', () => close(page).click());
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('with reduced motion nothing grows', async ({ page }) => {
  await watchCovers(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await more(page, 'Catan').dispatchEvent('click');
  await expect(page.getByRole('dialog')).toBeVisible();
  await close(page).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await covers(page)).toEqual([]);
});
