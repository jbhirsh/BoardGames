import { test, expect } from './fixtures';
import { expectGlide, names, watchGlides, underWay } from './glide';

// The sorting glide (#859), with motion on. Each check: a glide ran, and the list ends in the right order.

const sortBy = async (page: import('@playwright/test').Page, name: RegExp) => {
  await page.getByRole('button', { name: /^Sort/ }).click();
  await page.getByRole('radio', { name }).click();
};

for (const view of ['', '?v=grid']) {
  test(`a sort glides the ${view ? 'cards' : 'rows'}, to and from groups`, async ({ page }) => {
    await watchGlides(page);
    await page.goto(`/${view}`);
    const az = await names(page);
    await expectGlide(page, 'glide', () => sortBy(page, /Quickest/));
    const quick = await names(page);
    expect([...quick].sort()).toEqual([...az].sort());
    expect(quick).not.toEqual(az);
    await expectGlide(page, 'glide', () => sortBy(page, /Type/));
    await expectGlide(page, 'glide', () => sortBy(page, /^[^A]*A[^Z]*Z/));
    expect(await names(page)).toEqual(az);
  });
}

test('typing a search and deleting it glides, and no letter is lost', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/');
  const all = await names(page);
  const box = page.getByPlaceholder('Search games...');
  await box.click();
  for (let round = 0; round < 2; round++) {
    // The last letters are typed as the glide for the first ones starts.
    await expectGlide(page, 'glide', async () => {
      await box.pressSequentially('cat');
      await underWay(page);
      await box.pressSequentially('an');
    });
    await expect(box).toHaveValue('catan');
    await expect(page).toHaveURL(/q=catan$/);
    await expectGlide(page, 'glide', async () => {
      for (let i = 0; i < 4; i++) await box.press('Backspace');
      await underWay(page);
      await box.press('Backspace');
    });
    await expect(box).toHaveValue('');
  }
  await expect.poll(() => names(page)).toEqual(all);
});

test('rows turn to cards and back with the covers gliding', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/');
  const rows = await names(page);
  await expectGlide(page, 'flip', () => page.getByRole('button', { name: 'Grid view' }).click());
  expect(await names(page)).toEqual(rows);
  await expectGlide(page, 'flip', () => page.getByRole('button', { name: 'List view' }).click());
  expect(await names(page)).toEqual(rows);
});

test('a list that empties and comes back leaves focus on the heading', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/');
  const all = await names(page);
  await expectGlide(page, 'glide', () => page.getByPlaceholder('Search games...').fill('zzzz'));
  await expect(page.getByText('No games match your filters.').first()).toBeVisible();
  await expectGlide(page, 'glide', () =>
    page.getByRole('button', { name: 'Clear filters' }).filter({ visible: true }).click(),
  );
  await expect(page.getByRole('heading', { name: 'Our Collection' })).toBeFocused();
  expect(await names(page)).toEqual(all);
});

test('a cover at the top whose game is filtered out clears the filters at once', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/?p=1');
  const hero = page.getByRole('button', { name: 'Show Catan in the list' }).first();
  // The row of covers moves, so it's never still enough to click.
  await hero.dispatchEvent('click');
  await expect(page.getByRole('button', { name: 'More about Catan' })).toBeFocused();
});

test('with reduced motion nothing glides', async ({ page }) => {
  await watchGlides(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const az = await names(page);
  await sortBy(page, /Quickest/);
  await expect.poll(() => names(page)).not.toEqual(az);
  expect(await page.evaluate(() => (window as unknown as { glides: string[] }).glides)).toEqual([]);
});

test('a computer slides arriving rows in', async ({ page }) => {
  await watchGlides(page);
  await page.goto('/');
  await page.evaluate(() => {
    // The browser's own, to call with each element as `this`.
    const animate = Reflect.get(Element.prototype, 'animate') as Element['animate'];
    Element.prototype.animate = function (...args) {
      if (this.id.startsWith('game-')) Object.assign(window, { slid: true });
      return animate.apply(this, args);
    };
  });
  await expectGlide(page, 'glide', () => sortBy(page, /Quickest/));
  expect(await page.evaluate(() => (window as unknown as { slid?: boolean }).slid)).toBe(true);
});
