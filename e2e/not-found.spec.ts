import type { Page } from '@playwright/test';
import { test, expect, holdGames, openGameEnd } from './fixtures';

test('an unknown address shows the not-found page with a way home', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { level: 1, name: 'This box is empty' })).toBeVisible();
  await expect(page.getByText('Unexpected Application Error')).toHaveCount(0);

  await page.getByRole('link', { name: 'Browse the collection' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
});

test('rules for an unknown game say so and link home', async ({ page }) => {
  await page.goto('/rules/not-a-game');
  await expect(page.getByRole('heading', { level: 1, name: 'Game not found' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Browse the collection' })).toBeVisible();
});

test("rules for an unknown game wait for the games query's answer before saying so", async ({ page }) => {
  const release = await holdGames(page);
  await page.goto('/rules/nope');
  // Any slug may be a game until the collection is in: the page waits, in its frame.
  await expect(page.getByText('Loading…')).toBeAttached();
  await expect(page.getByRole('link', { name: /^← The Game Room$/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Game not found' })).toHaveCount(0);
  release();
  await expect(page.getByRole('heading', { level: 1, name: 'Game not found' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^← The Game Room$/ })).toHaveCount(0);
});

// After a deploy, the old entry's score chunk 404s and a reload gets the new one. Count loads
// by navigations, not entry fetches. WebKit never retries a failed module, so the first
// entry names a missing chunk.
const ENTRY = /\/assets\/index-[^/]+\.js$/;
const SCORE_CODE = /\/assets\/ScoreCalculatorPage-[^/]+\.js$/;
const GONE = 'ScoreCalculatorPage-gone-';

/** Counts the page's loads: each navigation of its main frame, a reload included. */
function countLoads(page: Page) {
  const count = { loads: 0 };
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) count.loads++;
  });
  return count;
}

test('a page whose code is gone since the tab loaded reloads once and opens', async ({ page }) => {
  const count = countLoads(page);
  // Only the first entry fetch names the gone chunk.
  let rewritten = false;
  await page.route(ENTRY, async (route) => {
    if (rewritten) return route.fallback();
    rewritten = true;
    const response = await route.fetch();
    const body = (await response.text()).replaceAll('ScoreCalculatorPage-', GONE);
    return route.fulfill({ response, body });
  });
  await page.route(SCORE_CODE, (route) =>
    route.request().url().includes(GONE) ? route.fulfill({ status: 404, body: 'Not found' }) : route.fallback(),
  );
  await page.goto('/rules/7-wonders');
  await openGameEnd(page);
  await page.getByRole('link', { name: 'Open the full score page' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/score\/7-wonders$/);
  expect(count.loads).toBe(2);
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toHaveCount(0);
});

test('a page whose code never loads says so after one reload, not a loop', async ({ page }) => {
  const count = countLoads(page);
  await page.route(SCORE_CODE, (route) => route.fulfill({ status: 404, body: 'Not found' }));
  await page.goto('/rules/7-wonders');
  await openGameEnd(page);
  await page.getByRole('link', { name: 'Open the full score page' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeVisible();
  expect(count.loads).toBe(2);
});
