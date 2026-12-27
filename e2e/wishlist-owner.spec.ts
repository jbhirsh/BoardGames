import { test, expect, nextOperation, refusal, stubOperation } from './fixtures';
import { GAMES_ANSWER, movedAnswer } from './games';
import { coverUrl, serveCovers } from './covers';

// The owner's one edit sheet (#456). Every wishlist game now has Edit and
// Remove, as SETI, once written into the code, did. Its Where switch moves Lost
// Cities from the wishlist to Coming soon, then the collection. Every
// collection game, imported or moved, has the same sheet.

const SETI = 'SETI: Search for Extraterrestrial Intelligence';
const LOST = 'Lost Cities';

test.beforeEach(async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'EditGame', ({ id, game }) => ({ editGame: { id, name: game } }));
  await stubOperation(page, 'RemoveGame', () => ({ removeGame: true }));
});

test('the owner edits a written entry from the pencil on its art, and deletes it from the sheet after confirming', async ({
  page,
}) => {
  await page.goto('/?c=want&v=grid&q=seti');
  const card = page.getByTestId('wishlist-item').filter({ has: page.getByRole('heading', { name: SETI }) });
  await card.getByRole('button', { name: `Edit ${SETI}` }).click();
  const sheet = page.getByRole('dialog', { name: `Edit ${SETI}` });
  await sheet.getByLabel('Name').fill('SETI');
  const edited = nextOperation(page, 'EditGame');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect(await edited).toMatchObject({ id: 'seti', game: 'SETI' });
  await expect(sheet).toBeHidden();

  await card.getByRole('button', { name: `Edit ${SETI}` }).click();
  await sheet.getByRole('button', { name: 'Delete game' }).click();
  const removed = nextOperation(page, 'RemoveGame');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  expect(await removed).toEqual({ id: 'seti' });
});

test("the owner changes a game's BoardGameGeek match: a sheet of every game with the name, then Save", async ({
  page,
}) => {
  const edition = (bggId: number, year: number) => ({
    bggId,
    name: SETI,
    year,
    min: 1,
    max: 4,
    mins: 120,
    desc: `The ${year} edition.`,
    kw: [],
    img: null,
    weight: null,
    section: 'heavy',
    summary: `SETI, ${year}.`,
    honours: [],
  });
  await stubOperation(page, 'PreviewGame', () => ({
    previewGame: { outcome: 'AMBIGUOUS', details: null, matches: [edition(1, 2023), edition(2, 2026)] },
  }));
  await page.goto('/?c=want&v=grid&q=seti');
  const card = page.getByTestId('wishlist-item').filter({ has: page.getByRole('heading', { name: SETI }) });
  await card.getByRole('button', { name: `Edit ${SETI}` }).click();
  const form = page.getByRole('dialog', { name: `Edit ${SETI}` });
  await form.getByRole('button', { name: /^BoardGameGeek/ }).click();
  const sheet = page.getByRole('dialog', { name: 'BoardGameGeek' });
  // The sheet searches the game's name as it opens.
  await expect(sheet.getByRole('button', { name: /^Use / })).toHaveCount(2);
  await sheet.getByRole('button', { name: new RegExp(`Use ${SETI}.*2026.*BGG 2`) }).click();
  await expect(sheet).toBeHidden();
  const edited = nextOperation(page, 'EditGame');
  await form.getByRole('button', { name: 'Save' }).click();
  expect(await edited).toMatchObject({ id: 'seti', details: { bgg: '2', mins: 120 } });
});

test('a visitor sees no pencil or bin', async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: false } }));
  await page.goto('/?c=want&v=grid&q=seti');
  await expect(page.getByRole('heading', { name: SETI })).toBeVisible();
  await expect(page.getByRole('button', { name: `Edit ${SETI}` })).toHaveCount(0);
});

/** Where the stubbed API holds Lost Cities, which the owner's moves change: the games query answers by it. */
function holdLostCities(page: Parameters<typeof stubOperation>[0]) {
  const place = { now: 'wanted' as 'wanted' | 'arriving' | 'owned' };
  const targets = { ARRIVING: 'arriving', OWNED: 'owned' } as const;
  const ready = Promise.all([
    stubOperation(page, 'Games', () =>
      place.now === 'wanted'
        ? GAMES_ANSWER
        : movedAnswer('lost-cities', {
            status: place.now === 'arriving' ? 'ARRIVING' : 'OWNED',
            group: 'strat',
            arriving: '2026-12-24',
          }),
    ),
    stubOperation(page, 'MoveGame', ({ to }) => {
      place.now = targets[to as keyof typeof targets];
      return { moveGame: { id: 'lost-cities', status: to } };
    }),
  ]);
  return { place, ready };
}

test('the owner moves a game from the wishlist to Coming soon with its date, then into the collection, in the one sheet', async ({
  page,
}) => {
  await holdLostCities(page).ready;
  await page.goto('/?c=want&v=grid&q=lost%20cities');
  const card = page.getByTestId('wishlist-item').filter({ has: page.getByRole('heading', { name: LOST }) });
  await card.getByRole('button', { name: `Edit ${LOST}` }).click();
  const sheet = page.getByRole('dialog', { name: `Edit ${LOST}` });
  // Nobody picks a heading: the page files the game from its players, time and keywords.
  await sheet.getByRole('radio', { name: 'Coming soon' }).click();
  await sheet.getByLabel('Arrives').fill('2026-12-24');
  const bought = nextOperation(page, 'MoveGame');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect(await bought).toEqual({ id: 'lost-cities', to: 'ARRIVING', arriving: '2026-12-24' });
  await expect(sheet).toBeHidden();
  // It left the wishlist at once...
  await expect(page.getByRole('heading', { name: LOST })).toHaveCount(0);

  // ...and is under Coming Soon, tagged with its date, with the owner's pencil.
  await page.goto('/?v=grid&q=lost%20cities');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(soon.getByRole('button', { name: `${LOST}: arriving Dec 24` })).toBeVisible();
  await expect(soon.getByRole('button', { name: `Edit ${LOST}` })).toBeVisible();
  await expect(soon.getByRole('button', { name: `Remove ${LOST}` })).toHaveCount(0);
  await soon.getByRole('button', { name: `Edit ${LOST}` }).click();
  const here = page.getByRole('dialog', { name: `Edit ${LOST}` });
  // Forward only: it can't go back to the wishlist.
  await expect(here.getByRole('radio', { name: 'Wishlist' })).toBeDisabled();
  await here.getByRole('radio', { name: 'Collection' }).click();
  const arrived = nextOperation(page, 'MoveGame');
  await here.getByRole('button', { name: 'Save' }).click();
  expect(await arrived).toEqual({ id: 'lost-cities', to: 'OWNED', arriving: null });
  await expect(here).toBeHidden();
  await expect(page.getByRole('region', { name: 'Coming Soon' })).toHaveCount(0);
  // On the shelf now, with the same pencil. It has no rulebook, so no Play and no web search.
  await expect(page.getByRole('button', { name: `Edit ${LOST}` })).toBeVisible();
  await expect(page.getByRole('link', { name: `Rules for ${LOST}` })).toHaveCount(0);
  await expect(page.getByRole('link', { name: `Play ${LOST}` })).toHaveCount(0);
});

test('a wishlist game goes straight to the collection', async ({ page }) => {
  await holdLostCities(page).ready;
  await page.goto('/?c=want&v=grid&q=lost%20cities');
  await page.getByRole('button', { name: `Edit ${LOST}` }).click();
  const sheet = page.getByRole('dialog', { name: `Edit ${LOST}` });
  await sheet.getByRole('radio', { name: 'Collection' }).click();
  const moved = nextOperation(page, 'MoveGame');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect(await moved).toEqual({ id: 'lost-cities', to: 'OWNED', arriving: null });
  await expect(sheet).toBeHidden();
});

test('a move the API refuses shows its reason in the sheet, which stays open with the edit saved', async ({ page }) => {
  await stubOperation(page, 'MoveGame', () => refusal(409, 'CONFLICT', `${LOST} is on its way now`));
  await page.goto('/?c=want&v=grid&q=lost%20cities');
  await page.getByRole('button', { name: `Edit ${LOST}` }).click();
  const sheet = page.getByRole('dialog', { name: `Edit ${LOST}` });
  await sheet.getByRole('radio', { name: 'Coming soon' }).click();
  await sheet.getByLabel('Short description').fill('Two explorers, five colours.');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toHaveText(`Saved, but it didn't move: ${LOST} is on its way now`);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
});

test('a game on its way changes its date in the sheet, or is removed, asking first', async ({ page }) => {
  const held = holdLostCities(page);
  held.place.now = 'arriving';
  await held.ready;
  await page.goto('/?v=grid&q=lost%20cities');
  const soon = page.getByRole('region', { name: 'Coming Soon' });

  await soon.getByRole('button', { name: `Edit ${LOST}` }).click();
  const sheet = page.getByRole('dialog', { name: `Edit ${LOST}` });
  await expect(sheet.getByLabel('Arrives')).toHaveValue('2026-12-24');
  await sheet.getByLabel('Arrives').fill('2026-12-31');
  const changed = nextOperation(page, 'EditGame');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect(await changed).toMatchObject({ id: 'lost-cities', arriving: '2026-12-31' });
  await expect(sheet).toBeHidden();

  await soon.getByRole('button', { name: `Edit ${LOST}` }).click();
  await sheet.getByRole('button', { name: 'Delete game' }).click();
  const ask = page.getByRole('alertdialog');
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await expect(ask).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Delete game' }).click();
  const removed = nextOperation(page, 'RemoveGame');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  expect(await removed).toEqual({ id: 'lost-cities' });
});

test('a game that came with the collection has the same pencil and the same sheet', async ({ page }) => {
  await page.goto('/?v=grid&q=codenames');
  // The search leaves Codenames alone on the page.
  const card = page.getByRole('main');
  await card.getByRole('button', { name: 'Edit Codenames' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit Codenames' });
  // On the shelf: nowhere further to move it.
  await expect(sheet.getByRole('radio', { name: 'Wishlist' })).toBeDisabled();
  await expect(sheet.getByRole('radio', { name: 'Coming soon' })).toBeDisabled();
  await expect(sheet.getByLabel('Arrives')).toHaveCount(0);
  await sheet.getByLabel('Short description').fill('A word game for teams.');
  const changed = nextOperation(page, 'EditGame');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect(await changed).toMatchObject({ id: 'codenames', details: { short: 'A word game for teams.' } });
  await expect(sheet).toBeHidden();

  await card.getByRole('button', { name: 'Edit Codenames' }).click();
  await sheet.getByRole('button', { name: 'Delete game' }).click();
  const removed = nextOperation(page, 'RemoveGame');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  expect(await removed).toEqual({ id: 'codenames' });
});

test('a visitor sees no owner buttons on Coming Soon or the wishlist', async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: false } }));
  await stubOperation(page, 'Games', () =>
    movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat', arriving: '2026-12-24' }),
  );
  await page.goto('/?v=grid&q=lost%20cities');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(soon.getByRole('button', { name: `${LOST}: arriving Dec 24` })).toBeVisible();
  await expect(soon.getByRole('button', { name: /^Edit / })).toHaveCount(0);
  await page.goto('/?c=want&v=grid&q=wingspan');
  await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(0);
});

test("the owner replaces a game's box art by picking another English edition's cover, and Save sends it with the edit", async ({
  page,
}) => {
  await stubOperation(page, 'BoxArtCovers', () => ({
    boxArtCovers: {
      outcome: 'found',
      covers: [
        { imageId: 21, thumbnail: coverUrl('wide', 3), name: SETI, year: 2023, main: true },
        { imageId: 22, thumbnail: coverUrl('tall', 4), name: `${SETI}, reprint`, year: 2025, main: false },
      ],
    },
  }));
  await serveCovers(page);
  await page.goto('/?c=want&v=grid&q=seti');
  const card = page.getByTestId('wishlist-item').filter({ has: page.getByRole('heading', { name: SETI }) });
  await card.getByRole('button', { name: `Edit ${SETI}` }).click();
  const form = page.getByRole('dialog', { name: `Edit ${SETI}` });
  // The art it has stays unless a cover is picked.
  await form.getByRole('button', { name: `Change box art for ${SETI}` }).click();
  const art = page.getByRole('dialog', { name: 'Box art' });
  await expect(art.getByRole('radiogroup', { name: /^Box art for / })).toBeVisible();
  await expect(art.getByRole('slider')).toHaveCount(0);
  await art.getByRole('button', { name: 'Done' }).click();
  // Nothing changed, so Save only closes the sheet.
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();

  await card.getByRole('button', { name: `Edit ${SETI}` }).click();
  await form.getByRole('button', { name: `Change box art for ${SETI}` }).click();
  await art.getByRole('radio', { name: `${SETI}, reprint (2025)` }).check();
  await expect(art.getByRole('slider').getByRole('presentation')).toBeVisible();
  await art.getByRole('button', { name: 'Zoom out' }).click();
  await art.getByRole('button', { name: 'Done' }).click();
  const edited = nextOperation(page, 'EditGame');
  await form.getByRole('button', { name: 'Save' }).click();
  expect(await edited).toMatchObject({ id: 'seti', details: { art: { imageId: 22, zoom: 0.4 } } });
});

test('a sheet opened over the edit sheet and closed again leaves both where they were', async ({ page }) => {
  // A phone's height, so the edit sheet scrolls.
  await page.setViewportSize({ width: 402, height: 520 });
  await page.goto('/?c=want&v=grid&q=lost%20cities');
  const pencil = page.getByRole('button', { name: `Edit ${LOST}` });
  await pencil.scrollIntoViewIfNeeded();
  const pageAt = await page.evaluate(() => window.scrollY);
  await pencil.click();
  const sheet = page.getByRole('dialog', { name: `Edit ${LOST}` });
  // The sheet's body scrolls between its pinned header and footer.
  const bodyTop = () =>
    sheet.evaluate((el) => {
      const body = [...el.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto');
      return body?.scrollTop ?? -1;
    });
  await sheet.evaluate((el) => {
    const body = [...el.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto');
    body?.scrollTo(0, body.scrollHeight);
  });
  const scrolled = await bodyTop();
  expect(scrolled).toBeGreaterThan(0);

  await sheet.getByRole('button', { name: /^Keywords/ }).click();
  const keywords = page.getByRole('dialog', { name: 'Keywords' });
  const tile = keywords.getByRole('list').last().getByRole('button').last();
  await tile.scrollIntoViewIfNeeded();
  const inside = await keywords.evaluate((el) => el.scrollTop);
  await tile.click();
  // Switching a keyword on keeps the keywords sheet's own place.
  await expect.poll(() => keywords.evaluate((el) => el.scrollTop)).toBe(inside);
  await keywords.getByRole('button', { name: 'Done' }).click();
  await expect(keywords).toBeHidden();
  await expect.poll(bodyTop).toBe(scrolled);

  await sheet.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Discard edits' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(pageAt);
});
