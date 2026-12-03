import { test, expect, nextOperation, refusal, stubOperation } from './fixtures';
import { GAMES_ANSWER, movedAnswer } from './games';
import { coverUrl, serveCovers } from './covers';

// The owner's Edit and Remove, on a game once written into the site's code
// (SETI), which every wishlist game now has; We bought it, then It's arrived
// (#375), on Lost Cities; and the same Edit and Remove on every collection
// game, imported or moved.

const SETI = 'SETI: Search for Extraterrestrial Intelligence';
const LOST = 'Lost Cities';

test.beforeEach(async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'EditGame', () => ({ editGame: { id: 'seti' } }));
  await stubOperation(page, 'RemoveGame', () => ({ removeGame: true }));
});

test('the owner edits a written entry from its pencil, and removes it from its bin after confirming', async ({
  page,
}) => {
  await page.goto('/?c=want&v=grid&q=seti');
  const card = page.getByTestId('wishlist-item').filter({ has: page.getByRole('heading', { name: SETI }) });
  await card.getByRole('button', { name: `Edit ${SETI}` }).click();
  const form = card.getByRole('form', { name: `Edit ${SETI}` });
  await form.getByLabel('Name').fill('SETI');
  const edited = nextOperation(page, 'EditGame');
  await form.getByRole('button', { name: 'Save' }).click();
  expect(await edited).toMatchObject({ id: 'seti', game: 'SETI', details: { type: 'heavy' } });

  await card.getByRole('button', { name: `Remove ${SETI}` }).click();
  const confirm = card.getByRole('group', { name: `Remove ${SETI}?` });
  await expect(confirm).toBeVisible();
  const removed = nextOperation(page, 'RemoveGame');
  await confirm.getByRole('button', { name: 'Yes, remove' }).click();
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
  await card.getByRole('button', { name: 'Change match' }).click();
  const sheet = page.getByRole('dialog', { name: `Which ${SETI}?` });
  await expect(sheet.getByRole('button', { name: /^Use / })).toHaveCount(2);
  await sheet.getByRole('button', { name: `Use ${SETI} (2026), BGG 2` }).click();
  await expect(sheet).toBeHidden();
  const form = card.getByRole('form', { name: `Edit ${SETI}` });
  await expect(form.getByLabel('Description')).toHaveValue('The 2026 edition.');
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

test("the owner's card footers stay one row at the desktop's widths, two-digit votes and all", async ({ page }) => {
  // Every entry has 23 votes, so Vote's label is as wide as a count usually gets.
  await stubOperation(page, 'WishlistVotes', ({ ids }) => ({
    wishlistVotes: { counts: (Array.isArray(ids) ? ids : []).map((id: unknown) => ({ id, count: 23 })), myVotes: [] },
  }));
  /** The vertical centre of what `locator` finds. */
  const middle = async (locator: ReturnType<typeof page.getByRole>) => {
    const box = (await locator.boundingBox())!;
    return box.y + box.height / 2;
  };
  // 1440: four 304px cards; 1304: four 290px cards, the narrowest the grid makes.
  for (const width of [1440, 1304]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/?c=want&v=grid&q=seti');
    const edit = page.getByRole('button', { name: `Edit ${SETI}` });
    const video = page.getByRole('link', { name: `Watch ${SETI} tutorial on YouTube` });
    await expect(page.getByRole('button', { name: `Vote for ${SETI} (23 votes)` })).toBeVisible();
    expect(Math.abs((await middle(edit)) - (await middle(video)))).toBeLessThan(2);
  }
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
            arriving: 'December 2',
          }),
    ),
    stubOperation(page, 'MoveGame', ({ to }) => {
      place.now = targets[to as keyof typeof targets];
      return { moveGame: { id: 'lost-cities', status: to } };
    }),
    stubOperation(page, 'SetCollectionDetails', () => ({ setCollectionDetails: { id: 'lost-cities' } })),
  ]);
  return { place, ready };
}

test('the owner moves a bought game to Coming Soon from its dialog, then into the collection', async ({ page }) => {
  await holdLostCities(page).ready;
  await page.goto('/?c=want&v=grid&q=lost%20cities');
  const card = page.getByTestId('wishlist-item').filter({ has: page.getByRole('heading', { name: LOST }) });
  await card.getByRole('button', { name: `We bought ${LOST}` }).click();
  const sheet = page.getByRole('dialog', { name: `We bought it: ${LOST}` });
  // A two-player game files under Strategy, which the owner confirms or changes.
  await expect(sheet.getByRole('radio', { name: 'Strategy' })).toBeChecked();
  await sheet.getByLabel('When is it due? (optional)').fill('December 2');
  const bought = nextOperation(page, 'MoveGame');
  await sheet.getByRole('button', { name: 'Move to Coming Soon' }).click();
  expect(await bought).toEqual({ id: 'lost-cities', to: 'ARRIVING', group: 'strat', arriving: 'December 2' });
  await expect(sheet).toBeHidden();
  // It left the wishlist at once...
  await expect(page.getByRole('heading', { name: LOST })).toHaveCount(0);

  // ...and is under Coming Soon, tagged with its due date, with the owner's pencil and bin.
  await page.goto('/?v=grid&q=lost%20cities');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(soon.getByText('Arriving December 2')).toBeVisible();
  for (const name of [`Edit ${LOST}`, `Remove ${LOST}`]) await expect(soon.getByRole('button', { name })).toBeVisible();
  await soon.getByRole('button', { name: `Edit ${LOST}` }).click();
  const details = page.getByRole('dialog', { name: `Change details: ${LOST}` });
  await details.getByRole('checkbox', { name: 'It’s arrived: move it to the shelf' }).check();
  // One request: the move carries the group, so a refused one changes nothing.
  const here = nextOperation(page, 'MoveGame');
  await details.getByRole('button', { name: 'Save' }).click();
  expect(await here).toEqual({ id: 'lost-cities', to: 'OWNED', group: 'strat', arriving: null });
  await expect(details).toBeHidden();
  await expect(page.getByRole('region', { name: 'Coming Soon' })).toHaveCount(0);
  // On the shelf now, with the same pencil and bin and a Rules button that searches the web.
  for (const name of [`Edit ${LOST}`, `Remove ${LOST}`]) await expect(page.getByRole('button', { name })).toBeVisible();
  await expect(page.getByRole('link', { name: `Rules for ${LOST}` })).toHaveAttribute('href', /google\.com\/search/);
});

test('a move the API refuses shows its reason in the dialog, which stays open', async ({ page }) => {
  await stubOperation(page, 'MoveGame', () => refusal(409, 'CONFLICT', `${LOST} is on its way now`));
  await page.goto('/?c=want&v=grid&q=lost%20cities');
  await page.getByRole('button', { name: `We bought ${LOST}` }).click();
  const sheet = page.getByRole('dialog', { name: `We bought it: ${LOST}` });
  await sheet.getByRole('button', { name: 'Move to Coming Soon' }).click();
  await expect(sheet.getByRole('alert')).toHaveText(`${LOST} is on its way now`);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: `We bought ${LOST}` })).toBeFocused();
});

test('a game on its way changes its details, or is removed, asking first', async ({ page }) => {
  const held = holdLostCities(page);
  held.place.now = 'arriving';
  await held.ready;
  await page.goto('/?v=grid&q=lost%20cities');
  const soon = page.getByRole('region', { name: 'Coming Soon' });

  await soon.getByRole('button', { name: `Edit ${LOST}` }).click();
  const sheet = page.getByRole('dialog', { name: `Change details: ${LOST}` });
  await expect(sheet.getByRole('radio', { name: 'Strategy' })).toBeChecked();
  await sheet.getByRole('radio', { name: 'Cooperative' }).check();
  await sheet.getByLabel('When is it due? (optional)').fill('');
  const changed = nextOperation(page, 'SetCollectionDetails');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect(await changed).toEqual({ id: 'lost-cities', group: 'coop', arriving: null });

  await expect(sheet).toBeHidden();

  await soon.getByRole('button', { name: `Remove ${LOST}` }).click();
  const ask = soon.getByRole('group', { name: `Remove ${LOST}?` });
  await expect(ask).toContainText(`Remove ${LOST} from Coming Soon?`);
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await soon.getByRole('button', { name: `Remove ${LOST}` }).click();
  const removed = nextOperation(page, 'RemoveGame');
  await soon.getByRole('button', { name: 'Yes, remove' }).click();
  expect(await removed).toEqual({ id: 'lost-cities' });
});

test('a game that came with the collection has the same pencil and bin', async ({ page }) => {
  await stubOperation(page, 'SetCollectionDetails', () => ({ setCollectionDetails: { id: 'codenames' } }));
  await page.goto('/?v=grid&q=codenames');
  // The search leaves Codenames alone on the page.
  const card = page.getByRole('main');
  await card.getByRole('button', { name: 'Edit Codenames' }).click();
  const sheet = page.getByRole('dialog', { name: 'Change details: Codenames' });
  // On the shelf: the group alone, no due label and no It's arrived.
  await expect(sheet.getByRole('checkbox')).toHaveCount(0);
  await sheet.getByRole('radio', { name: 'Party' }).check();
  const changed = nextOperation(page, 'SetCollectionDetails');
  await sheet.getByRole('button', { name: 'Save' }).click();
  expect(await changed).toEqual({ id: 'codenames', group: 'party', arriving: null });

  await card.getByRole('button', { name: 'Remove Codenames' }).click();
  const ask = card.getByRole('group', { name: 'Remove Codenames?' });
  await expect(ask).toContainText('Remove Codenames from the collection?');
  const removed = nextOperation(page, 'RemoveGame');
  await ask.getByRole('button', { name: 'Yes, remove' }).click();
  expect(await removed).toEqual({ id: 'codenames' });
});

test('a visitor sees no We bought it, and no owner buttons on Coming Soon', async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: false } }));
  await stubOperation(page, 'Games', () =>
    movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat', arriving: 'December 2' }),
  );
  await page.goto('/?v=grid&q=lost%20cities');
  const soon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(soon.getByText('Arriving December 2')).toBeVisible();
  await expect(soon.getByRole('button', { name: /^(Edit|Remove) / })).toHaveCount(0);
  await page.goto('/?c=want&v=grid&q=wingspan');
  await expect(page.getByRole('button', { name: /^We bought / })).toHaveCount(0);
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
  const form = card.getByRole('form', { name: `Edit ${SETI}` });
  // The art it has stays unless a cover is picked.
  await form.getByRole('button', { name: `Change box art for ${SETI}` }).click();
  const art = page.getByRole('dialog', { name: 'Box art' });
  await expect(art.getByRole('radiogroup', { name: /^Box art for / })).toBeVisible();
  await expect(art.getByRole('slider')).toHaveCount(0);
  await art.getByRole('button', { name: 'Done' }).click();
  const kept = nextOperation(page, 'EditGame');
  await form.getByRole('button', { name: 'Save' }).click();
  expect(await kept).not.toHaveProperty('details.art');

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
