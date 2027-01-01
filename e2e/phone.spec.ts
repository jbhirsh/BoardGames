import axe from 'axe-core';
import {
  GAMES,
  GAMES_ANSWER,
  LOST_CITIES_DRAFT,
  LOST_CITIES_IDEAS,
  LOST_CITIES_REVIEW,
  WISHLIST,
  movedAnswer,
  withWriteUp,
} from './games';
import type { Locator, Page } from '@playwright/test';
import {
  test,
  expect,
  authRefusal,
  openRuleHelper,
  openSetup,
  refusal,
  stubAuth,
  stubOperation,
  type AuthRequest,
  openGameEnd,
} from './fixtures';
import { square } from './scoreSheet';
import { covers, expectCover, settled, watchCovers } from './cover';
import { expectGlide, names, watchGlides, underWay } from './glide';
import { REGISTER_OPTIONS } from './visual';
import { saveTable } from './table';
import { atRest, takesTaps44 } from './taps';
import { HOWTO, QUEST, SETUP, withCards } from './cards';

// The home page on a phone: this file runs on the "phone" project, the
// newest iPhone Pro's window (playwright.config.ts).

/** axe-core's API, as its script, added to the page, defines `window.axe`. */
type Axe = typeof axe;

/** The bar along the bottom of the screen. */
const bar = (page: Page) => page.getByRole('navigation', { name: 'Which games to show' });

test('the list is a line a game, which opens in a pop-up; Play inside opens the rules page and Back finds the list as it was', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: /^More about / }),
  ).toHaveCount(GAMES.length);
  // Ten lines where three cards fitted: the first few are on screen together.
  for (const name of ['7 Wonders', 'Analyze Me', 'Azul', 'Bananagrams']) {
    await expect(page.getByRole('heading', { level: 3, name })).toBeInViewport();
  }

  // Each line has the small Play arrow at its right, to the rulebook page, with no pop-up on the way.
  await expect(page.getByRole('link', { name: 'Play Azul' })).toBeInViewport();
  await page.getByRole('link', { name: 'Play Azul' }).click();
  await expect(page).toHaveURL(/\/rules\/azul$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goBack();

  await page.getByRole('button', { name: 'More about Azul' }).click();
  const popup = page.getByRole('dialog', { name: 'About Azul' });
  await expect(popup.getByRole('heading', { name: 'Awards' })).toBeVisible();

  await popup.getByRole('link', { name: 'Play Azul' }).click();
  await expect(page).toHaveURL(/\/rules\/azul$/);
  await page.getByRole('link', { name: /^← The Game Room$/ }).click();
  await expect(page.getByRole('button', { name: 'More about Azul' })).toBeInViewport();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Back closes a pop-up and stays on the list, and after its Play goes back to the list', async ({ page }) => {
  await page.goto('/?p=4');
  const line = page.getByRole('button', { name: 'More about Azul' });
  const popup = page.getByRole('dialog', { name: 'About Azul' });
  await line.scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => window.scrollY);
  await line.click();
  await expect(popup).toBeVisible();
  await page.goBack();
  await expect(popup).toHaveCount(0);
  await expect(page).toHaveURL(/\?p=4$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled);

  await line.click();
  await popup.getByRole('link', { name: 'Play Azul' }).click();
  await expect(page).toHaveURL(/\/rules\/azul$/);
  await expect(page.getByRole('link', { name: /^← The Game Room$/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\?p=4$/);
  await expect(line).toBeInViewport();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('cards are still a choice, and the choice is kept in the link', async ({ page }) => {
  // The pop-up slides away when closed.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Show as cards' }).click();
  await expect(page).toHaveURL(/\?v=grid$/);
  // The covers glide into cards. Wait for them, or the tap lands on the old row.
  await page.waitForFunction(() => document.querySelector('#collection .game-card'));
  await page.getByRole('button', { name: 'More about Azul' }).dispatchEvent('click');
  await expect(page.getByRole('dialog', { name: 'About Azul' }).getByRole('heading', { name: 'Awards' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'More about Azul' })).toBeAttached();
});

test("a card's trophy sits on its art's top left corner, and the cover pages to its add-ons", async ({ page }) => {
  /** The vertical centre of what `locator` finds. */
  const middle = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return box.y + box.height / 2;
  };

  await page.goto('/?v=grid');
  const pill = page.getByRole('button', { name: /^Ticket to Ride: \d+ awards?, show which$/ });
  await pill.scrollIntoViewIfNeeded();
  const art = (await page.getByRole('img', { name: 'Ticket to Ride box art' }).boundingBox())!;
  const sticker = (await pill.boundingBox())!;
  // On the art's top edge, at its left corner.
  expect(sticker.y + sticker.height / 2).toBeLessThan(art.y + art.height / 2);
  expect(sticker.x + sticker.width / 2).toBeLessThan(art.x + art.width / 2);
  // The cover pages to add-ons; Play follows the description, the video is on the game's page.
  await expect(page.getByRole('button', { name: /^Next: / }).first()).toBeAttached();
  await expect(page.getByRole('link', { name: 'Play Ticket to Ride' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Watch Ticket to Ride tutorial on YouTube' })).toHaveCount(0);

  // The owner's pencil sits on the art's top-right corner.
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await page.goto('/?c=want&v=grid');
  const edit = page.getByRole('button', { name: 'Edit Blood on the Clocktower' });
  await edit.scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: /^Blood on the Clocktower: \d+ honors \(/ })).toBeVisible();
  const entryArt = (await page.getByRole('img', { name: 'Blood on the Clocktower box art' }).boundingBox())!;
  await expect.poll(() => middle(edit)).toBeLessThan(entryArt.y + entryArt.height / 2);
  const pencil = (await edit.boundingBox())!;
  expect(pencil.x + pencil.width / 2).toBeGreaterThan(entryArt.x + entryArt.width / 2);
});

test('the bar along the bottom stays on screen, its buttons centred in it, and switches the lists', async ({
  page,
}) => {
  await page.goto('/');
  const nav = bar(page);
  const viewport = page.viewportSize()!;
  const centredInBar = async () => {
    const box = (await nav.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(viewport.height);
    for (const button of await nav.getByRole('button').filter({ visible: true }).all()) {
      const b = (await button.boundingBox())!;
      expect(Math.abs(b.y + b.height / 2 - (box.y + box.height / 2)), await button.innerText()).toBeLessThanOrEqual(1);
    }
  };
  await centredInBar();
  await page.getByRole('heading', { level: 3, name: 'Pandemic' }).scrollIntoViewIfNeeded();
  await expect(nav).toBeInViewport();
  await centredInBar();

  // Pick for us picks from where a thumb is.
  await nav.getByRole('button', { name: 'Pick for us' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Fortune cards' }).click();
  // Its five cards and Deal again all fit the screen.
  await expect(dialog.getByRole('button', { name: /^Flip card/ })).toHaveCount(5);
  await expect(dialog.getByRole('button', { name: 'Deal again' })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: 'Flip card 2 of 5' }).click();
  await expect(dialog).toHaveAccessibleName(/^Tonight, play — /);
  await expect(dialog.getByRole('button', { name: 'Deal again' })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(nav.getByRole('button', { name: 'Pick for us' })).toBeFocused();

  await nav.getByRole('button', { name: 'Wishlist' }).click();
  await expect(nav.getByRole('button', { name: 'Wishlist' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeInViewport();
  await expect(page.getByRole('heading', { name: WISHLIST[0].name })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Pick for us' })).toHaveCount(0);

  // Suggest a game goes to the form, which the page's end scrolls clear of the bar.
  await nav.getByRole('button', { name: 'Suggest a game' }).click();
  const field = page.getByLabel('Game', { exact: true });
  await expect(field).toBeFocused();
  // Ready to type, the keyboard up, so the bar has stepped aside.
  await expect(nav).toBeHidden();
  await field.blur();
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  const send = (await page.getByRole('button', { name: 'Send suggestion' }).boundingBox())!;
  expect(send.y + send.height).toBeLessThanOrEqual((await nav.boundingBox())!.y);

  await nav.getByRole('button', { name: 'Collection' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeInViewport();
});

test('what takes focus scrolls clear of the bar', async ({ page }) => {
  await page.goto('/');
  // Pandemic's line at the bottom edge, under the bar, focus on the line before: Tab moves to it.
  const next = page.getByRole('button', { name: 'More about Pandemic' });
  await next.evaluate((el) => {
    window.scrollBy({ top: el.getBoundingClientRect().bottom - window.innerHeight + 20, behavior: 'instant' });
  });
  await page
    .getByRole('link', { name: 'Play One Night Werewolf' })
    .evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await expect
    .poll(async () => {
      const box = (await next.boundingBox())!;
      return box.y + box.height <= (await bar(page).boundingBox())!.y;
    })
    .toBe(true);
});

test('the heading keeps one line from 360px, and the bar its one-line labels at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  // Wait for the count and display font: a slow load wrapped the switch and failed main,
  // losing the README pictures.
  await expect(page.getByText(/^\d+ games?$/).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const title = (await page.getByRole('heading', { level: 2, name: 'Our Collection' }).boundingBox())!;
  const toggle = (await page.getByRole('button', { name: 'Show as cards' }).boundingBox())!;
  expect(toggle.y).toBeLessThan(title.y + title.height);

  await page.setViewportSize({ width: 320, height: 640 });
  for (const mode of ['own', 'want'] as const) {
    await page.goto(mode === 'want' ? '/?c=want' : '/');
    for (const name of ['Collection', 'Wishlist']) {
      const tab = bar(page).getByRole('button', { name });
      // Icon over a one-line label, inside the tab.
      await expect
        .poll(() => tab.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth), {
          message: `${name} on ${mode}`,
        })
        .toBe(true);
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});

test('a game’s keywords all show in equal tiles, on two even lines where a word would not fit', async ({ page }) => {
  const tiles = page.getByRole('list', { name: 'Keywords' }).getByRole('listitem');
  // Each tile's box, and whether any of its words is wider than it.
  const boxes = () =>
    tiles.evaluateAll((all) =>
      all.map((li) => {
        const box = li.getBoundingClientRect();
        return { y: Math.round(box.y), width: Math.round(box.width), spills: li.scrollWidth > li.clientWidth };
      }),
    );
  const lines = async () => new Set((await boxes()).map((b) => b.y)).size;
  await page.goto('/rules/codenames');
  await expect(tiles.filter({ hasText: 'Deduction' })).toBeInViewport();
  await expect.poll(lines).toBe(1);
  await page.goto('/rules/one-night-werewolf');
  await expect(tiles).toHaveCount(6);
  await expect.poll(lines).toBeLessThanOrEqual(2);
  await page.setViewportSize({ width: 360, height: 780 });
  await expect.poll(lines).toBe(2);
  const all = await boxes();
  expect(new Set(all.map((b) => b.width)).size).toBe(1);
  expect(all.filter((b) => b.spills)).toEqual([]);
});

test('the bar steps aside while the keyboard is up for the search', async ({ page }) => {
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await page.getByPlaceholder('Search games...').fill('Azul');
  await expect(bar(page)).toBeHidden();
  await page.getByPlaceholder('Search games...').blur();
  await expect(bar(page)).toBeVisible();
});

test('the top of the page leaves room for four games: the title, small covers under it', async ({ page }) => {
  // The row's pause button shows only while it moves.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.getByRole('radiogroup', { name: 'Colour theme' })).toHaveCount(0);
  // The reel's pause button sits over the covers' row, keeps its small
  // circle, and takes a tap beside it.
  const pause = page.getByRole('button', { name: /^(Pause|Play)/ });
  const box = (await pause.boundingBox())!;
  const row = (await page.getByRole('list', { name: 'Collection covers' }).boundingBox())!;
  expect(box.y).toBeGreaterThan(row.y);
  expect(box.y + box.height).toBeLessThan(row.y + row.height);
  await page.mouse.click(box.x - 5, box.y + box.height / 2);
  await expect(page.getByRole('button', { name: /^Play/ })).toBeVisible();
  // Under Safari's bars (681px window), the fourth line's name shows above the bottom bar.
  const fourth = (await page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { level: 3, name: 'Bananagrams' }) })
    .boundingBox())!;
  expect(fourth.y + 40).toBeLessThanOrEqual((await bar(page).boundingBox())!.y);
});

test('the controls on the page take taps 44px each way, a small one beyond its look', async ({ page }) => {
  await page.goto('/');
  // The search keeps iOS's own search field's 36px: a text field can't
  // carry a tap area beyond its box.
  expect((await page.getByPlaceholder('Search games...').boundingBox())!.height).toBeGreaterThanOrEqual(36);
  const filters = page.getByRole('button', { name: /^Filters/ });
  expect((await filters.boundingBox())!.height).toBeLessThan(44);
  await takesTaps44([
    filters,
    page.getByRole('button', { name: 'Show as cards' }),
    page.getByRole('button', { name: 'More about Azul' }),
    ...(await bar(page).getByRole('button').filter({ visible: true }).all()),
  ]);
});

test("a score pad's and the rules page's small controls take taps 44px each way", async ({ page }) => {
  // Each page's controls are measured once its code is in, past its grey header.
  await page.goto('/score/7-wonders');
  await takesTaps44([
    page.getByRole('link', { name: /^← 7 Wonders$/ }),
    page.getByRole('button', { name: 'Add player' }),
    page.getByRole('button', { name: 'Start' }),
  ]);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(square(page, 'Military')).toBeVisible();
  await takesTaps44([
    square(page, 'Military'),
    page.getByRole('button', { name: 'New game' }),
    page.getByRole('button', { name: 'Delete', exact: true }),
    page.getByRole('button', { name: 'Below zero' }),
    page.getByRole('button', { name: 'Next', exact: true }),
  ]);
  await page.goto('/score/love-letter');
  await takesTaps44([
    page.getByRole('button', { name: 'Add player' }),
    page.getByRole('button', { name: 'Start' }),
    page.getByRole('button', { name: 'Scoring Rules' }),
  ]);
  await page.getByRole('button', { name: 'Start' }).click();
  await takesTaps44([page.getByRole('button', { name: 'New game' })]);
  await takesTaps44([page.getByRole('button', { name: 'Set Player 1 to 1 token' })]);
  await page.goto('/score/taboo');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reset the timer' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Start the timer/ }).click();
  await takesTaps44([
    page.getByRole('button', { name: /^Pause/ }),
    page.getByRole('button', { name: 'Reset the timer' }),
    page.getByRole('button', { name: 'More Guessed' }),
    page.getByRole('button', { name: 'Fewer Guessed' }),
    page.getByRole('button', { name: /^End turn/ }),
  ]);
  await page.goto('/rules/azul');
  await expect(page.getByRole('button', { name: 'Search the rulebook' })).toBeVisible();
  await takesTaps44([
    page.getByRole('link', { name: /^← The Game Room$/ }),
    page.getByRole('button', { name: /Rule Helper/ }),
    page.getByRole('link', { name: /Download PDF/ }),
    page.getByRole('link', { name: 'Open PDF' }),
  ]);
});

test("a name too long for Love Letter's hearts row breaks inside its card", async ({ page }) => {
  await page.goto('/score/love-letter');
  await page.getByRole('textbox').first().fill('W'.repeat(24));
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('W'.repeat(24))).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);
  const name = (await page.getByText('W'.repeat(24)).boundingBox())!;
  const hearts = (await page.getByRole('group', { name: /^W+ has/ }).boundingBox())!;
  expect(name.x + name.width).toBeLessThanOrEqual(hearts.x + hearts.width);
  // The hearts move to their own line rather than squeeze the name beside them.
  expect(hearts.y).toBeGreaterThanOrEqual(name.y + name.height);
});

test("the rules page's setup card takes taps 44px each way", async ({ page }) => {
  await saveTable(page, 'catan', 5);
  await page.goto('/rules/catan?p=5');
  await expect(page.getByRole('button', { name: 'Search the rulebook' })).toBeVisible();
  await takesTaps44([page.getByRole('button', { name: 'Open the Rule Helper', exact: true })]);
  await openSetup(page);
  await takesTaps44([page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup' })]);
  const card = page.getByRole('region', { name: 'Setup for Catan' });
  await takesTaps44([card.getByRole('checkbox').first(), card.getByRole('link').first()]);
});

test('Game end asks how many are playing and shows that count’s rule', async ({ page }) => {
  const rule = (id: string, text: string, counts: number[]) => ({
    id,
    text,
    counts,
    outcome: null,
    sources: [{ book: 1, page: 2, quote: 'Count your points.' }],
  });
  await stubOperation(page, 'Games', () =>
    withCards(['scoring', { rules: [rule('a', 'Two score.', [2]), rule('b', 'Three score.', [3])] }]),
  );
  await page.goto(`/rules/${QUEST}`);
  await openGameEnd(page);
  await expect(page.getByText('How many are playing?')).toBeVisible();
  await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '3' }).click();
  await expect(page.getByText('Three score.', { exact: true })).toBeVisible();
  await expect(page.getByText('Two score.')).toBeHidden();
});

test("the rules page's How to play card takes taps 44px each way", async ({ page }) => {
  await stubOperation(page, 'Games', () => withCards(['setup', SETUP], ['howto', HOWTO]));
  await page.goto(`/rules/${QUEST}`);
  await openRuleHelper(page);
  const helper = page.getByRole('group', { name: 'Rule Helper' });
  await helper.getByRole('button', { name: 'How to play' }).tap();
  const card = page.getByLabel('How to play', { exact: true });
  await takesTaps44([
    helper.getByRole('button', { name: 'How to play' }),
    page.getByRole('button', { name: 'Ask AI', exact: true }),
    card.getByRole('group', { name: 'Players' }).getByRole('button').first(),
    card.getByRole('link').first(),
  ]);
});

test("a pad's players are offered under a box at the next pad, and never sent anywhere (#626)", async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) sent.push(`${request.url()} ${request.postData() ?? ''}`);
  });
  await page.goto('/score/7-wonders');
  await page.getByRole('textbox', { name: 'Player 1 name' }).fill('Sam');
  await page.getByRole('textbox', { name: 'Player 2 name' }).fill('Priya');
  await page.getByRole('button', { name: 'Start' }).tap();

  await page.goto('/score/uno');
  // With names to offer, a box is a combobox.
  const second = page.getByRole('combobox', { name: 'Player 2 name' });
  await second.tap();
  const list = page.getByRole('group', { name: 'Recent players' });
  // Newest first: the names as they were typed, in their seats' order.
  await expect(list.getByRole('button')).toHaveText(['Sam', '', 'Priya', '', 'Clear all']);
  await list.getByRole('button', { name: 'Priya', exact: true }).tap();
  await expect(second).toHaveValue('Priya');
  await expect(list).toBeHidden();
  await expect(second).toBeFocused();
  expect(sent.filter((line) => /Sam|Priya/.test(line))).toEqual([]);
});

test('a wishlist line votes from where it sits, without opening', async ({ page }) => {
  await page.goto('/?c=want');
  const name = WISHLIST[0].name;
  const vote = page.getByRole('button', { name: new RegExp(`^Vote for ${name} `) });
  await vote.click();
  await expect(page.getByRole('button', { name: new RegExp(`^Voted for ${name} `) })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: `More about ${name}` })).toHaveAttribute('aria-expanded', 'false');
});

test('a wishlist family is one line to turn through, and its page chooses between the games', async ({ page }) => {
  await page.goto('/?c=want');
  // Wyrmspan and Dragon Academy are pages of Wingspan's line, not lines of their own.
  await expect(page.getByRole('button', { name: 'More about Wyrmspan' })).toHaveCount(0);
  const line = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Wyrmspan: Dragon Academy', exact: true }) });
  await line.getByRole('button', { name: 'Wyrmspan: Dragon Academy', exact: true }).click();
  await expect(line.getByRole('button', { name: 'More about Wyrmspan: Dragon Academy' })).toBeVisible();

  await line.getByRole('link', { name: 'Open page for Wyrmspan: Dragon Academy' }).click();
  // The page's art carries the same dots: one for each game of the family, the open one marked.
  await expect(page.getByRole('button', { name: 'Wyrmspan: Dragon Academy', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await page.getByRole('button', { name: 'Wingspan', exact: true }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Wingspan' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Wingspan', exact: true })).toHaveAttribute('aria-current', 'true');
});

// The phone's wishlist with a line open (ci#317): the only state generated shots miss (ci#400).
for (const scheme of ['light', 'dark'] as const) {
  test(`the wishlist's bar and open line keep a readable contrast in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [url, open] of [['/?c=want', WISHLIST[0].name]] as const) {
      await page.goto(url);
      await page.getByRole('button', { name: `More about ${open}` }).click();
      await expect(page.getByRole('button', { name: `More about ${open}` })).toBeVisible();
      // Measured at rest: the row's expand shifts what sits under each line while it runs.
      await atRest(page);
      // Jump instead of smooth scroll: axe measured a line mid-glide over a hero cover (flaky).
      await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
      await page.evaluate(axe.source);
      const failures = await page.evaluate(async () => {
        const { axe: injected } = window as unknown as { axe: Axe };
        const result = await injected.run(document, { runOnly: ['color-contrast'] });
        // Include the measured colors, so unrepeatable failures can be read.
        return result.violations.flatMap((v) =>
          v.nodes.map((n) => {
            const data = (
              n.any[0] as
                | { data?: { fgColor?: string; bgColor?: string; contrastRatio?: number; messageKey?: string } }
                | undefined
            )?.data;
            return `${n.target.join(' ')} fg ${data?.fgColor} on bg ${data?.bgColor} = ${data?.contrastRatio} (${data?.messageKey ?? 'low contrast'})`;
          }),
        );
      });
      expect(failures, url).toEqual([]);
    }
  });
}

test('filters live in a sheet behind one button and survive a reload', async ({ page }) => {
  await page.goto('/');
  const filters = page.getByRole('button', { name: /^Filters/ });
  await expect(filters).toHaveText('Filters');
  await expect(page.getByRole('button', { name: /^Time/ })).toHaveCount(0);

  await filters.click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await expect(sheet).toBeFocused();
  await sheet.getByRole('button', { name: /^Time/ }).click();
  await sheet.getByRole('radio', { name: 'Up to 15 min' }).click();
  await sheet.getByRole('textbox', { name: 'Number of players' }).fill('2');
  // Picks apply as they are made; the sheet stays open and says how many fit.
  await expect(page).toHaveURL(/\/\?d=15&p=2$/);
  await expect(sheet.getByRole('button', { name: /^Show \d+ games?$/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(filters).toBeFocused();
  await expect(filters).toHaveText('Filters · 2');
  // Bananagrams is 2–8 players in 15 minutes; Cranium needs four and an hour.
  await expect(page.getByRole('heading', { level: 3, name: 'Bananagrams' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Cranium' })).toHaveCount(0);

  // The bar stays on screen down the list; the tags that repeat it scroll
  // with the page. (Six lines are too short a page to scroll them off it.)
  const tag = page.getByRole('button', { name: '2 players ✕' });
  const tagTop = (await tag.boundingBox())!.y;
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);
  await expect(filters).toBeInViewport();
  await expect.poll(async () => Math.round((await tag.boundingBox())!.y)).toBe(Math.round(tagTop - scrolled));

  // Narrowing from down the list brings the shorter list's top back up.
  await filters.click();
  await page
    .getByRole('dialog', { name: 'Filters' })
    .getByRole('button', { name: /^Party/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Filters' })
    .getByRole('button', { name: /^Show / })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeInViewport();
  await page.getByRole('button', { name: 'Party ✕' }).click();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Filters 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Filters 2' }).click();
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('button', { name: 'Clear all' }).click();
  await page
    .getByRole('dialog', { name: 'Filters' })
    .getByRole('button', { name: `Show ${GAMES.length} games` })
    .click();
  await expect(page).toHaveURL(/\/$/);
});

test('a tap on blank space in the filter sheet closes an open menu, without the mouse events iOS leaves out', async ({
  page,
}) => {
  // iOS Safari sends none for a tap on blank space in a sheet, and never focuses a tapped button. This WebKit does
  // both, so the events are stopped and the focus is dropped here.
  await page.addInitScript(() =>
    window.addEventListener('mousedown', (e) => e.stopImmediatePropagation(), { capture: true }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /^Filters/ }).tap();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  for (const menu of ['Sort', 'Time']) {
    const pill = sheet.getByRole('button', { name: new RegExp(`^${menu}`) });
    await pill.tap();
    await expect(pill).toHaveAttribute('aria-expanded', 'true');
    await pill.evaluate((el: HTMLElement) => el.blur());
    await sheet.getByRole('heading', { name: 'Filters' }).tap();
    await expect(pill).toHaveAttribute('aria-expanded', 'false');
  }
});

// The sorting glide (#859), with motion on. It waits for the sheet to close, and nothing slides in as on a computer.
test('a sort and a filter from the sheet glide once it closes, from down the list', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/');
  const az = await names(page);
  await page.evaluate(() => {
    const animate = Reflect.get(Element.prototype, 'animate');
    Element.prototype.animate = function (...args) {
      if (this.id.startsWith('game-')) Object.assign(window, { slid: true });
      return animate.apply(this, args);
    };
    window.scrollTo({ top: document.documentElement.scrollHeight / 2, behavior: 'instant' });
  });

  await page.getByRole('button', { name: /^Filters/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await sheet.getByRole('button', { name: /^Sort/ }).click();
  await sheet.getByRole('radio', { name: /Quickest/ }).click();
  // Behind the open sheet the list waits.
  expect(await names(page)).toEqual(az);
  await expectGlide(page, 'glide', () => sheet.getByRole('button', { name: /^Show / }).click());
  expect(await names(page)).not.toEqual(az);
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeInViewport();
  expect(await page.evaluate(() => (window as unknown as { slid?: boolean }).slid)).toBeUndefined();

  await page.getByRole('button', { name: /^Filters/ }).click();
  await sheet.getByRole('button', { name: /^Party/ }).click();
  await expectGlide(page, 'glide', () => sheet.getByRole('button', { name: /^Show / }).click());
  await expectGlide(page, 'glide', () => page.getByRole('button', { name: 'Party ✕' }).click());
  expect((await names(page)).sort()).toEqual([...az].sort());
});

test('typing a search and switching to cards and back glide on a phone', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/');
  const all = await names(page);
  const search = page.getByPlaceholder('Search games...');
  await search.click();
  // The last letters are typed as the glide for the first ones starts.
  await expectGlide(page, 'glide', async () => {
    await search.pressSequentially('cat');
    await underWay(page);
    await search.pressSequentially('an');
  });
  await expect(search).toHaveValue('catan');
  await expectGlide(page, 'glide', () => search.fill(''));
  await expectGlide(page, 'flip', () => page.getByRole('button', { name: 'Show as cards' }).click());
  expect(await names(page)).toEqual(all);
  await expectGlide(page, 'flip', () => page.getByRole('button', { name: 'Show as rows' }).click());
  expect(await names(page)).toEqual(all);
});

// /sign-in (components/SignInPage.tsx), designed for a phone, with
// Better Auth's routes stubbed (e2e/fixtures.ts).

test('sign-in starts with Google and comes back to the page, which says what went wrong in its own words', async ({
  page,
}) => {
  const asked: AuthRequest[] = [];
  // Google, as the page sees it: back to this page, as after cancelling.
  await stubAuth(page, '/sign-in/social', (request) => {
    asked.push(request);
    return { url: '/sign-in?error=access_denied&error_description=Something%20from%20Google', redirect: true };
  });
  await page.goto('/sign-in');
  const google = page.getByRole('button', { name: 'Sign in with Google' });
  const passkey = page.getByRole('button', { name: 'Sign in with a passkey' });
  await expect(
    page.getByText("These controls are the owner's: any other account signs in to nothing extra."),
  ).toBeVisible();
  await takesTaps44([google, passkey, page.getByRole('link', { name: /^← The Game Room$/ })]);
  // The two buttons fill the panel's width, a thumb's height each.
  expect((await google.boundingBox())!.height).toBe(44);

  await google.click();
  await expect(page.getByRole('alert')).toHaveText('Signing in with Google was cancelled.');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByText(/Something from Google/)).toHaveCount(0);
  const back = new URL('/sign-in', page.url()).href;
  expect(asked).toEqual([{ method: 'POST', body: { provider: 'google', callbackURL: back, errorCallbackURL: back } }]);
});

test('another Google account signs in to nothing extra, and the page says whose it is', async ({ page }) => {
  let signedIn = true;
  await stubAuth(page, '/get-session', () =>
    signedIn ? { user: { email: 'sam.rivera@gmail.com' }, session: {} } : null,
  );
  await stubAuth(page, '/sign-out', () => {
    signedIn = false;
    return { success: true };
  });
  await page.goto('/sign-in');
  await expect(page.getByRole('status')).toHaveText(
    "You're signed in as sam.rivera@gmail.com, which isn't the owner's account, so the site works as it does for everyone. To sign in as the owner, sign out and choose the owner's Google account.",
  );
  await expect(page.getByRole('link', { name: 'Go to the wishlist' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('a session over a day old is asked for Google again before it adds a passkey', async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubAuth(page, '/passkey/generate-register-options', () => authRefusal(403, 'SESSION_NOT_FRESH'));
  const asked: AuthRequest[] = [];
  await stubAuth(page, '/sign-in/social', (request) => {
    asked.push(request);
    return { url: '/sign-in', redirect: true };
  });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
  await expect(
    page.getByText('Adding a passkey needs a sign-in from today: sign in with Google again first.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect.poll(() => asked.length).toBe(1);
});

// Passkeys need a domain, so load as localhost, with Playwright's virtual authenticator for Face ID.
test.describe('with a passkey', () => {
  test.use({ baseURL: 'http://localhost:4174' });

  test('the owner adds one, signs out, and signs back in with it with no Google step', async ({ page }) => {
    // Headless WebKit lacks PublicKeyCredential; stand in the class only (navigator.credentials is
    // the virtual authenticator's).
    await page.addInitScript(() => {
      if (typeof window.PublicKeyCredential === 'function') return;
      const StandIn = Object.assign(() => undefined, {
        isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(true),
        isConditionalMediationAvailable: () => Promise.resolve(false),
      });
      Object.defineProperty(window, 'PublicKeyCredential', { value: StandIn, configurable: true, writable: true });
    });
    await page.context().credentials.install();

    let admin = true;
    const credentials: string[] = [];
    let options: object = REGISTER_OPTIONS;
    await stubOperation(page, 'Session', () => ({ session: { admin } }));
    await stubAuth(page, '/get-session', () => (admin ? { user: { email: 'jess@example.com' }, session: {} } : null));
    await stubAuth(page, '/passkey/generate-register-options', () => options);
    await stubAuth(page, '/passkey/verify-registration', ({ body }) => {
      credentials.push((body as { response: { id: string } }).response.id);
      return { id: 'passkey-1' };
    });
    await stubAuth(page, '/sign-out', () => {
      admin = false;
      return { success: true };
    });
    await stubAuth(page, '/passkey/generate-authenticate-options', () => ({
      challenge: 'ZTJlLWNoYWxsZW5nZS0wMDAy',
      rpId: 'localhost',
      allowCredentials: [],
      userVerification: 'preferred',
      timeout: 60000,
    }));
    await stubAuth(page, '/passkey/verify-authentication', ({ body }) => {
      expect((body as { response: { id: string } }).response.id).toBe(credentials[0]);
      admin = true;
      return { session: {}, user: {} };
    });

    await page.goto('/sign-in');
    await expect(page.getByRole('status')).toHaveText("You're signed in as the owner on this browser.");
    const add = page.getByRole('button', { name: 'Add a passkey on this device' });
    await takesTaps44([page.getByRole('link', { name: 'Go to the wishlist' }), add]);
    await add.click();
    await expect(page.getByText('Passkey added. Next time, sign in with Face ID.')).toBeVisible();
    await expect(add).toHaveCount(0);
    expect(credentials).toHaveLength(1);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
    await expect(page.getByRole('status')).toHaveText("You're signed in as the owner on this browser.");
    await expect(page.getByRole('link', { name: 'Go to the wishlist' })).toBeVisible();
    // Remembered: the device has one, so the page offers none to add.
    await expect(page.getByText('This device has a passkey. Next time, sign in with Face ID.')).toBeVisible();
    await expect(add).toHaveCount(0);

    // After clearing site data the button returns; a second passkey is refused as news, not failure.
    await page.evaluate(() => localStorage.clear());
    options = { ...REGISTER_OPTIONS, excludeCredentials: [{ id: credentials[0], type: 'public-key' }] };
    await page.reload();
    await add.click();
    await expect(page.getByText('This device already has a passkey. Next time, sign in with Face ID.')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(add).toHaveCount(0);
    expect(credentials).toHaveLength(1);
  });
});

test("the owner's edit sheet rises from the bottom, and moving a wishlist game puts it under Coming Soon", async ({
  page,
}) => {
  let bought = false;
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () =>
    bought ? movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat', arriving: '2026-12-02' }) : GAMES_ANSWER,
  );
  await stubOperation(page, 'EditGame', ({ id, game }) => ({ editGame: { id, name: game } }));
  await stubOperation(page, 'MoveGame', () => {
    bought = true;
    return { moveGame: { id: 'lost-cities', status: 'ARRIVING' } };
  });

  await page.goto('/?c=want&q=lost%20cities');
  const edit = page.getByRole('button', { name: 'Edit Lost Cities' });
  await takesTaps44([edit]);
  await edit.click();

  // A sheet along the bottom edge, every control in it a thumb's reach from it.
  const sheet = page.getByRole('dialog', { name: 'Edit Lost Cities' });
  const box = (await sheet.boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(page.viewportSize()!.height);
  expect(Math.round(box.width)).toBe(page.viewportSize()!.width);
  await takesTaps44([
    sheet.getByRole('button', { name: 'Delete game' }),
    sheet.getByRole('button', { name: 'Save' }),
    sheet.getByRole('button', { name: 'Close' }),
    sheet.getByRole('radio', { name: 'Coming soon' }),
    sheet.getByRole('button', { name: 'Generate', exact: true }),
    sheet.getByRole('button', { name: 'Find' }),
    sheet.getByRole('button', { name: /^BoardGameGeek/ }),
  ]);
  await sheet.getByRole('radio', { name: 'Coming soon' }).click();
  await sheet.getByLabel('Arrives').fill('2026-12-02');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Lost Cities' })).toHaveCount(0);

  // The game is on the collection's page, under Coming Soon, with the owner's pencil and bin, 44px to tap.
  await bar(page).getByRole('button', { name: 'Collection' }).click();
  await page.getByPlaceholder('Search games...').fill('lost cities');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(soon.getByRole('button', { name: /: arriving Dec 2$/ })).toBeVisible();
  // Coming Soon is lines like the collection; the owner's pencil is on the line's art.
  await takesTaps44([soon.getByRole('button', { name: 'Edit Lost Cities' })]);
});

/** The owner, Lost Cities on the shelf with no write-up, its edit sheet open; `publish` answers a Publish. */
async function writeUpOwner(page: Page, publish: (sections: Array<{ heading: string; body: string }>) => unknown) {
  const shelf = movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' });
  let published: Array<{ heading: string; body: string }> | null = null;
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () => (published ? withWriteUp(shelf, 'lost-cities', published) : shelf));
  await stubOperation(page, 'DraftWriteUp', () => ({ draftWriteUp: { sections: LOST_CITIES_DRAFT } }));
  await stubOperation(page, 'ToolIdeas', () => ({ toolIdeas: LOST_CITIES_IDEAS }));
  await stubOperation(page, 'DismissToolIdea', () => ({ dismissToolIdea: true }));
  await stubOperation(page, 'PublishWriteUp', ({ sections }) => {
    const sent = sections as Array<{ heading: string; body: string }>;
    const answer = publish(sent);
    if (!(answer instanceof Object && 'status' in answer)) published = sent;
    return answer;
  });
  await page.goto('/?q=lost%20cities');
  const line = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name: 'Lost Cities' }) });
  await line.getByRole('button', { name: 'Edit Lost Cities' }).click();
  return page.getByRole('dialog', { name: 'Edit Lost Cities' });
}

test("the owner's write-up sheet rises from the bottom, its header and footer still and its buttons in reach of a thumb", async ({
  page,
}) => {
  const edit = await writeUpOwner(page, (sections) => ({ publishWriteUp: sections }));
  await edit.getByRole('button', { name: 'Generate', exact: true }).click();

  // A sheet along the bottom edge, the screen's width.
  const sheet = page.getByRole('dialog', { name: 'Write-up: Lost Cities' });
  // It opens as the text, along the edge with Publish a thumb's height; Edit opens the fields.
  await takesTaps44([sheet.getByRole('button', { name: 'Edit' }), sheet.getByRole('button', { name: 'Publish' })]);
  await sheet.getByRole('button', { name: 'Edit' }).click();
  await expect(sheet.getByRole('group', { name: 'Section 1' })).toBeVisible();
  const { width, height } = page.viewportSize()!;
  const edge = (await sheet.boundingBox())!;
  expect(Math.round(edge.y + edge.height)).toBe(height);
  expect(Math.round(edge.width)).toBe(width);

  // Its footer along that edge, every button and field in it 44px to tap.
  const publish = sheet.getByRole('button', { name: 'Publish' });
  const foot = (await publish.boundingBox())!;
  expect(edge.y + edge.height - (foot.y + foot.height)).toBeLessThanOrEqual(24);
  await takesTaps44([
    sheet.getByRole('button', { name: 'Close' }),
    sheet.getByRole('button', { name: 'Draft again' }),
    publish,
    sheet.getByRole('button', { name: 'Remove section 1' }),
  ]);
  expect((await sheet.getByRole('group', { name: 'Section 1' }).getByLabel('Heading').boundingBox())!.height).toBe(44);
  // Draft again and Publish share the footer's width, half each.
  const draftAgain = (await sheet.getByRole('button', { name: 'Draft again' }).boundingBox())!;
  expect(Math.abs(draftAgain.width - foot.width)).toBeLessThanOrEqual(1);

  // The sections scroll between the header and the footer, which stay put.
  await sheet.getByRole('button', { name: 'Add a section' }).click();
  const title = sheet.getByRole('heading', { name: 'Write-up: Lost Cities' });
  await expect
    .poll(() =>
      sheet.evaluate((el: Element) =>
        [...el.querySelectorAll('*')].some(
          (child) => getComputedStyle(child).overflowY === 'auto' && child.scrollHeight > child.clientHeight,
        ),
      ),
    )
    .toBe(true);
  const [titleAt, publishAt] = [(await title.boundingBox())!, (await publish.boundingBox())!];
  await sheet.getByRole('group', { name: 'Section 3' }).getByLabel('Heading').scrollIntoViewIfNeeded();
  await expect(sheet.getByRole('group', { name: 'Section 3' }).getByLabel('Heading')).toBeInViewport();
  expect(await title.boundingBox()).toEqual(titleAt);
  expect(await publish.boundingBox()).toEqual(publishAt);

  // Publishing closes the sheet, and the Long description row says it is written.
  await sheet.getByRole('button', { name: 'Remove section 3' }).click();
  await publish.click();
  await expect(sheet).toBeHidden();
  await expect(edit.getByText('Written')).toBeVisible();
});

test('the tool ideas have their own row and sheet, each Open in GitHub and Dismiss 44px to tap and in the sheet’s width', async ({
  page,
}) => {
  const edit = await writeUpOwner(page, (sections) => ({ publishWriteUp: sections }));
  await edit.getByRole('button', { name: 'Open the tool ideas for Lost Cities' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ideas for tools' });
  const ideas = sheet.getByRole('region', { name: 'Ideas for tools' });
  const first = ideas.getByRole('listitem').first();
  await first.scrollIntoViewIfNeeded();
  await takesTaps44([
    first.getByRole('link', { name: 'Open in GitHub: Expedition tracker' }),
    first.getByRole('button', { name: 'Dismiss: Expedition tracker' }),
  ]);
  // Each card fits the sheet's width, with its text wrapping, and the sheet scrolls between header and footer.
  const [card, shell] = [(await first.boundingBox())!, (await sheet.boundingBox())!];
  expect(card.x).toBeGreaterThanOrEqual(shell.x);
  expect(card.x + card.width).toBeLessThanOrEqual(shell.x + shell.width);
  await expect.poll(() => sheet.evaluate((el: Element) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await first.getByRole('button', { name: 'Dismiss: Expedition tracker' }).click();
  await expect(ideas.getByRole('listitem')).toHaveCount(1);
});

test('the sheet’s Draft and Find pills are a thumb’s height each, in one column at the row’s end', async ({ page }) => {
  const edit = await writeUpOwner(page, (sections) => ({ publishWriteUp: sections }));
  const draft = edit.getByRole('button', { name: 'Generate', exact: true });
  const find = edit.getByRole('button', { name: 'Find' });
  await takesTaps44([draft, find]);
  const [a, b] = [(await draft.boundingBox())!, (await find.boundingBox())!];
  expect(Math.round(a.x + a.width)).toBe(Math.round(b.x + b.width));
  expect(a.y).toBeLessThan(b.y);
});

test('a found rulebook has Approve and Turn down a thumb’s height each, side by side', async ({ page }) => {
  await stubOperation(page, 'FillInRun', () => ({
    fillInRun: {
      available: true,
      state: 'SUCCEEDED',
      url: null,
      jobs: [{ name: 'preview', state: 'SUCCEEDED', summary: 'Ready to review: example.test' }],
    },
  }));
  await stubOperation(page, 'RulebookReview', () => ({ rulebookReview: LOST_CITIES_REVIEW }));
  const edit = await writeUpOwner(page, (sections) => ({ publishWriteUp: sections }));
  await edit.getByRole('button', { name: 'Review', exact: true }).click();
  const panel = page.getByRole('group', { name: 'Rulebook found for Lost Cities' });
  const approve = panel.getByRole('button', { name: 'Approve' });
  const turnDown = panel.getByRole('button', { name: 'Turn down' });
  // Its pages are drawn one at a time and the sheet grows with them: measure once the last is in.
  await expect(panel).toContainText('1 / 3');
  await approve.evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await takesTaps44([
    approve,
    turnDown,
    panel.getByRole('button', { name: 'Next page' }),
    panel.getByRole('link', { name: /^Open the PDF at / }),
  ]);
  const [a, b] = [(await approve.boundingBox())!, (await turnDown.boundingBox())!];
  expect(Math.round(a.y)).toBe(Math.round(b.y));
  expect(b.x).toBeLessThan(a.x);
  // The panel fits the screen: nothing scrolls sideways.
  const { width } = page.viewportSize()!;
  const edge = (await panel.boundingBox())!;
  expect(edge.x + edge.width).toBeLessThanOrEqual(width);
});

test('a refused Publish shows in sight above the footer, however far the sections scrolled', async ({ page }) => {
  const edit = await writeUpOwner(page, () =>
    refusal(400, 'INVALID_WRITE_UP', "The write-up can't be published: section 3's body holds a link."),
  );
  await edit.getByRole('button', { name: 'Generate', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Write-up: Lost Cities' });
  await sheet.getByRole('button', { name: 'Edit' }).click();
  // Four sections, more than the sheet shows at once, the first scrolled back into view.
  for (const n of [3, 4]) {
    await sheet.getByRole('button', { name: 'Add a section' }).click();
    const section = sheet.getByRole('group', { name: `Section ${n}` });
    await section.getByLabel('Heading').fill(`Part ${n}`);
    await section.getByLabel('Text', { exact: true }).fill('More to say about it.');
  }
  await sheet.getByRole('group', { name: 'Section 1' }).getByLabel('Heading').scrollIntoViewIfNeeded();
  await expect(
    sheet.getByRole('group', { name: 'Section 4' }).getByLabel('Text', { exact: true }),
  ).not.toBeInViewport();
  await sheet.getByRole('button', { name: 'Publish' }).click();
  const alert = sheet.getByRole('alert');
  await expect(alert).toHaveText("The write-up can't be published: section 3's body holds a link.");
  await expect(alert).toBeInViewport();
  await expect(sheet.getByRole('button', { name: 'Publish' })).toBeInViewport();
});

// A pop-up growing out of its cover (#862), with a phone's touch and its two bars.
const about = (page: Page, name: string) => page.getByRole('button', { name: `More about ${name}`, exact: true });

/** Drags the open sheet down by its handle and lets go. */
const swipeDown = (page: Page) =>
  page.evaluate(() => {
    const grab = document.querySelector('[role=dialog] [data-sheet-grab]')!;
    const touch = (type: string, y: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', { value: y < 0 ? [] : [{ clientX: 200, clientY: y }] });
      grab.dispatchEvent(event);
    };
    const top = grab.getBoundingClientRect().top + 20;
    touch('touchstart', top);
    for (const dy of [40, 90, 160]) touch('touchmove', top + dy);
    touch('touchend', -1);
  });

test('a swipe sends the pop-up back into its row, and Play leaves with no motion of its own', async ({ page }) => {
  await watchCovers(page);
  await page.goto('/');
  await expectCover(page, 'open', () => about(page, 'Azul').dispatchEvent('click'));
  await expectCover(page, 'shut', () => swipeDown(page));
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expectCover(page, 'open', () => about(page, 'Azul').dispatchEvent('click'));
  const before = (await covers(page)).length;
  await page.getByRole('dialog').getByRole('link', { name: 'Play Azul' }).click();
  await expect(page).toHaveURL(/\/rules\/azul$/);
  await page.goBack();
  await expect(about(page, 'Azul')).toBeVisible();
  await settled(page);
  expect(await covers(page)).toHaveLength(before);
});

for (const edge of ['top', 'bottom'] as const) {
  test(`a row half under the ${edge} bar grows and goes back, and the list stays put`, async ({ page }) => {
    await watchCovers(page);
    await page.goto('/');
    await about(page, 'Catan').evaluate((el, edge) => {
      const row = el.closest('li')!.getBoundingClientRect();
      const bar = document
        .querySelector(edge === 'top' ? '[data-sticky-header]' : '[data-phone-nav]')!
        .getBoundingClientRect();
      const line = edge === 'top' ? bar.height : bar.top;
      window.scrollBy({ top: row.top + row.height / 2 - line, behavior: 'instant' });
    }, edge);
    const at = await page.evaluate(() => window.scrollY);
    await expectCover(page, 'open', () => about(page, 'Catan').dispatchEvent('click'));
    await expectCover(page, 'shut', () => page.getByRole('dialog').getByRole('button', { name: 'Close' }).click());
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(at);
  });
}

test('closing after turning to another page of the game still goes back to its row', async ({ page }) => {
  await watchCovers(page);
  await page.goto('/');
  await expectCover(page, 'open', () => about(page, 'Catan').dispatchEvent('click'));
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Versions').first().getByRole('button').nth(1).dispatchEvent('click');
  await expect(dialog).not.toHaveAccessibleName('About Catan');
  await expectCover(page, 'shut', () => dialog.getByRole('button', { name: 'Close' }).click());
});

// A finger swiping to the next version drifts down a little. The sheet must not follow it, or the room under Play
// shrinks and grows as the pages turn.
test('a sideways swipe in a pop-up leaves the room under Play as it is', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More about Catan' }).click();
  const dialog = page.getByRole('dialog', { name: 'About Catan' });
  const play = dialog.getByRole('link', { name: 'Play Catan' });
  // The room between Play and the foot of the screen, once the sheet has risen.
  const below = () => play.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom);
  await expect.poll(below).toBe(17);
  // Read in the same task as each touch, as the sheet glides back once the finger lifts.
  const during = await dialog.evaluate((d) => {
    const body = d.querySelector('[data-sheet-scroll] p')!;
    const button = d.querySelector('[data-sheet-foot] a')!;
    const touch = (type: string, clientX: number, clientY: number) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'touches', { value: [{ clientX, clientY }] });
      body.dispatchEvent(e);
      return innerHeight - button.getBoundingClientRect().bottom;
    };
    return [touch('touchstart', 300, 400), touch('touchmove', 280, 408), touch('touchmove', 180, 430)];
  });
  expect(during).toEqual([17, 17, 17]);
});

test("the Rule Helper's dock opens from a tab, drags taller, drops on a scroll and on a page number", async ({
  page,
}) => {
  await saveTable(page, 'catan', 4);
  await page.goto('/rules/catan?p=4');
  const dock = page.getByRole('region', { name: 'Rule Helper' });
  const top = async () => (await dock.boundingBox())!.y;
  const height = page.viewportSize()!.height;
  const tabs = page.getByRole('group', { name: 'Rule Helper' });
  await expect(tabs).toBeVisible();
  // Down, only its handle and tabs show.
  await expect.poll(async () => height - (await top())).toBeLessThan(96);

  await tabs.getByRole('button', { name: 'Setup' }).tap();
  await expect.poll(async () => height - (await top())).toBeGreaterThan(height * 0.5);
  await page.getByRole('button', { name: 'Make the Rule Helper taller' }).tap();
  await expect.poll(top).toBeLessThan(80);
  await page.getByRole('button', { name: 'Make the Rule Helper shorter' }).tap();

  // Mobile WebKit takes no wheel or drag. A touch and then a scroll stand in for a swipe.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
    .toBeGreaterThan(200);
  await page.getByRole('heading', { level: 1 }).dispatchEvent('touchstart');
  await page.evaluate(() => window.scrollBy(0, 200));
  await expect(page.getByRole('button', { name: 'Open the Rule Helper' })).toBeVisible();
  await tabs.getByRole('button', { name: 'Setup' }).tap();
  await dock.getByRole('link', { name: 'Base game, p.4' }).first().tap();
  await expect(page.getByRole('button', { name: 'Open the Rule Helper' })).toBeVisible();
});
