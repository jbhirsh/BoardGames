import { test, expect } from './fixtures';
import {
  BOX_ART_PICKER_STATES,
  GAMES_STATES,
  GRID,
  LINKS,
  POLL,
  SETUP,
  SIGN_IN,
  TOOLS,
  collectionIn,
  prepare,
  shoot,
} from './visual';

// What only a phone shows, on the iPhone (see visual.ts).
test('the filter sheet', async ({ page }) => {
  await prepare(page, 'light');
  await page.goto('/');
  await collectionIn(page);
  await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
  await shoot(page, 'filter-sheet-light');
});

// The emailed links' pages, opened on a phone more often than not, the
// sign-in page, designed for one, the collection's cards, and the games
// query's states, which a phone's lines and cards show their own way.
for (const scenario of [
  ...LINKS,
  ...SIGN_IN,
  ...GRID,
  ...GAMES_STATES,
  ...BOX_ART_PICKER_STATES,
  ...POLL,
  ...SETUP,
  ...TOOLS,
]) {
  test(scenario.name, async ({ page }) => {
    await prepare(page, 'light');
    await scenario.open(page);
    await shoot(page, `${scenario.name}-light`);
  });
}

// The game night poll's states (#291), the setup card's (#424) and the table
// tools' (#422) on a phone in the dark theme too; the loop above has them light.
for (const scenario of [...POLL, ...SETUP, ...TOOLS]) {
  test(`${scenario.name} in the dark theme`, async ({ page }) => {
    await prepare(page, 'dark');
    await scenario.open(page);
    await shoot(page, `${scenario.name}-dark`);
  });
}
