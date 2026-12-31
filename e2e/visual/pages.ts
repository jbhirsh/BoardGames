// The core pages, the collection grid and the long pages’ feet.
import type { Page, Locator } from '@playwright/test';
import { stubOperation, openRuleHelper, expect, openSetup } from '../fixtures';
import { GAMES_ADJUSTED, GAMES_ACROSS, QUEST } from '../cards';
import { firstPageDrawn, settle, type Scenario, collectionIn, namesFitted } from './kit';
import { saveTable } from '../table';

/** Catan's list of what differs from our box, opened from the Rule Helper row. */
async function openAdjustedList(page: Page): Promise<void> {
  await stubOperation(page, 'Games', () => GAMES_ADJUSTED);
  await page.goto('/rules/catan?p=4');
  await openRuleHelper(page);
  await firstPageDrawn(page);
  await page.getByRole('button', { name: 'Adjusted for our box' }).click();
  await expect(page.getByRole('dialog', { name: 'Our older box' })).toBeVisible();
}

/** Fixture Quest's setup card, its one step's quote running from page 5 to page 6. */
async function openAcross(page: Page): Promise<void> {
  await stubOperation(page, 'Games', () => GAMES_ACROSS);
  await page.goto(`/rules/${QUEST}`);
  await openSetup(page);
  await firstPageDrawn(page);
}

/** The core pages. */
export const CORE: Scenario[] = [
  {
    name: 'rules',
    open: async (page) => {
      await page.goto('/rules/catan');
      await firstPageDrawn(page);
    },
  },
  {
    // A search with matches: the results bar, with its arrows, stuck to the foot of the screen, above the dock or beside Ask AI.
    name: 'rules-search',
    open: async (page) => {
      await page.goto('/rules/azul');
      await firstPageDrawn(page);
      const reader = page.getByRole('region', { name: 'Azul rules' });
      await reader.getByRole('button', { name: 'Search the rulebook' }).click();
      await reader.getByRole('searchbox').fill('factory');
      await reader.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(reader.getByRole('button', { name: 'Next match' })).toBeInViewport();
      await settle(page);
    },
  },
  {
    // Where the owner's box differs from the rulebook: the Rule Helper's row.
    name: 'rules-adjusted',
    open: async (page) => {
      await stubOperation(page, 'Games', () => GAMES_ADJUSTED);
      await page.goto('/rules/catan?p=4');
      await openRuleHelper(page);
      await firstPageDrawn(page);
    },
  },
  { name: 'rules-adjusted-list', open: (page) => openAdjustedList(page) },
  {
    // A quote that a page break cuts (#594), in the reader where its two pages meet. Its chip on a setup step is
    // in the generated shots (e2e/cards.ts's SETUP_CUT).
    name: 'rules-quote-pages-reader',
    open: async (page) => {
      await openAcross(page);
      await page.getByRole('link', { name: /pages 5 to 6/ }).click();
      const second = page
        .getByRole('group', { name: 'Page 6 of 6' })
        .getByText('and repels barbarian attackers without moving.', { exact: true });
      await expect(second).toBeInViewport();
      await settle(page);
    },
  },
  {
    // The table saved on a version: title, line and rulebook are its, the picker gone.
    name: 'rules-version-saved',
    open: async (page) => {
      await saveTable(page, 'catan', 4);
      await page.goto('/rules/catan/cities-and-knights');
      await expect(page.getByRole('heading', { level: 1, name: 'Cities & Knights' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
];

/** The collection's card grid and one award list, asked as a grid since phones open on lines. */
export const GRID: Scenario[] = [
  {
    name: 'home-grid',
    open: async (page) => {
      await page.goto('/?v=grid');
      await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
      await collectionIn(page);
    },
  },
  {
    // A card's award pill, on its art, open to its list (#324). Popover
    // closes on scroll, so the card is scrolled to before the pill is pressed.
    name: 'card-awards-open',
    open: async (page) => {
      await page.goto('/?v=grid');
      const pill = page.getByRole('button', { name: /^Ticket to Ride: \d+ awards?, show which$/ });
      await pill.scrollIntoViewIfNeeded();
      await pill.click();
      await expect(page.getByRole('group', { name: /^Ticket to Ride: \d+ awards?$/ })).toBeVisible();
    },
  },
  {
    // A tap on a card opens its pop-up, and the cards behind it don't move.
    name: 'card-more-open',
    open: async (page) => {
      await page.goto('/?v=grid');
      const soon = page.getByRole('region', { name: 'Coming Soon' });
      await scrollToStart(soon);
      await soon.getByRole('heading', { level: 3, name: /Arkham Horror: Remastered/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  {
    // The right half of the cover pages the card to the game inside it.
    name: 'card-pager-addon',
    open: async (page) => {
      await page.goto('/?v=grid');
      const soon = page.getByRole('region', { name: 'Coming Soon' });
      await scrollToStart(soon);
      await soon
        .getByRole('button', { name: /^Next: / })
        .first()
        .click();
      await expect(soon.getByRole('heading', { level: 3, name: /Dunwich Horror/ })).toBeVisible();
    },
  },
  {
    // Six keywords, the most a game has: equal tiles under the cover.
    name: 'card-six-keywords',
    open: async (page) => {
      await page.goto('/?v=grid');
      const card = page.getByRole('heading', { level: 3, name: /^One Night Werewolf/ });
      await card.scrollIntoViewIfNeeded();
      await card.click();
      await expect(page.getByRole('dialog').getByRole('list', { name: 'Keywords' })).toBeVisible();
    },
  },
  {
    // A wishlist expansion with no tag on its title: "Expansion" is its first tile.
    name: 'wish-expansion-open',
    open: async (page) => {
      await page.goto('/?c=want&v=grid');
      const card = page.getByRole('heading', { level: 3, name: /^Catan: Seafarers/ });
      await card.scrollIntoViewIfNeeded();
      await card.click();
      const keywords = page.getByRole('dialog').getByRole('list', { name: 'Keywords' });
      await expect(keywords.getByRole('listitem').first()).toHaveText('Expansion');
    },
  },
];

/** The foot of each long page, and Filters. Tops are in CORE and GRID; whole pages run 3800px (ci#247). */
export const PAGES: Scenario[] = [
  ...(
    [
      ['home-list-foot', '/'],
      ['home-grid-foot', '/?v=grid'],
      ['wishlist-foot', '/?c=want'],
    ] as const
  ).map(([name, url]): Scenario => ({
    name,
    open: async (page) => {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await collectionIn(page);
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForFunction(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1);
      await namesFitted(page);
    },
  })),
];

/** Scrolls `target` to the top instantly, without waiting for stability. */
const scrollToStart = (target: Locator) =>
  target.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
