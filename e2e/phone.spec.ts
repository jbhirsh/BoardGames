import axe from 'axe-core';
import { coverUrl, serveCovers } from './covers';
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
  holdGames,
  stubOperation,
  type AuthRequest,
  openGameEnd,
} from './fixtures';
import { saveAzul, wallSpace } from './azul';
import { sheet, square } from './scoreSheet';
import { covers, expectCover, settled, watchCovers } from './cover';
import { expectGlide, names, watchGlides, underWay } from './glide';
import { REGISTER_OPTIONS } from './visual';
import { saveTable } from './table';
import { HOWTO, QUEST, SETUP, SETUP_FACTS, owned, withCards } from './cards';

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

test('a game’s keywords all show where they fit, each on one line, and the rest fold into +N', async ({ page }) => {
  await page.goto('/rules/codenames');
  const more = page.getByRole('button', { name: /^\d+ more: / });
  await expect(page.getByText('Deduction', { exact: true })).toBeInViewport();
  await expect(more).toHaveCount(0);
  await page.goto('/rules/one-night-werewolf');
  await expect(more).toHaveAccessibleName('2 more: Deduction, Hidden Roles');
  // Hidden Roles takes more than an equal third here, rather than wrapping.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/rules/suspicion');
  const height = async (keyword: string) => (await page.getByText(keyword, { exact: true }).boundingBox())!.height;
  await expect(page.getByText('Hidden Roles', { exact: true })).toBeInViewport();
  await expect(more).toHaveCount(0);
  expect(await height('Hidden Roles')).toBe(await height('Family'));
});

test('the bar steps aside while the keyboard is up for the search', async ({ page }) => {
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await page.getByPlaceholder('Search games...').fill('Azul');
  await expect(bar(page)).toBeHidden();
  await page.getByPlaceholder('Search games...').blur();
  await expect(bar(page)).toBeVisible();
});

/** A control's tap reach each way, including any invisible area (tapTargetClass), probed pixel by pixel. */
const tapArea = (control: Locator) =>
  control.evaluate((el: Element) => {
    const r = el.getBoundingClientRect();
    const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
    const hits = (x: number, y: number) => {
      const at = document.elementFromPoint(x, y);
      return at !== null && el.contains(at);
    };
    const reach = (dx: number, dy: number) => {
      let d = 0;
      while (d < 40 && hits(cx + dx * (d + 1), cy + dy * (d + 1))) d++;
      return d;
    };
    return { width: reach(-1, 0) + reach(1, 0) + 1, height: reach(0, -1) + reach(0, 1) + 1 };
  });

/** Waits until finite animations end, as a moving row or sheet would cut a tap area short. */
const atRest = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState !== 'finished').length,
      ),
    )
    .toBe(0);

const takesTaps44 = async (controls: Locator[]) => {
  for (const control of controls) {
    // Centered: at the edge, the tap area gets cut off.
    await control.evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await atRest(control.page());
    const area = await tapArea(control);
    const name = await control.evaluate((el: Element) => el.getAttribute('aria-label') ?? el.textContent ?? '');
    expect(area.height, name).toBeGreaterThanOrEqual(44);
    expect(area.width, name).toBeGreaterThanOrEqual(44);
  }
};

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
  await takesTaps44([page.getByRole('button', { name: 'Rule Helper', exact: true })]);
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

// The sorting glide (#859), with motion on. It waits for the sheet to close, and nothing slides in as on a computer.
test('a sort and a filter from the sheet glide once it closes, from down the list', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/');
  const az = await names(page);
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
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
      const StandIn = class {
        static isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(true);
        static isConditionalMediationAvailable = () => Promise.resolve(false);
      };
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
    options = { ...REGISTER_OPTIONS, excludeCredentials: [{ id: credentials[0]!, type: 'public-key' }] };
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
    await section.getByLabel('Text').fill('More to say about it.');
  }
  await sheet.getByRole('group', { name: 'Section 1' }).getByLabel('Heading').scrollIntoViewIfNeeded();
  await expect(sheet.getByRole('group', { name: 'Section 4' }).getByLabel('Text')).not.toBeInViewport();
  await sheet.getByRole('button', { name: 'Publish' }).click();
  const alert = sheet.getByRole('alert');
  await expect(alert).toHaveText("The write-up can't be published: section 3's body holds a link.");
  await expect(alert).toBeInViewport();
  await expect(sheet.getByRole('button', { name: 'Publish' })).toBeInViewport();
});

/** A poll of the shelf's first three games, as the API answers it. */
function pollAnswer(over: Record<string, unknown> = {}) {
  return {
    id: '0123456789abcdef',
    title: 'Game night',
    games: GAMES.slice(0, 3).map((g) => g.slug),
    addedGames: [],
    closesAt: 1_900_000_000_000,
    ballots: [{ name: 'Sam', picks: [GAMES[1].slug] }],
    mine: null,
    ...over,
  };
}

test('the owner starts a poll from a sheet, and a friend ticks, adds a game and sees who picked what', async ({
  page,
}) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  let created: unknown = null;
  await stubOperation(page, 'CreatePoll', (variables) => {
    created = variables;
    return { createPoll: { id: '0123456789abcdef' } };
  });
  let mine: { name: string; picks: string[] } | null = null;
  let failNext = false;
  let added = false;
  const current = () =>
    pollAnswer({
      mine,
      ballots: [{ name: 'Sam', picks: [GAMES[1].slug] }],
      addedGames: added
        ? [
            {
              key: 'bgg:266192',
              name: 'Wingspan',
              players: '1–5',
              dur: '1 hr 10 min',
              img: null,
              addedBy: 'Dana',
              awards: [],
            },
          ]
        : [],
    });
  await stubOperation(page, 'Poll', () => ({ poll: current() }));
  await stubOperation(page, 'SetBallot', ({ name, picks }) => {
    if (failNext) {
      failNext = false;
      return refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error');
    }
    mine = { name: String(name), picks: picks as string[] };
    return { setBallot: current() };
  });
  await stubOperation(page, 'SearchPollGames', () => ({
    searchPollGames: [
      {
        id: 266192,
        name: 'Wingspan',
        year: 2019,
        players: '1–5',
        dur: '1 hr 10 min',
        desc: 'Attract birds.',
        img: null,
      },
    ],
  }));
  await stubOperation(page, 'AddPollGame', () => {
    added = true;
    return { addPollGame: current() };
  });

  // Owner: the pill opens a sheet with two equal buttons, 32px tall, 44px tap.
  await page.goto('/?d=60');
  const pill = page.getByRole('button', { name: 'Poll', exact: true });
  await takesTaps44([pill]);
  await pill.click();
  const start = page.getByRole('dialog', { name: 'Start a poll' });
  const [cancel, create] = [
    start.getByRole('button', { name: 'Cancel' }),
    start.getByRole('button', { name: 'Create poll' }),
  ];
  const [a, b] = [(await cancel.boundingBox())!, (await create.boundingBox())!];
  expect([Math.round(a.width), Math.round(a.height)]).toEqual([Math.round(b.width), Math.round(b.height)]);
  expect(Math.round(a.height)).toBe(32);
  await takesTaps44([cancel, create]);
  await create.click();
  await expect(page).toHaveURL(/\/poll\/0123456789abcdef$/);
  expect(created).toMatchObject({ title: 'Game night' });

  // A friend: the first tick asks a first name, in two equal buttons, and the tick counts.
  await expect(page.getByRole('heading', { level: 1, name: 'Game night' })).toBeVisible();
  const first = page.getByRole('button', { name: new RegExp(`^Vote for ${GAMES[0].name} `) });
  // Mid-window, so the probe's tap area isn't cut off by the window's edge (the card is near it).
  await first.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await takesTaps44([first]);
  await first.click();
  const who = page.getByRole('dialog', { name: "Who's voting?" });
  const [notNow, vote] = [
    (await who.getByRole('button', { name: 'Not now' }).boundingBox())!,
    (await who.getByRole('button', { name: 'Vote' }).boundingBox())!,
  ];
  expect([Math.round(notNow.width), Math.round(notNow.height)]).toEqual([
    Math.round(vote.width),
    Math.round(vote.height),
  ]);
  await who.getByLabel(/first name/).fill('Jordan');
  await who.getByRole('button', { name: 'Vote' }).click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Voting as Jordan. Change name' })).toBeVisible();

  // A second tick toggles with no question; one that fails goes back and offers Try again.
  const second = page.getByRole('button', { name: new RegExp(`^Vote for ${GAMES[2].name} `) });
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  failNext = true;
  await second.click();
  await expect(page.getByRole('alert')).toContainText("That tick didn't save");
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(second).toHaveAttribute('aria-pressed', 'false');

  // Adding a game: a search, a result in full, and the game on the page with who added it.
  await page.getByRole('button', { name: 'Add a game' }).click();
  const add = page.getByRole('dialog', { name: 'Add a game' });
  await add.getByLabel('Search').fill('wingspan');
  await add.getByRole('button', { name: 'Search' }).click();
  await expect(add.getByText('Attract birds.')).toBeVisible();
  await add.getByRole('button', { name: 'Add Wingspan' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByText('Added by Dana')).toBeVisible();
});

test("a poll's link says so when it has closed, and its page tells search engines and other sites nothing", async ({
  page,
}) => {
  await stubOperation(page, 'Poll', () => refusal(404, 'NOT_FOUND', 'This poll has closed, or the link is wrong'));
  await page.goto('/poll/0123456789abcdef');
  await expect(
    page.getByRole('heading', { level: 1, name: 'This poll has closed, or the link is wrong' }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        ['robots', 'referrer'].map((name) =>
          document.head.querySelector(`meta[name="${name}"]`)?.getAttribute('content'),
        ),
      ),
    )
    .toEqual(['noindex', 'no-referrer']);
});

// The timer and who goes first (#422) with Playwright's clock, so a 90 s turn runs instantly.
const POETRY = '/timer/poetry-for-neanderthals';
const CLOCK_START = new Date('2026-12-01T12:00:00Z');

test('the table timer counts down, flashes Time’s up with Next team on it, and the next team starts fresh', async ({
  page,
}) => {
  // The clock moves only by runFor, so tap duration can't change the time shown.
  await page.clock.install({ time: CLOCK_START });
  await page.goto(POETRY);
  // Drawn before the clock stops. React shows late-arriving page code on a timer, which a stopped clock holds.
  await expect(page.getByRole('heading', { level: 1, name: 'Table Timer' })).toBeVisible();
  await page.clock.pauseAt(new Date(CLOCK_START.getTime() + 60_000));
  await expect(page.getByRole('timer')).toHaveAccessibleName('1:30');
  await expect(page.getByRole('button', { name: /Team Glad's turn/ })).toBeVisible();

  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.runFor(30_000);
  await expect(page.getByRole('timer')).toHaveAccessibleName('1:00');
  await page.getByRole('button', { name: /^Pause/ }).click();
  await page.clock.runFor(20_000);
  await expect(page.getByRole('timer')).toHaveAccessibleName('1:00');
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.clock.runFor(60_000);

  // The whole screen turns red, with its own buttons, and the page behind it can't be pressed.
  const up = page.getByRole('alertdialog', { name: "Time's up" });
  await expect(up).toBeVisible();
  await expect(up.getByText('Team Glad is done')).toBeVisible();
  // Modal: the page behind is out of reach of a screen reader and the keyboard.
  await expect.poll(() => page.evaluate(() => document.getElementById('root')!.inert)).toBe(true);
  // It takes the focus, so a screen reader says it, and Next team hands the focus back to the timer.
  await expect(up).toBeFocused();
  await up.getByRole('button', { name: 'Next team' }).click();
  await expect(up).toBeHidden();
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  await expect(page.getByRole('button', { name: /Team Mad's turn/ })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveAccessibleName('1:30');
});

test('the timer’s buttons and chips are a thumb’s size, and its turn length and teams change in the settings', async ({
  page,
}) => {
  await page.goto('/timer/cranium');
  for (const name of ['Start']) {
    expect((await page.getByRole('button', { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // Reset shows once the clock has started: a small chip with a tap area around it.
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await takesTaps44([page.getByRole('button', { name: 'Reset', exact: true })]);
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await page.getByRole('button', { name: /Turn length 1:00/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Timer settings' });
  await sheet.getByRole('button', { name: 'More turn length' }).click();
  await sheet.getByRole('button', { name: 'More teams' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /3 teams\. Change settings/ })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveAccessibleName('1:05');
  await page.reload();
  await expect(page.getByRole('timer')).toHaveAccessibleName('1:05');
});

test('who goes first: the rulebook’s rule, the wheel, the cards and the fingers', async ({ page }) => {
  // The wheel's spin and the fingers' highlight round.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto('/first/poetry-for-neanderthals');
  await expect(page.getByRole('link', { name: 'Rulebook, p.1' })).toBeVisible();

  // The wheel: the first slice with Math.random pinned to 0.
  await page.getByRole('button', { name: 'Spin' }).click();
  await expect(page.getByRole('status')).toHaveText('Player 1 goes first', { timeout: 10_000 });

  // The cards: the first card is the 1st.
  await page.getByRole('button', { name: /Way to pick/ }).click();
  await page.getByRole('button', { name: 'Cards' }).click();
  await page.getByRole('button', { name: 'Card 1, face down' }).click();
  await expect(page.getByRole('status')).toHaveText('Player 1 goes first');

  // Fingers: all four players' touches held still pick one.
  await page.clock.install({ time: CLOCK_START });
  await page.clock.pauseAt(new Date(CLOCK_START.getTime() + 60_000));
  await page.getByRole('button', { name: /Way to pick/ }).click();
  await page.getByRole('button', { name: 'Fingers' }).click();
  const pad = page.getByRole('group', { name: 'Touch area' });
  await pad.dispatchEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 400 });
  await pad.dispatchEvent('pointerdown', { pointerId: 2, clientX: 250, clientY: 450 });
  await expect(page.getByRole('status')).toHaveText('Waiting for 2 more');
  await pad.dispatchEvent('pointerdown', { pointerId: 3, clientX: 120, clientY: 550 });
  await pad.dispatchEvent('pointerdown', { pointerId: 4, clientX: 260, clientY: 600 });
  await expect(page.getByRole('status')).toHaveText('Hold still…');
  // The hold, then the highlight's round of the fingers and its slowing steps.
  await page.clock.runFor(8_000);
  await expect(page.getByRole('status')).toHaveText('Finger 1 goes first');
});

test('a game’s page opens Who goes first, which offers the timer after a pick', async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto('/rules/poetry-for-neanderthals');
  // A step of the setup that lets the table choose is a link to the picker.
  await openSetup(page);
  await page.getByRole('link', { name: 'Pick a player' }).click();
  await expect(page).toHaveURL(/\/first\/poetry-for-neanderthals$/);
  await expect(page.getByRole('link', { name: 'Rulebook, p.1' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start the timer' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Spin' }).click();
  await expect(page.getByRole('status')).toHaveText('Player 1 goes first', { timeout: 10_000 });
  await page.getByRole('link', { name: 'Start the timer' }).click();
  await expect(page).toHaveURL(/\/timer\/poetry-for-neanderthals$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Table Timer' })).toBeVisible();
});

test("the owner's box art picker fits a phone: covers in a strip to swipe, a square preview, − and + that take a 44px tap", async ({
  page,
}) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'PreviewGame', () => ({
    previewGame: {
      outcome: 'FOUND',
      details: {
        bggId: 385761,
        name: 'Faraway',
        year: 2023,
        min: 2,
        max: 6,
        mins: 30,
        desc: 'Explore Alula backwards.',
        kw: [],
        img: null,
        weight: null,
        section: 'strategy',
        summary: null,
        honours: [],
      },
    },
  }));
  await stubOperation(page, 'BoxArtCovers', () => ({
    boxArtCovers: {
      outcome: 'found',
      covers: Array.from({ length: 12 }, (_, i) => ({
        imageId: 100 + i,
        thumbnail: coverUrl(['tall', 'wide', 'square'][i % 3] as 'tall' | 'wide' | 'square', i),
        name: `Edition ${i}`,
        year: 2000 + i,
        main: i === 0,
      })),
    },
  }));
  await stubOperation(page, 'AddGame', () => ({ addGame: { lookup: null } }));
  await serveCovers(page);
  await page.goto('/?c=want');
  const form = page.getByRole('form', { name: 'Add a game' });
  await form.getByLabel('Game').fill('Faraway');
  await form.getByRole('button', { name: 'Look up' }).click();

  await form.getByRole('button', { name: 'Change box art for Faraway' }).click();
  const sheet = page.getByRole('dialog', { name: 'Box art' });
  const strip = sheet.getByRole('radiogroup', { name: 'Box art for Faraway' });
  await strip.scrollIntoViewIfNeeded();
  // More covers than the screen holds: the strip scrolls sideways, the page doesn't.
  await expect.poll(() => strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await strip.getByRole('radio').first().boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await strip.getByRole('radio', { name: 'Edition 3 (2003)' }).check();
  const frame = sheet.getByRole('slider', { name: 'Frame the box art for Faraway' });
  await expect(frame.getByRole('presentation')).toBeVisible();
  // A square, the width of a thumb's reach, with room beside it for its words.
  const box = (await frame.boundingBox())!;
  expect(Math.round(box.width)).toBe(Math.round(box.height));
  expect(box.width).toBeLessThan(page.viewportSize()!.width / 2);
  // Mid-screen, as a probe past the viewport's edge finds nothing to hit.
  await frame.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await takesTaps44([sheet.getByRole('button', { name: 'Zoom out' }), sheet.getByRole('button', { name: 'Zoom in' })]);

  // One finger zooms, as a drag would fight the page's scroll.
  await sheet.getByRole('button', { name: 'Zoom in' }).tap();
  await expect(frame).toHaveAttribute('aria-valuetext', /^Zoom 120% /);
  await expect(frame).toHaveCSS('touch-action', 'none');
});

test('the Card Deck lists every game, and each game asks how many are playing in a pop-up and keeps its own count', async ({
  page,
}) => {
  await page.goto('/rules/card-deck');
  // The deck asks nothing: every game is listed.
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Change:/ })).toBeHidden();
  await page.getByRole('link', { name: /^Hearts/ }).tap();
  await expect(page).toHaveURL(/\/rules\/card-deck\/hearts$/);
  const popup = page.getByRole('dialog', { name: 'How many are playing?' });
  // The game has no count yet, so its pop-up opens by itself, in the middle of the screen.
  await expect(popup).toBeVisible();
  const box = (await popup.boundingBox())!;
  const view = page.viewportSize()!;
  expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThan(2);
  await popup.getByRole('button', { name: '4', exact: true }).tap();
  await expect(popup).toBeHidden();
  // The game keeps the count it was chosen with, the first thing in its Setup.
  await openSetup(page, true);
  await expect(
    page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { level: 1, name: 'Hearts' })).toBeVisible();
  await page.getByRole('link', { name: '← Card Deck' }).tap();
  await expect(page).toHaveURL(/\/rules\/card-deck$/);
  await expect(page.getByRole('button', { name: /^Change:/ })).toBeHidden();
  // The deck's Back goes home, not round again to the game it was left from.
  await page.getByRole('link', { name: /^← .+$/ }).tap();
  await expect(page).toHaveURL(/\/rules\/card-deck$|\/$/);
  await expect(page).not.toHaveURL(/hearts/);
});

test('a Card Deck game that seats one count only (Euchre, 4) asks nothing', async ({ page }) => {
  await page.goto('/rules/card-deck/euchre');
  await expect(page.getByRole('heading', { level: 1, name: 'Euchre' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Change:/ })).toBeHidden();
});

test("a piece's name in a rule opens its picture, and the tap that closes it ticks nothing", async ({ page }) => {
  await page.goto('/rules/catan?p=4');
  await openSetup(page, true);
  const step = page.getByRole('listitem').filter({ hasText: 'robber' }).first();
  const box = step.getByRole('checkbox');
  await step.getByRole('button', { name: 'robber, show its picture' }).tap();
  const picture = page.getByRole('dialog', { name: 'robber' });
  await expect(picture.getByText('Robber', { exact: true })).toBeInViewport();
  await expect(box).not.toBeChecked();
  // On the step's own box, which would tick it.
  const at = (await box.boundingBox())!;
  await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
  await expect(picture).toBeHidden();
  await expect(box).not.toBeChecked();
  await box.tap();
  await expect(box).toBeChecked();

  // By keyboard, a Tab closes it and goes on from the word.
  await step.getByRole('button', { name: 'robber, show its picture' }).press('Enter');
  await expect(picture).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(picture).toBeHidden();
  await expect(step.getByRole('button', { name: 'desert, show its picture' })).toBeFocused();
});

test("Dominion's Kingdom: whole cards three across, the chosen ones held as a hand in the same order, and kept", async ({
  page,
}) => {
  await page.goto('/rules/dominion?p=3');
  await openSetup(page, true);
  await page.getByRole('button', { name: 'Experienced' }).tap();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).tap();
  const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
  const cards = panel.getByRole('group', { name: 'Cards' }).getByRole('button');
  const count = panel.getByRole('button', { name: 'Show only chosen cards' });
  const hand = panel.getByRole('group', { name: 'Your Kingdom' });
  /** The hand's cards, left to right. */
  const held = () =>
    hand.getByRole('button', { name: /^Look at / }).evaluateAll((all) =>
      all
        .map((b) => ({ name: b.getAttribute('aria-label')!.slice(8), x: b.getBoundingClientRect().x }))
        .sort((a, b) => a.x - b.x)
        .map((b) => b.name),
    );
  await expect(cards).toHaveCount(26);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(402);
  const [first, third, fourth] = await Promise.all([0, 2, 3].map(async (i) => (await cards.nth(i).boundingBox())!));
  expect(third!.y).toBe(first!.y);
  expect(fourth!.y).toBeGreaterThan(first!.y);
  await expect(hand).toHaveCount(0);
  for (const name of ['Bandit', 'Cellar', 'Chapel'])
    await cards.and(panel.getByRole('button', { name: new RegExp(`^${name}`) })).tap();
  await expect(count).toContainText('3 of 10');
  await expect.poll(held).toEqual(['Bandit', 'Cellar', 'Chapel']);
  // Sort, from the menu, whose rows are a thumb's size, orders the hand too.
  await panel.getByRole('button', { name: 'Sort' }).tap();
  const sort = panel.getByRole('menu', { name: 'Sort by' });
  for (const row of await sort.getByRole('menuitemradio').all())
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await sort.getByRole('menuitemradio', { name: 'Cost, low to high' }).tap();
  await expect(cards.first()).toHaveAccessibleName(/^Cellar/);
  await expect.poll(held).toEqual(['Cellar', 'Chapel', 'Bandit']);
  // A tap on a card in the hand brings it up, to keep or take out.
  await hand.getByRole('button', { name: 'Look at Bandit' }).tap();
  const card = page.getByRole('dialog', { name: 'Bandit, costs 5' });
  await expect(card).toBeInViewport({ ratio: 1 });
  await card.getByRole('button', { name: 'Keep' }).tap();
  await expect(card).toBeHidden();
  await hand.getByRole('button', { name: 'Look at Bandit' }).tap();
  await card.getByRole('button', { name: 'Remove' }).tap();
  await expect.poll(held).toEqual(['Cellar', 'Chapel']);
  // Every tap of Deal 10 asks which way, and a choice deals ten.
  await panel.getByRole('button', { name: 'Deal 10' }).tap();
  const menu = panel.getByRole('menu', { name: 'Deal 10' });
  await expect(menu).toBeInViewport({ ratio: 1 });
  await menu.getByRole('menuitem', { name: /^Even costs/ }).tap();
  await expect(count).toContainText('10 of 10');
  // An 11th card is refused, and the filter lists only the ten chosen.
  await cards
    .and(panel.getByRole('button', { pressed: false }))
    .first()
    .tap();
  await expect(panel.getByRole('alert')).toHaveText('You have 10. Take one out to add another.');
  await count.tap();
  await expect(cards).toHaveCount(10);
  await count.tap();
  // The picks stay with the game: Done closes the pop-up and the step counts them.
  await panel.getByRole('button', { name: 'Done' }).tap();
  await expect(panel).toBeHidden();
  await page.reload();
  await openSetup(page, true);
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).tap();
  await expect(count).toContainText('10 of 10');
  await panel.getByRole('button', { name: 'Clear choices' }).tap();
  await expect(count).toContainText('0 of 10');
});

test('the owner edits who starts and the timer on a setup card, and Save keeps them', async ({ page }) => {
  const stored = { cards: [owned('setup', SETUP_FACTS, 'draft')] };
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () => movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }));
  await stubOperation(page, 'GameCards', () => ({ gameCards: stored.cards }));
  await stubOperation(page, 'SaveGameCard', ({ body }) => {
    const saved = owned('setup', JSON.parse(String(body)), 'draft');
    stored.cards = [saved];
    return { saveGameCard: saved };
  });
  await page.goto('/?v=grid&q=lost%20cities');
  await page.getByRole('button', { name: 'Edit Lost Cities' }).click();
  await page
    .getByRole('dialog', { name: 'Edit Lost Cities' })
    .getByRole('button', { name: /Review the cards for Lost Cities/ })
    .click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await review.getByRole('button', { name: /^Setup/ }).click();
  await review.getByRole('button', { name: 'Edit setup' }).click();
  const facts = review.getByRole('region', { name: 'Start and timer' });
  await facts.getByRole('button', { name: 'More seconds' }).tap();
  await facts.getByRole('button', { name: 'Pick', exact: true }).tap();
  await review.getByRole('button', { name: 'Save' }).tap();
  await expect(review.getByText('Saved Setup.')).toBeVisible();
  await expect(review.getByRole('region', { name: 'Start and timer' })).toContainText('65 s');
  const body = JSON.parse(stored.cards[0]!.body) as { turnSeconds: number; starter?: unknown };
  expect(body.turnSeconds).toBe(65);
  expect(body.starter).toBeUndefined();
});

test("Azul's wall leaves the sheet above it on a phone, and closes on a tap on empty space", async ({ page }) => {
  await saveAzul(page, 4);
  await page.goto('/score/azul');
  await page.getByRole('button', { name: 'Score round 5' }).tap();
  const wall = page.getByRole('group', { name: 'Round 5, Ana' });
  // The round's square is in view over the wall, down to the last round.
  const [open, over] = [await square(page, 'Round 5', 'Ana').boundingBox(), await wall.boundingBox()];
  expect(open!.y).toBeGreaterThan(0);
  expect(open!.y + open!.height).toBeLessThanOrEqual(over!.y);
  await wallSpace(page, 1, 5).tap();
  const score = await square(page, 'Round 5', 'Ana').textContent();
  await page.getByText('Floor line').tap();
  await expect(wall).toBeVisible();
  // The page's own margin, beside the sheet.
  await page.touchscreen.tap(6, open!.y + open!.height / 2);
  await expect(wall).toHaveCount(0);
  await expect(square(page, 'Round 5', 'Ana')).toHaveText(score!);
  // A name tapped shows that player's walls.
  await sheet(page).getByRole('button', { name: /^Cy/ }).tap();
  await expect(page.getByRole('img', { name: 'Cy’s wall after round 4' })).toBeVisible();
});

/** Pick for us from the bar, the way tapped. The clock is the test's, so no spin is waited for. */
async function pickBy(page: Page, way: 'Spotlight' | 'Slot machine') {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await page.goto('/');
  await bar(page).getByRole('button', { name: 'Pick for us' }).click();
  await page.getByRole('dialog').getByRole('button', { name: way }).click();
  return page.getByRole('dialog', { name: way });
}

test('the spotlight spins by itself, stops early and ends on the game to play', async ({ page }) => {
  const dialog = await pickBy(page, 'Spotlight');
  await expect(dialog.getByText(/^15 of \d+ games, picked at random$/)).toBeVisible();
  const stop = dialog.getByRole('button', { name: 'Stop' });
  await expect(stop).toBeInViewport({ ratio: 1 });
  await page.clock.runFor(1000);
  await stop.click();
  // Stopped, it has five hops and its pause left: under three seconds.
  await page.clock.runFor(3000);
  const result = page.getByRole('dialog', { name: /^Tonight, play — / });
  await expect(result.getByRole('button', { name: 'Spin again' })).toBeInViewport({ ratio: 1 });
  await expect(
    result.getByRole('button', { name: 'View rules' }).or(result.getByRole('link', { name: 'View rules' })),
  ).toBeVisible();
});

test('the slot machine rests until flicked, then spins to the game to play', async ({ page }) => {
  // A flick's speed is read off its events' times, which here would be how fast the machine sends
  // them. Each pointer event is a frame after the last instead.
  await page.addInitScript(() => {
    const times = new WeakMap<Event, number>();
    let last = 0;
    Object.defineProperty(PointerEvent.prototype, 'timeStamp', {
      get(this: PointerEvent) {
        const at = times.get(this) ?? (last += 16);
        times.set(this, at);
        return at;
      },
    });
  });
  const dialog = await pickBy(page, 'Slot machine');
  const spin = dialog.getByRole('button', { name: 'Spin' });
  await expect(spin).toBeInViewport({ ratio: 1 });
  await page.clock.runFor(30_000);
  await expect(spin).toBeVisible();

  const wheel = (await dialog.getByTestId('wheel').boundingBox())!;
  const x = wheel.x + wheel.width / 2;
  await page.mouse.move(x, wheel.y + wheel.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(x, wheel.y + wheel.height * 0.75, { steps: 4 });
  await page.mouse.up();
  await expect(dialog.getByRole('button', { name: 'Stop' })).toBeVisible();

  await page.clock.runFor(20_000);
  const result = page.getByRole('dialog', { name: /^Tonight, play — / });
  await expect(result.getByRole('button', { name: 'Spin again' })).toBeInViewport({ ratio: 1 });
});

test('the spotlight keeps three games across when a scrollbar takes some of the width', async ({ page }) => {
  // The whole screen, as from the home screen: here the tiles are as wide as the row lets them be.
  await page.setViewportSize({ width: 402, height: 874 });
  const dialog = await pickBy(page, 'Spotlight');
  // The room a scrollbar takes, where the browser draws one beside the page instead of over it.
  await page.addStyleTag({ content: '[role="dialog"] { right: 8px !important }' });
  const across = await dialog.getByTestId('spotlight').evaluate((grid) => {
    const tops = [...grid.children].map((tile) => (tile as HTMLElement).offsetTop);
    return tops.filter((top) => top === tops[0]).length;
  });
  expect(across).toBe(3);
});

test('a returning visitor sees the saved games while the fresh answer is still out', async ({ page, context }) => {
  // A test browser drops a cache no page holds open, as during a reload. A second page holds it.
  const keeper = await context.newPage();
  await keeper.goto('/manifest.webmanifest');
  await keeper.evaluate(async () => {
    const held = window as unknown as { saved: Cache };
    held.saved = await caches.open('gameroom-games');
    await held.saved.keys();
  });
  await page.goto('/');
  await expect(page.getByPlaceholder('Search games...')).toBeVisible();
  // What the service worker saves on a visit. It is blocked here, so the test saves it.
  await page.evaluate(async (data) => {
    const cache = await caches.open('gameroom-games');
    await cache.put('/api/graphql?operationName=Games', Response.json({ data }));
  }, GAMES_ANSWER);
  const release = await holdGames(page);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Play Azul' })).toBeVisible();
  release();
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

test("a poll's row grows out and goes back", async ({ page }) => {
  await watchCovers(page);
  await stubOperation(page, 'Poll', () => ({ poll: pollAnswer() }));
  await page.goto('/poll/0123456789abcdef');
  await expectCover(page, 'open', () => about(page, GAMES[0].name).dispatchEvent('click'));
  await expectCover(page, 'shut', () => page.getByRole('dialog').getByRole('button', { name: 'Close' }).click());
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
