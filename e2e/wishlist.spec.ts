import { test, expect, nextOperation, refusal, stubOperation, ANON_ID, SUGGESTION } from './fixtures';

test('voting on a wishlist game posts the vote and shows the new count', async ({ page }) => {
  const votesLoaded = nextOperation(page, 'WishlistVotes');
  await page.goto('/?c=want');

  const asked = await votesLoaded;
  expect(asked.anonId).toBe(ANON_ID);
  expect(asked.ids).toEqual(expect.arrayContaining(['splendor', SUGGESTION.id]));

  // Enabled once the counts have loaded.
  const vote = page.getByRole('button', { name: /Vote for Splendor.*3 votes/ });
  await expect(vote).toBeEnabled();

  const cast = nextOperation(page, 'Vote');
  await vote.click();
  expect(await cast).toEqual({ itemId: 'splendor', anonId: ANON_ID, vote: 1 });

  const unvote = page.getByRole('button', { name: /Voted for Splendor.*4 votes/ });
  await expect(unvote).toHaveAttribute('aria-pressed', 'true');

  const withdrawn = nextOperation(page, 'Vote');
  await unvote.click();
  expect(await withdrawn).toEqual({ itemId: 'splendor', anonId: ANON_ID, vote: 0 });
  await expect(page.getByRole('button', { name: /Vote for Splendor.*3 votes/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('the wishlist sorts by most votes and jumps to the suggest form', async ({ page }) => {
  await page.goto('/?c=want');
  // The stubbed counts: Splendor 3, the friend's suggestion 1, the rest 0.
  await expect(page.getByRole('button', { name: /Vote for Splendor.*3 votes/ })).toBeEnabled();
  await page.getByRole('button', { name: /^Sort/ }).click();
  await page.getByRole('radio', { name: 'Most votes' }).click();
  await expect(page).toHaveURL(/[?&]s=votes/);
  const rows = page.getByRole('button', { name: /^More about / });
  await expect(rows.nth(0)).toHaveAccessibleName('More about Splendor');
  await expect(rows.nth(1)).toHaveAccessibleName(`More about ${SUGGESTION.game}`);

  // Back to the collection, which has no votes to sort by.
  await page.getByRole('button', { name: 'Collection' }).click();
  await expect(page.getByRole('button', { name: /^Sort/ })).toBeVisible();
  await page.getByRole('button', { name: 'Wishlist' }).click();

  await page.getByRole('button', { name: 'Suggest a game' }).click();
  const field = page.getByRole('form', { name: 'Suggest a game' }).getByLabel('Game');
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport();
});

test('a friend opening the wishlist link is asked to vote, and sees the vote land', async ({ page }) => {
  await page.goto('/?c=want&v=grid');

  // The heart is a fixed-size button named with the count; the label says Voted once cast.
  const vote = page.getByRole('button', { name: /Vote for Splendor.*3 votes/ });
  await expect(vote).toBeEnabled();
  const voteWidth = (await vote.boundingBox())!.width;
  const cast = nextOperation(page, 'Vote');
  await vote.click();
  await cast;
  const voted = page.getByRole('button', { name: /Voted for Splendor.*4 votes/ });
  await expect(voted).toHaveAttribute('aria-pressed', 'true');
  // A vote landing doesn't change the button's width.
  expect((await voted.boundingBox())!.width).toBe(voteWidth);
});

test("a wishlist game's arrow opens its own page, with Vote, Buy and Tutorial only there", async ({ page }) => {
  await page.goto('/?c=want&v=grid');
  await expect(page.getByRole('link', { name: /^Watch .* tutorial on YouTube$/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Open page for Splendor' }).click();
  await expect(page).toHaveURL(/\/wish\/splendor$/);
  await expect(page.getByRole('heading', { name: 'Splendor' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vote · 3 votes for Splendor' })).toBeEnabled();
  await expect(page.getByRole('link', { name: 'Watch Splendor tutorial on YouTube' })).toBeVisible();
});

test('a vote that does not save is undone, says so, and saves on Try again', async ({ page }) => {
  let up = false;
  await stubOperation(page, 'Vote', () =>
    up ? { vote: { count: 4 } } : refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'),
  );
  await page.goto('/?c=want');
  await page.getByRole('button', { name: /Vote for Splendor.*3 votes/ }).click();
  const notice = page.getByRole('alert');
  await expect(notice).toContainText("That vote didn't save");
  await expect(page.getByRole('button', { name: /Vote for Splendor.*3 votes/ })).toBeVisible();
  up = true;
  await notice.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: /Voted for Splendor.*4 votes/ })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("a wishlist game's page says votes did not load, then loads them", async ({ page }) => {
  let up = false;
  await stubOperation(page, 'WishlistVotes', () =>
    up
      ? { wishlistVotes: { counts: [{ id: 'splendor', count: 3 }], myVotes: [] } }
      : refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'),
  );
  await page.goto('/wish/splendor');
  const notice = page.getByRole('alert');
  await expect(notice).toContainText("Votes didn't load.");
  up = true;
  await notice.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: /Vote · 3 votes for Splendor/ })).toBeEnabled();
});
