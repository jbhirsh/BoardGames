import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// The scroll restore is checked against a page that would otherwise glide.
test.use({ reducedMotion: 'no-preference' });

/** Every game row in the visible list carries a "Show (or Hide) details for <name>" toggle. */
const rowToggles = /^More about /;

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/** Starts noting every offset the page scrolls through; read them with `scrolledThrough`. */
async function noteScrolling(page: Page) {
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { scrolledThrough: seen });
    window.addEventListener('scroll', () => seen.push(window.scrollY));
  });
}
const scrolledThrough = (page: Page) =>
  page.evaluate(() => (window as unknown as { scrolledThrough: number[] }).scrolledThrough);

test('Back from a rules page returns to the filtered list where it was left', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Number of players' }).fill('2');
  await expect(page).toHaveURL(/\/\?p=2$/);
  // The count changes at once, and the rows glide to match it a moment later.
  const rows = page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles });
  const label = page.getByText(/^\d+ games$/).filter({ visible: true });
  await expect.poll(async () => `${await rows.count()} games`).toBe(await label.textContent());
  const count = await rows.count();

  // Dominion sits well down the list, so coming back at the top would hide it.
  const dominion = page.getByRole('button', { name: /^More about Dominion$/ });
  await dominion.click();
  await page.getByRole('dialog').getByRole('link', { name: 'Play Dominion' }).click();
  await expect(page).toHaveURL(/\/rules\/dominion$/);

  // Saving a table on another version doesn't add a step between the page and the list.
  await page.getByRole('group', { name: 'Version' }).getByRole('button', { name: 'Intrigue' }).click();
  await expect(page).toHaveURL(/\/rules\/dominion\/intrigue$/);

  await noteScrolling(page);
  await page.getByRole('link', { name: /^← The Game Room$/ }).click();

  await expect(page).toHaveURL(/\/\?p=2$/);
  await expect(page.getByRole('button', { name: /^2 players/ })).toBeVisible();
  await expect(page.getByText(`${count} games`, { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(count);
  await expect(dominion).toBeInViewport();
  await expect(dominion).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Our Game Room' })).not.toBeInViewport();
  // Put back in one jump, not a glide down from the top past the rows above.
  const at = await scrollY(page);
  expect(at).toBeGreaterThan(0);
  expect(await scrolledThrough(page)).toEqual([at]);
});

test("Back from the picked game's rules returns to the list where it was", async ({ page }) => {
  // The first game: a random one could be a card game, whose Back goes to its deck.
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto('/?p=2');
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }).first(),
  ).toBeVisible();
  // Scrolled down the list, then back up just far enough to reach the button.
  await page.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' }));
  // Instant, not Playwright's own scrolling, which html{scroll-behavior:smooth}
  // turns into a glide still moving when the offset is read.
  const pick = page.getByRole('button', { name: 'Pick for us' });
  await pick.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const left = await scrollY(page);
  expect(left).toBeGreaterThan(0);

  await pick.click();
  await page.getByRole('button', { name: 'Fortune cards' }).click();
  // Math.random is 0: the last card dealt is the first game.
  await page.getByRole('dialog').getByRole('button', { name: 'Flip card 5 of 5' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'View rules' }).click();
  await expect(page).toHaveURL(/\/rules\//);

  await page.getByRole('link', { name: /^← The Game Room$/ }).click();

  await expect(page).toHaveURL(/\/\?p=2$/);
  // Not the top of the list, which is where the open draw's pinned page
  // used to say it was.
  await expect.poll(() => scrollY(page)).toBe(left);
});

// A rules page's code, held back so its grey header shows until let go.
const RULES_CODE = /\/assets\/RulesPage-[^/]+\.js$/;

test('a press on Back that the page arrives during still goes back', async ({ page }) => {
  let arrive!: () => void;
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(RULES_CODE, async (route) => {
    await arrived;
    return route.fallback();
  });
  // The first game: a random one could be a card game, whose Back goes to its deck.
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto('/?p=2');
  await page.getByRole('button', { name: 'Pick for us' }).click();
  await page.getByRole('button', { name: 'Fortune cards' }).click();
  // Math.random is 0: the last card dealt is the first game.
  await page.getByRole('dialog').getByRole('button', { name: 'Flip card 5 of 5' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'View rules' }).click();
  await expect(page.getByRole('status')).toHaveText('Loading…');

  // Pressed on the loading page's Back, released once the page is in: PageFrame keeps one link.
  const back = (await page.getByRole('link', { name: /^← The Game Room$/ }).boundingBox())!;
  await page.mouse.move(back.x + back.width / 2, back.y + back.height / 2);
  await page.mouse.down();
  arrive();
  // A slow runner can exceed 5 s; the wider limit only ends a hang.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await page.mouse.up();

  await expect(page).toHaveURL(/\/\?p=2$/);
});

test('a list row carries one small Play link, on a desktop and on the narrow list', async ({ page }) => {
  for (const [width, links] of [
    [1280, 1],
    [640, 1],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const row = page
      .getByRole(width >= 769 ? 'row' : 'listitem')
      .filter({ has: page.getByRole('button', { name: 'More about Pandemic' }) });
    await expect(row).toBeVisible();
    await expect(row.getByRole('link')).toHaveCount(links);
  }
});

test("the pop-up's Play opens the rules page, and Back returns to the list where it was left, the pop-up closed", async ({
  page,
}) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: /^More about Pandemic$/ });
  await toggle.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const left = await scrollY(page);
  expect(left).toBeGreaterThan(0);
  await toggle.click();
  const popup = page.getByRole('dialog', { name: 'About Pandemic' });
  await expect(popup).toBeVisible();
  await popup.getByRole('link', { name: 'Play Pandemic' }).click();
  await expect(page).toHaveURL(/\/rules\/pandemic$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pandemic' })).toBeVisible();

  await page.getByRole('link', { name: /^← The Game Room$/ }).click();

  await expect(page).toHaveURL(/\/$/);
  // Where the list was left, not its top.
  await expect.poll(() => scrollY(page)).toBe(left);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test("the list comes back where it was left by the browser's Back and the page's", async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: /^More about Catan$/ });
  await toggle.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const left = await scrollY(page);
  expect(left).toBeGreaterThan(0);
  await toggle.click();
  const popup = page.getByRole('dialog', { name: 'About Catan' });
  await expect(popup).toBeVisible();

  const goBacks: [string, () => Promise<unknown>][] = [
    ['browser', () => page.goBack()],
    ['page', () => page.getByRole('link', { name: /^← The Game Room$/ }).click()],
  ];
  for (const [by, goBack] of goBacks) {
    await test.step(`by the ${by}'s Back`, async () => {
      await popup.getByRole('link', { name: 'Play Catan' }).click();
      await expect(page).toHaveURL(/\/rules\/catan$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Catan' })).toBeVisible();

      await goBack();

      await expect(page).toHaveURL(/\/$/);
      await expect.poll(() => scrollY(page)).toBe(left);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await toggle.click();
      await expect(popup).toBeVisible();
    });
  }
});

test('a fresh visit to the list opens no pop-up, even after one was left open', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^More about Catan$/ }).click();
  await expect(page.getByRole('dialog', { name: 'About Catan' })).toBeVisible();

  // Away, then to the list by a new entry, as a link or the address bar would.
  await page.goto('/rules/catan');
  await expect(page.getByRole('heading', { level: 1, name: 'Catan' })).toBeVisible();
  await page.goto('/');

  await expect(page.getByRole('button', { name: /^More about Catan$/ })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Back from a rules page opened directly goes to the whole collection', async ({ page }) => {
  // A filtered list earlier in the tab's history isn't where a deep link came from.
  await page.goto('/?p=2');
  await page.goto('/rules/dominion');

  await page.getByRole('link', { name: /^← The Game Room$/ }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Our Game Room' })).toBeInViewport();
  await expect(page.getByRole('button', { name: /^2 players/ })).toHaveCount(0);
});
