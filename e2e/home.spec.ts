import { COMING_SOON, GAMES, WISHLIST } from './games';
import { test, expect, SUGGESTION } from './fixtures';

/** Every game row in the visible list carries a "Show details for <name>" toggle. */
const rowToggles = /^Show details for /;

test('the home page lists the whole collection', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'Our Game Room' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
  await expect(page.getByText(`${GAMES.length} games`, { exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(GAMES.length);
  for (const name of ['Azul', 'Bananagrams', '7 Wonders']) {
    await expect(page.getByRole('button', { name: `Show details for ${name}` })).toBeVisible();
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
    await expect(page.getByRole('button', { name: 'Show details for Bananagrams' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show details for Cranium' })).toHaveCount(0);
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

test('a full reload scrolled down the list loads the collection again, keeping its filters and open row', async ({
  page,
}) => {
  await page.goto('/?p=4');
  const toggle = page.getByRole('button', { name: 'Show details for Catan' });
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Hide details for Catan' })).toBeVisible();
  // The root scrolls smoothly, so a plain scrollTo glides: reading scrollY at
  // once, or reloading, catches it part way (1784 of 7115 in WebKit), and the
  // reload then restores the position the glide had saved, below `before`.
  // Jump instead, and read the position once the jump has landed.
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForFunction(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1);
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);

  await page.reload();
  // The list is empty on the first render, until the games query answers,
  // so the browser's restore can't reach as far down as it was: the page
  // lands no lower (#376's plan accepts this for a reload; in-app Back keeps
  // its place). What the address and its history entry hold is kept.
  await expect(page).toHaveURL(/\/\?p=4$/);
  await expect(page.getByRole('button', { name: 'Hide details for Catan' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^4 players/ })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(before);
});

test('a time budget keeps the quick games, and an old bucket link opens one', async ({ page }) => {
  // "Medium" from before budgets opens as up to an hour.
  await page.goto('/?d=medium');
  await expect(page.getByRole('button', { name: /^Up to 60 min/ })).toBeVisible();
  // Bananagrams takes 15 minutes, Cranium an hour; Cards Against Humanity
  // runs to 90.
  await expect(page.getByRole('button', { name: 'Show details for Bananagrams' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show details for Cranium' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show details for Cards Against Humanity' })).toHaveCount(0);
});

test('the Own/Want toggle switches to the wishlist', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'We want' }).click();

  await expect(page).toHaveURL(/\/\?c=want$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'We want' })).toHaveAttribute('aria-pressed', 'true');
  // The compiled-in list plus the approved suggestion from the stub.
  const total = WISHLIST.length + 1;
  await expect(page.getByText(`${total} games`, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Vote for / })).toHaveCount(total);
  await expect(page.getByRole('button', { name: `Show details for ${SUGGESTION.game}` })).toBeVisible();

  await page.getByRole('button', { name: 'We own' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeHidden();
});

test('the random picker picks a game from the filtered list', async ({ page }) => {
  await page.goto('/');
  // Narrowed to one game, so the pick is known in advance.
  await page.getByPlaceholder('Search games...').fill('Azul');
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(1);

  await page.getByRole('button', { name: 'Pick for us' }).click();

  const dialog = page.getByRole('dialog');
  // Named "Spinning…" until the spin settles on the pick.
  await expect(dialog).toHaveAccessibleName('Tonight, play — Azul');
  await expect(dialog.getByRole('button', { name: 'Pick again' })).toBeVisible();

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
    await expect(soon.getByRole('button', { name: `Show details for ${game.name}` })).toBeVisible();
  }
  // Each date tags every game due then.
  for (const when of new Set(COMING_SOON.map((g) => g.arriving))) {
    const due = COMING_SOON.filter((g) => g.arriving === when).length;
    await expect(page.getByText(`Arriving ${when}`, { exact: true })).toHaveCount(due);
  }

  // Searched for, it still shows below, but the collection (and so the
  // random pick) has nothing to choose from.
  await page.getByPlaceholder('Search games...').fill('Unstoppable');
  await expect(
    page.getByRole('region', { name: 'Our Collection' }).getByRole('button', { name: rowToggles }),
  ).toHaveCount(0);
  await expect(page.getByText('1 game on the way fits, under Coming Soon below.')).toBeVisible();
  await expect(soon.getByRole('button', { name: 'Show details for Dungeon Crawler Carl: Unstoppable' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pick for us' })).toBeDisabled();
});

test('Coming Soon follows the collection between the table and the cards', async ({ page }) => {
  await page.goto('/');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(soon.getByRole('table')).toBeVisible();
  await expect(soon.getByRole('button', { name: /^Show details for / })).toHaveCount(COMING_SOON.length);

  await page.getByRole('button', { name: 'Grid view' }).click();
  await expect(soon.getByRole('table')).toHaveCount(0);
  await expect(soon.getByRole('button', { name: /^Show details for / })).toHaveCount(0);
  for (const game of COMING_SOON) {
    await expect(soon.getByRole('heading', { level: 3, name: game.name })).toBeVisible();
  }

  await page.getByRole('button', { name: 'List view' }).click();
  await expect(soon.getByRole('table')).toBeVisible();
});

test('an open card keeps its column, so the cards beside it stay where they were', async ({ page }) => {
  await page.goto('/?v=grid');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  const heading = (name: string) => soon.getByRole('heading', { level: 3, name });
  // Read as offsets from the first card's name, as opening one scrolls the page.
  const measure = async () => {
    const first = (await heading('Arkham Horror: Remastered').boundingBox())!;
    const [second, third] = [
      (await heading('Dungeon Crawler Carl RPG: Starter Set').boundingBox())!,
      (await heading('Dungeon Crawler Carl: Unstoppable').boundingBox())!,
    ];
    return {
      secondX: second.x - first.x,
      secondY: second.y - first.y,
      thirdX: third.x - first.x,
      thirdY: third.y - first.y,
    };
  };
  const before = await measure();

  await soon.getByRole('button', { name: /^Arkham Horror: Remastered: \+1 expansion/ }).click();
  await expect(soon.getByRole('list', { name: /Arkham Horror: Remastered expansion/ })).toBeVisible();
  // Not a strip across the row: the other two cards are still beside it, within
  // the 3px a card under the pointer lifts.
  const after = await measure();
  for (const key of ['secondX', 'secondY', 'thirdX', 'thirdY'] as const) {
    expect(Math.abs(after[key] - before[key]), key).toBeLessThanOrEqual(3);
  }
});

test("opening a card's games on the grid keeps the card in its column and its row-mates where they were", async ({
  page,
}) => {
  await page.goto('/?v=grid');
  // At desktop width Bananagrams, Card Deck and Cards Against Humanity share
  // a row. Opening Card Deck's games grows it downward in its own column:
  // its row-mates stay beside it, at their own height, and the games sit in
  // it as a plain list.
  const heading = (name: string) => page.getByRole('heading', { level: 3, name });
  const [bananagrams, cardsAgainst] = ['Bananagrams', 'Cards Against Humanity'];
  const before = {
    beside: (await heading(bananagrams).boundingBox())!,
    deck: (await heading('Card Deck').boundingBox())!,
    next: (await heading(cardsAgainst).boundingBox())!,
  };
  await page.getByRole('button', { name: /^Card Deck: / }).click();
  await expect(page.getByText(/^Partnership trick-taking/)).toBeVisible();
  const after = {
    beside: (await heading(bananagrams).boundingBox())!,
    deck: (await heading('Card Deck').boundingBox())!,
    next: (await heading(cardsAgainst).boundingBox())!,
  };
  // As offsets from Bananagrams, as opening a card scrolls the page, within the
  // 3px the card under the pointer lifts.
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(3);
  near(after.deck.y - after.beside.y, before.deck.y - before.beside.y);
  near(after.deck.x - after.beside.x, before.deck.x - before.beside.x);
  near(after.next.y - after.beside.y, before.next.y - before.beside.y);
});

test("on a desktop grid, More opens a game's write-up in its card", async ({ page }) => {
  await page.goto('/?v=grid');
  await page.getByRole('button', { name: 'More about Azul' }).click();
  await expect(page.getByRole('button', { name: 'Less about Azul' })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: 'Awards' })).toBeVisible();
  await page.getByRole('button', { name: 'Less about Azul' }).click();
  await expect(page.getByRole('heading', { name: 'Awards' })).toHaveCount(0);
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
  // The search named one of the deck's games, so that's the one it lands on.
  const dialog = page.getByRole('dialog', { name: 'Tonight, play — Euchre' });
  await expect(dialog.getByText('Played with the Card Deck')).toBeVisible();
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

/** A game whose card label no other card shares, so the page shows it once. */
function uniquelyLabelled() {
  const labels = GAMES.flatMap((g) => (g.weight === undefined ? [] : [weightLabel(g.weight)]));
  return GAMES.find((g) => g.weight !== undefined && labels.filter((l) => l === weightLabel(g.weight!)).length === 1)!;
}

/** Where the Difficulty sort puts a game: a deck by its lightest game going up, its heaviest going down. */
function sortWeight(g: (typeof GAMES)[number], dir: 1 | -1): number {
  const known = [g.weight, ...(g.subgames ?? []).map((s) => s.weight)].flatMap((w) => (w === undefined ? [] : [w]));
  if (known.length === 0) return Infinity;
  return dir === 1 ? Math.min(...known) : Math.max(...known);
}

test("each card shows BoardGameGeek's difficulty, and a deck the span of its games'", async ({ page }) => {
  await page.goto('/?v=grid');
  const game = uniquelyLabelled();
  // Only the visible cards: the wishlist's grid stays mounted, hidden, and
  // its cards carry difficulties too.
  const shown = (label: string) => page.getByText(`Difficulty: ${label}`, { exact: true }).filter({ visible: true });
  await expect(shown(weightLabel(game.weight!))).toBeVisible();
  await expect(shown(deckSpan('card-deck'))).toBeVisible();
});

test('the list sorts by difficulty from its column header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?v=list');
  await page
    .getByRole('region', { name: 'Our Collection' })
    .getByRole('columnheader', { name: /Difficulty/ })
    .click();
  const lightest = [...GAMES].sort((a, b) => sortWeight(a, 1) - sortWeight(b, 1) || a.name.localeCompare(b.name))[0];
  await expect(page.getByRole('region', { name: 'Our Collection' }).getByRole('row').nth(1)).toContainText(
    lightest.name,
  );
});

test('on a wider screen, add-ons sit side by side in the list, and one under the next on a card', async ({ page }) => {
  // On a card the add-ons are one plain list in its column, one under the
  // next; in the list's open row they sit side by side.
  const measured = async () => {
    const items = page.getByRole('list', { name: 'One Night Werewolf expansions' }).getByRole('listitem');
    const [daybreak, vampire] = [items.filter({ hasText: 'Daybreak' }), items.filter({ hasText: 'Vampire' })];
    const name = (await daybreak
      .getByText(/^Daybreak/)
      .first()
      .boundingBox())!;
    const pitch = (await daybreak.getByText(/^New roles/).boundingBox())!;
    expect(Math.abs(name.x - pitch.x)).toBeLessThanOrEqual(1);
    // The write-up runs under the buttons, the row's full width.
    const watch = (await daybreak.getByRole('link', { name: /Watch Daybreak/ }).boundingBox())!;
    expect(pitch.y).toBeGreaterThan(watch.y + watch.height - 1);
    return { a: (await daybreak.boundingBox())!, b: (await vampire.boundingBox())! };
  };
  const sideBySide = async () => {
    const { a, b } = await measured();
    expect(b.y).toBe(a.y);
    expect(b.x).toBeGreaterThan(a.x + a.width);
  };
  const oneUnderTheNext = async () => {
    const { a, b } = await measured();
    expect(b.x).toBe(a.x);
    expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  };
  await page.goto('/');
  // Measured once the opened details stop moving (in WebKit they were seen
  // a pixel apart while still laying out).
  await page.getByRole('button', { name: 'Show details for One Night Werewolf' }).click();
  await expect(sideBySide).toPass();

  await page.goto('/?v=grid');
  await page.getByRole('button', { name: /^One Night Werewolf: \+2/ }).click();
  await expect(oneUnderTheNext).toPass();
});

test("on a wider screen, an open game's awards sit side by side", async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Show details for Ticket to Ride' }).click();
  // Ticket to Ride's wins (the stub's), in the list before its other honours'.
  const wins = page
    .getByRole('list')
    .filter({ has: page.getByText('Spiel des Jahres, 2004', { exact: true }) })
    .getByRole('listitem');
  await expect(wins.nth(1)).toBeVisible();
  // Both boxes from one frame: the row is still opening, so two separate
  // reads can land a frame apart and see it at different heights.
  const [first, second] = await wins.evaluateAll((items) =>
    items.slice(0, 2).map((item) => {
      const { x, y, width } = item.getBoundingClientRect();
      return { x, y, width };
    }),
  );
  expect(second.y).toBe(first.y);
  expect(second.x).toBeGreaterThan(first.x + first.width);
});

test("the list's table fits its box at the narrowest width of each layout, a long name wrapping", async ({ page }) => {
  // 901px is the narrowest with the description and tags, 1081px with the
  // collection's difficulty: past its box, the clipped corners cut off the
  // columns at the end (the wishlist's votes, the chevron).
  for (const width of [901, 1081]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ['/', '/?c=want']) {
      await page.goto(url);
      // The collection's (or the wishlist's) table comes first; Coming Soon's follows it.
      const table = page.getByRole('table').first();
      await expect(table.getByRole('row').nth(1)).toBeVisible();
      const overflow = await table.evaluate((t) => t.getBoundingClientRect().width - t.parentElement!.clientWidth);
      expect(overflow, `${url} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
  const seti = page.getByText('SETI: Search for Extraterrestrial Intelligence', { exact: true });
  expect((await seti.boundingBox())!.height).toBeGreaterThan(30);
});

test("a card's footer stays one row on the grid's narrowest cards, and under a filter", async ({ page }) => {
  /** The vertical centre of what `locator` finds. */
  const middle = async (locator: ReturnType<typeof page.getByRole>) => {
    const box = (await locator.boundingBox())!;
    return box.y + box.height / 2;
  };
  // Four 290px cards: Dominion's add-ons button, Rules, Score and its video.
  await page.setViewportSize({ width: 1304, height: 900 });
  for (const url of ['/?v=grid', '/?v=grid&p=2']) {
    await page.goto(url);
    const addOns = page.getByRole('button', { name: /^Dominion: \+1 expansion$|^Dominion: \d+ of 1 expansion fit$/ });
    const video = page.getByRole('link', { name: 'Watch Dominion tutorial on YouTube' });
    await addOns.scrollIntoViewIfNeeded();
    expect(Math.abs((await middle(addOns)) - (await middle(video)))).toBeLessThan(2);
  }
  // Score keeps its name while it shows only its icon.
  await expect(page.getByRole('link', { name: 'Score' }).first()).toBeVisible();
});
