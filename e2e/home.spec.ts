import { COMING_SOON, GAMES, WISHLIST, wishEntries } from './games';
import { test, expect, stubOperation, SUGGESTION } from './fixtures';

/** Every game row in the visible list carries a "More about <name>" toggle. */
const rowToggles = /^More about /;

test('the home page lists the whole collection', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'Our Game Room' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
  await expect(page.getByText(`${GAMES.length} games`, { exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(GAMES.length);
  for (const name of ['Azul', 'Bananagrams', '7 Wonders']) {
    await expect(page.getByRole('button', { name: `More about ${name}` })).toBeVisible();
  }
});

test('the Players pill opens a number pad that sets the count, and typing still works', async ({ page }) => {
  await page.goto('/');
  const box = page.getByRole('textbox', { name: 'Number of players' });
  await box.click();
  const pad = page.getByRole('group', { name: 'Number of players pad' });
  await expect(pad).toBeVisible();
  // Its three columns of 40px keys stay side by side: an unsized popup squeezed them into the pill's half width.
  expect((await pad.boundingBox())?.width).toBe(146);
  await pad.getByRole('button', { name: '2', exact: true }).click();
  await expect(page).toHaveURL(/\/\?p=2$/);
  await expect(box).toHaveValue('2');
  await expect(box).toBeFocused();
  await expect(pad).toBeVisible();
  await box.press('Backspace');
  await box.pressSequentially('3');
  await expect(page).toHaveURL(/\/\?p=3$/);
  await expect(pad.getByRole('button', { name: '3', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await box.press('Enter');
  await expect(pad).toBeHidden();
  await box.click();
  await page.keyboard.press('Escape');
  await expect(pad).toBeHidden();
  await box.click();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(pad).toBeHidden();
});

test('players and time filters narrow the list and survive a reload', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(GAMES.length);

  await page.getByRole('button', { name: /^Time/ }).click();
  await page.getByRole('radio', { name: 'Up to 15 min' }).click();
  await page.getByRole('textbox', { name: 'Number of players' }).fill('2');

  await expect(page).toHaveURL(/\/\?d=15&p=2$/);
  const assertFiltered = async () => {
    await expect(page.getByRole('button', { name: /^Up to 15 min/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^2 players/ })).toBeVisible();
    // Bananagrams is 2–8 players in 15 minutes; Cranium needs four and an hour.
    await expect(page.getByRole('button', { name: 'More about Bananagrams' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More about Cranium' })).toHaveCount(0);
  };
  await assertFiltered();
  const narrowed = await page
    .getByRole('region', { name: 'Our Collection' })
    .getByRole('button', { name: rowToggles })
    .count();
  expect(narrowed).toBeLessThan(GAMES.length);
  await expect(page.getByText(`${narrowed} games`, { exact: true })).toBeVisible();

  await page.reload();
  await assertFiltered();
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(narrowed);
  await expect(page).toHaveURL(/\/\?d=15&p=2$/);
});

test('a full reload scrolled down the list loads the collection again, keeping its filters', async ({ page }) => {
  await page.goto('/?p=4');
  await expect(page.getByRole('button', { name: 'More about Catan' })).toBeVisible();
  // Smooth scrolling would catch scrollTo midway (WebKit read 1784 of 7115), and a reload would
  // restore that. Jump instead.
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForFunction(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1);
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);

  await page.reload();
  // The list is empty until the games query answers, so restore can't reach that far (#376
  // accepts this on reload). The history entry is kept.
  await expect(page).toHaveURL(/\/\?p=4$/);
  await expect(page.getByRole('button', { name: 'More about Catan' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^4 players/ })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(before);
});

test('a time budget keeps the quick games, and an old bucket link opens one', async ({ page }) => {
  // "Medium" from before budgets opens as up to an hour.
  await page.goto('/?d=medium');
  await expect(page.getByRole('button', { name: /^Up to 1 hr/ })).toBeVisible();
  // Bananagrams takes 15 minutes, Cranium an hour; Cards Against Humanity
  // runs to 90.
  await expect(page.getByRole('button', { name: 'More about Bananagrams' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More about Cranium' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More about Cards Against Humanity' })).toHaveCount(0);
});

test('the Own/Want toggle switches to the wishlist', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Wishlist' }).click();

  await expect(page).toHaveURL(/\/\?c=want$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Wishlist', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // The compiled-in list plus the approved suggestion from the stub.
  const total = wishEntries([...WISHLIST, { name: SUGGESTION.game }]);
  await expect(page.getByText(`${total} games`, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Voted? for / })).toHaveCount(total);
  await expect(page.getByRole('button', { name: `More about ${SUGGESTION.game}` })).toBeVisible();

  await page.getByRole('button', { name: 'Collection' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeHidden();
});

test('Pick for us deals a fortune card from the filtered list, and turns over a game to play', async ({ page }) => {
  await page.goto('/');
  // Narrowed to one game, so the pick is known in advance.
  await page.getByPlaceholder('Search games...').fill('Azul');
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(1);

  await page.getByRole('button', { name: 'Pick for us' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('1 game to pick from')).toBeVisible();
  // Hers alone; and asking for the play log would fail the test, as nothing stubs it.
  await expect(dialog.getByRole('switch')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Fortune cards' }).click();
  await expect(dialog).toHaveAccessibleName('Fortune cards');
  await expect(dialog.getByText('1 dealt from 1 game')).toBeVisible();
  await dialog.getByRole('button', { name: 'Flip card 1 of 1' }).click();
  await expect(dialog).toHaveAccessibleName('Tonight, play — Azul');
  await expect(dialog.getByRole('button', { name: 'Deal again' })).toBeVisible();

  await dialog.getByRole('button', { name: 'View rules' }).click();
  await expect(page).toHaveURL(/\/rules\/azul$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Azul' })).toBeVisible();
});

test('games on their way are listed under the collection, never picked', async ({ page }) => {
  await page.goto('/');
  const comingSoon = page.getByRole('heading', { level: 2, name: 'Coming Soon' });
  await expect(comingSoon).toBeVisible();
  // In the list view the collection has, as rows.
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  for (const game of COMING_SOON) {
    await expect(soon.getByRole('button', { name: `More about ${game.name}` })).toBeVisible();
  }
  // Each date tags every game due then.
  for (const when of new Set(COMING_SOON.map((g) => g.arriving))) {
    const due = COMING_SOON.filter((g) => g.arriving === when).length;
    await expect(page.getByRole('button', { name: new RegExp(`: arriving ${when}$`) })).toHaveCount(due);
  }

  // Searched for, it still shows below, but the collection (and so the
  // random pick) has nothing to choose from.
  await page.getByPlaceholder('Search games...').fill('Unstoppable');
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(0);
  await expect(page.getByText('1 game on the way fits, under Coming Soon below.')).toBeVisible();
  await expect(soon.getByRole('button', { name: 'More about Dungeon Crawler Carl: Unstoppable' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pick for us' })).toBeDisabled();
});

test('Coming Soon follows the collection between the table and the cards', async ({ page }) => {
  await page.goto('/');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(soon.getByRole('table')).toBeVisible();
  await expect(soon.getByRole('button', { name: /^More about / })).toHaveCount(COMING_SOON.length);

  await page.getByRole('button', { name: 'Grid view' }).click();
  await expect(soon.getByRole('table')).toHaveCount(0);
  // A card's one control is the invisible button its whole face presses.
  await expect(soon.getByRole('button', { name: /^More about / })).toHaveCount(COMING_SOON.length);
  for (const game of COMING_SOON) {
    await expect(soon.getByRole('heading', { level: 3, name: game.name })).toBeVisible();
  }

  await page.getByRole('button', { name: 'List view' }).click();
  await expect(soon.getByRole('table')).toBeVisible();
});

test('opening a card leaves the cards beside it where they were, and the pop-up closes on Escape', async ({ page }) => {
  await page.goto('/?v=grid');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  const heading = (name: string) => soon.getByRole('heading', { level: 3, name });
  const measure = async () => {
    const first = (await heading('Arkham Horror: Remastered').boundingBox())!;
    const second = (await heading('Dungeon Crawler Carl RPG: Starter Set').boundingBox())!;
    return { x: second.x - first.x, y: second.y - first.y };
  };
  const before = await measure();

  await soon.getByRole('button', { name: 'More about Arkham Horror: Remastered' }).dispatchEvent('click');
  const popup = page.getByRole('dialog', { name: 'About Arkham Horror: Remastered' });
  await expect(popup).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  const after = await measure();
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(3);
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(3);
});

test("on a desktop grid, a card opens the game's write-up in a pop-up", async ({ page }) => {
  // The pop-up slides away when closed.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/?v=grid');
  await page.getByRole('button', { name: 'More about Azul' }).dispatchEvent('click');
  const popup = page.getByRole('dialog', { name: 'About Azul' });
  await expect(popup.getByRole('heading', { name: 'Awards' })).toBeVisible();
  await popup.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('pages carry their own titles and the site has a link preview', async ({ page, request }) => {
  // Link previews read the served HTML, not the rendered page.
  const html = await (await request.get('/')).text();
  expect(html).toContain('<meta property="og:image" content="https://board-games-silk.vercel.app/og-image.png" />');
  expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  const og = await request.get('/og-image.png');
  expect(og.status()).toBe(200);
  expect(og.headers()['content-type']).toBe('image/png');

  await page.goto('/');
  await expect(page).toHaveTitle('The Game Room');
  await page.goto('/rules/catan');
  await expect(page).toHaveTitle('Catan rules · The Game Room');
});

test('an empty result names the filters and offers to drop one', async ({ page }) => {
  // No word game is played alone.
  await page.goto('/?d=15&p=1&k=word');
  await expect(page.getByText('No games match your filters.')).toBeVisible();
  // The hidden wishlist section has its own empty state; act on the one showing.
  await expect(
    page.getByText('Filtering for up to 15 min, 1 player and Word.').filter({ visible: true }),
  ).toBeVisible();

  await page
    .getByRole('button', { name: /^Drop Word, \d+ games?$/ })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/\?d=15&p=1$/);
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }).first(),
  ).toBeVisible();
  // The button that was clicked is gone; focus lands on the list's heading.
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeFocused();
});

test('the picker lands a deck on one of its games', async ({ page }) => {
  // Euchre is one of the Card Deck's games, so the deck is the only match.
  await page.goto('/?q=Euchre');
  await page.getByRole('button', { name: 'Pick for us' }).click();
  await page.getByRole('button', { name: 'Fortune cards' }).click();
  await page.getByRole('button', { name: 'Flip card 1 of 1' }).click();
  // The search named one of the deck's games, so that's the one it lands on.
  const dialog = page.getByRole('dialog', { name: 'Tonight, play — Euchre' });
  await expect(dialog.getByText('Played with the Card Deck')).toBeVisible();
});

test('the owner’s draw favors games not played lately, and says when the one turned over was', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  const day = new Date(Date.now() - 124 * 86_400_000).toISOString().slice(0, 10);
  await stubOperation(page, 'LastPlays', () => ({ plays: [{ id: 'a', gameId: 'azul', part: '', playedOn: day }] }));
  await page.goto('/?q=Azul');
  await page.getByRole('button', { name: 'Pick for us' }).click();
  const dialog = page.getByRole('dialog');
  const favor = dialog.getByRole('switch', { name: "Favor games we haven't played lately" });
  await expect(favor).toBeChecked();
  await favor.click();
  await expect(favor).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Fortune cards' }).click();
  await dialog.getByRole('button', { name: 'Flip card 1 of 1' }).click();
  await expect(dialog.getByText('Last played 4 months ago')).toBeVisible();
});

/** "Medium · 2.3", as utils/difficulty labels a BoardGameGeek weight: the word for the number shown. */
function weightLabel(weight: number): string {
  const shown = Math.round(weight * 10) / 10;
  return `${weightWord(shown)} · ${shown.toFixed(1)}`;
}

function weightWord(weight: number): string {
  if (weight < 2) return 'Light';
  return weight < 3 ? 'Medium' : 'Heavy';
}

/** A deck's label: the span of its rated games' weights, "Light–Medium · 1.0–2.0". */
function deckSpan(slug: string): string {
  const weights = GAMES.find((g) => g.slug === slug)!.subgames!.flatMap((s) =>
    s.weight === undefined ? [] : [s.weight],
  );
  const [lo, hi] = [weightLabel(Math.min(...weights)).split(' · '), weightLabel(Math.max(...weights)).split(' · ')];
  const span = (a: string, b: string) => (a === b ? a : `${a}–${b}`);
  return `${span(lo[0], hi[0])} · ${span(lo[1], hi[1])}`;
}

/** Where the Difficulty sort puts a game: a deck by its lightest game going up, its heaviest going down. */
function sortWeight(g: (typeof GAMES)[number], dir: 1 | -1): number {
  const known = [g.weight, ...(g.subgames ?? []).map((s) => s.weight)].flatMap((w) => (w === undefined ? [] : [w]));
  if (known.length === 0) return Infinity;
  return dir === 1 ? Math.min(...known) : Math.max(...known);
}

test("each card shows BoardGameGeek's difficulty, and a deck the span of its games'", async ({ page }) => {
  await page.goto('/?v=grid');
  const game = GAMES.find((g) => g.weight !== undefined)!;
  // The card says the level alone, without the score; a deck, the span of its games' levels.
  const shown = (slug: string, label: string) =>
    page.locator(`#game-${slug}`).getByText(`Difficulty: ${label.split(' · ')[0]}`, { exact: true });
  await expect(shown(game.slug, weightLabel(game.weight!))).toBeAttached();
  await expect(shown('card-deck', deckSpan('card-deck'))).toBeAttached();
});

test('the list sorts by difficulty from its column header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?v=list');
  await page.getByRole('region', { name: 'Our Collection' }).getByRole('columnheader', { name: /Level/ }).click();
  const lightest = [...GAMES].sort((a, b) => sortWeight(a, 1) - sortWeight(b, 1) || a.name.localeCompare(b.name))[0];
  await expect(page.getByRole('region', { name: 'Our Collection' }).getByRole('row').nth(1)).toContainText(
    lightest.name,
  );
});

test("an open pop-up turns to a game's add-ons with the dots in its foot, no arrows", async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More about One Night Werewolf' }).click();
  const popup = page.getByRole('dialog');
  const dots = popup.getByRole('group', { name: 'Versions' }).getByRole('button');
  await expect(dots).toHaveCount(3);
  // The panel scales in on a wide screen, so the width settles to its full 44px.
  await expect.poll(async () => (await dots.first().boundingBox())!.width).toBeGreaterThanOrEqual(44);
  // Dots sit in the footer, below the 176px hero (44px tap areas); no add-on list below.
  const top = (await popup.boundingBox())!.y;
  const pill = (await popup.getByRole('group', { name: 'Versions' }).boundingBox())!;
  expect(pill.y).toBeGreaterThanOrEqual(top + 176);
  expect(pill.height).toBeLessThanOrEqual(44);
  await expect(popup.getByRole('list', { name: 'One Night Werewolf expansions' })).toHaveCount(0);

  await expect(popup.getByRole('button', { name: /^(Previous|Next):/ })).toHaveCount(0);
  await dots.nth(1).click();
  await expect(popup.getByRole('heading', { level: 2, name: /Daybreak/ })).toBeVisible();
  await dots.first().click();
  await expect(popup.getByRole('heading', { level: 2, name: 'One Night Werewolf' })).toBeVisible();
});

test("on a wider screen, an open game's awards sit side by side", async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More about Ticket to Ride' }).click();
  // Ticket to Ride's wins (the stub's), as tiles two to a row in its pop-up.
  const wins = page
    .getByRole('dialog', { name: 'About Ticket to Ride' })
    .getByRole('list')
    .filter({ hasText: 'Spiel des Jahres' })
    .getByRole('listitem');
  await expect(wins.nth(1)).toBeVisible();
  // Layout positions, not boxes on screen. The pop-up is still scaling in, and WebKit moves it
  // even between two reads in one script.
  const [first, second] = await wins.evaluateAll((items) =>
    (items as HTMLElement[]).slice(0, 2).map((item) => {
      const { offsetTop: y, offsetLeft: x, offsetWidth: width } = item;
      return { x, y, width };
    }),
  );
  expect(second.y).toBe(first.y);
  expect(second.x).toBeGreaterThan(first.x + first.width);
});

test("the list's table fits its box at the narrowest width of each layout, a long name wrapping", async ({ page }) => {
  // 901px is the narrowest with description and tags, 1081px with difficulty; clipped corners
  // would cut off the last columns.
  for (const width of [901, 1081]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ['/', '/?c=want']) {
      await page.goto(url);
      // The collection's (or the wishlist's) table comes first; Coming Soon's follows it.
      const table = page.getByRole('table').first();
      await expect(table.getByRole('row').nth(1)).toBeVisible();
      await expect
        .poll(() => table.evaluate((t) => t.getBoundingClientRect().width - t.parentElement!.clientWidth), {
          message: `${url} at ${width}px`,
        })
        .toBeLessThanOrEqual(0);
    }
  }
  const seti = page.getByText('SETI: Search for Extraterrestrial Intelligence', { exact: true });
  expect((await seti.boundingBox())!.height).toBeGreaterThan(30);
});

test("a card's Play arrow and pager stay on the grid's narrowest cards, and under a filter", async ({ page }) => {
  // Four 290px cards: Dominion's Play arrow ends its description, its cover pages to the add-on.
  await page.setViewportSize({ width: 1304, height: 900 });
  for (const url of ['/?v=grid', '/?v=grid&p=2']) {
    await page.goto(url);
    const play = page.getByRole('link', { name: 'Play Dominion' });
    await play.scrollIntoViewIfNeeded();
    await expect(play).toBeVisible();
    await expect(page.getByRole('button', { name: /^Next: / }).first()).toBeAttached();
    await expect(page.getByRole('link', { name: 'Watch Dominion tutorial on YouTube' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Score' })).toHaveCount(0);
  }
});

test('the search understands a player count: a chip names it and it stands in for the Players pill', async ({
  page,
}) => {
  await page.goto('/');
  const search = page.getByPlaceholder('Search games...');
  const list = page.getByRole('region', { name: 'Our Collection' });

  await search.fill('Azul 2 players');
  await expect(page.getByRole('list', { name: 'Search understood as' }).getByText('2 players')).toBeVisible();
  await expect(page.getByLabel('Number of players')).toHaveValue('2');
  await expect(list.getByRole('button', { name: rowToggles })).toHaveCount(1);

  // No game seats 99, so nothing is left; clearing the search brings the pill's own Any back.
  await search.fill('Azul 99 players');
  await expect(list.getByRole('button', { name: rowToggles })).toHaveCount(0);
  await search.fill('');
  await expect(page.getByLabel('Number of players')).toHaveValue('');
  await expect(page.getByRole('list', { name: 'Search understood as' })).toBeHidden();
});

test("in the list the owner's pencil never covers the art pager's arrows", async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await page.goto('/');
  await page.getByRole('button', { name: 'List view' }).click();
  const row = page.getByRole('row').filter({ has: page.getByRole('button', { name: 'Edit One Night Werewolf' }) });
  await row.scrollIntoViewIfNeeded();
  const next = row.getByRole('button', { name: /^Next: Daybreak/ });
  const box = (await next.boundingBox())!;
  // A real click on the arrow's center: the pencil's tap area mustn't cover it.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(row.getByRole('button', { name: 'More about Daybreak' })).toBeVisible();
  await expect(row.getByRole('button', { name: /^Previous: One Night Werewolf/ })).toBeVisible();
  // The version's columns stay under their headers: the same cells as the game's own row.
  await expect(row.getByRole('cell')).toHaveCount(7);
});
