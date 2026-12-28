import type { Page } from '@playwright/test';
import { wallSpace } from './azul';
import { GAMES_WHO_WON } from './cards';
import { test, expect, stubOperation } from './fixtures';
import { fill, places, sheet, showResults, square, totals } from './scoreSheet';

/** Opens the 7 Wonders calculator and presses Start, which locks the names in. */
async function openStarted(page: Page) {
  await page.goto('/score/7-wonders');
  await page.getByRole('button', { name: 'Start' }).click();
}

test('the 7 Wonders calculator totals a player and crowns the winner', async ({ page }) => {
  await openStarted(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true })).toBeVisible();
  await fill(page, 'Military', '5');
  await fill(page, 'Treasury', '7'); // 7 coins: 2 VP
  await fill(page, 'Wonder', '3');
  await fill(page, 'Civilian (Blue)', '10');
  await fill(page, 'Commercial (Yellow)', '4');
  await fill(page, 'Guilds (Purple)', '6');
  // Science: 2² + 1² + 1² + 7 for the one full set = 13 VP.
  await fill(page, 'Tablets', '2');
  await fill(page, 'Compasses', '1');
  await fill(page, 'Gears', '1');
  await expect(sheet(page).getByRole('img', { name: '7, Science sets, Player 1, worked out' })).toBeVisible();
  // 5 + 2 + 3 + 10 + 4 + 6 + 13
  await expect(totals(page)).toHaveText(['43', '0']);
  await showResults(page);
  await expect(page.getByText('Player 1 wins.')).toBeVisible();
  await expect(places(page)).toHaveText(['1st', '2nd']);
});

test('a row’s name opens how it scores, with the square being filled in still open after', async ({ page }) => {
  await openStarted(page);
  await fill(page, 'Treasury', '7');
  const keys = page.getByRole('group', { name: 'Treasury, Player 1' });
  await expect(keys).toContainText('7 ÷ 3 × 1 VP');
  await page.getByRole('button', { name: 'Military, how it scores' }).click();
  const rules = page.getByRole('dialog', { name: 'Military' });
  await expect(rules.getByRole('listitem').first()).toContainText('Victory token');
  await expect(rules.getByRole('link').first()).toHaveAttribute('href', /^\/rules\/7-wonders\?page=/);
  await rules.getByRole('button', { name: 'Close Military' }).click();
  await expect(rules).toHaveCount(0);
  await expect(keys).toBeVisible();
  // A tap on empty space closes the keys, and the square keeps its number
  await page.getByRole('heading', { level: 1 }).click();
  await expect(keys).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Treasury, Player 1/ })).toHaveText('2');
});

test('on a phone the score sheet scrolls sideways with its names and totals pinned', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/score/7-wonders');
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Add player' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  const military = sheet(page).getByRole('rowheader', { name: 'Military' });
  const before = (await military.boundingBox())!;
  // Seven players don't fit across a phone: the sheet scrolls, not the page.
  await fill(page, 'Military', '5', 'Player 7');
  await expect(sheet(page).getByRole('columnheader', { name: /^P7/ })).toBeInViewport();
  expect(await sheet(page).evaluate((table) => table.parentElement!.scrollLeft)).toBeGreaterThan(0);
  expect((await military.boundingBox())!.x).toBe(before.x);
  // The last row clears the keys, under the totals.
  await square(page, 'Gears', 'Player 7').click();
  const keys = (await page.getByTestId('score-keys').boundingBox())!;
  const gears = (await square(page, 'Gears', 'Player 7').boundingBox())!;
  expect(gears.y + gears.height).toBeLessThanOrEqual(keys.y);
  await expect(totals(page).last()).toBeInViewport();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

for (const [where, width, height] of [
  ['a phone', 402, 874],
  ['a narrow window', 1000, 800],
  ['a desktop', 1470, 956],
] as const)
  test(`on ${where} the sheet stays still when the keys open, and they never cover the open square`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openStarted(page);
    const keys = page.getByTestId('score-keys');
    const boxes = () =>
      sheet(page)
        .getByRole('columnheader')
        .or(sheet(page).getByRole('rowheader'))
        .evaluateAll((cells) => cells.map((c) => c.getBoundingClientRect()).map(({ x, y, width: w }) => [x, y, w]));
    // The first square opens with the sheet: a second tap closes it.
    await square(page, 'Military').click();
    await expect(keys).toHaveCount(0);
    const closed = await boxes();
    await square(page, 'Military').click();
    await expect(keys).toBeVisible();
    expect(await boxes()).toEqual(closed);
    for (const row of ['Civilian (Blue)', 'Gears', 'Military'])
      for (const player of ['Player 1', 'Player 2']) {
        await square(page, row, player).click();
        const [open, over] = [await square(page, row, player).boundingBox(), await keys.boundingBox()];
        const clear = open!.y + open!.height <= over!.y || open!.x + open!.width <= over!.x;
        expect(clear, `${row}, ${player}`).toBe(true);
        // Up and down is the only way it moves, and only to clear the keys.
        expect((await boxes()).map(([x, , w]) => [x, w])).toEqual(closed.map(([x, , w]) => [x, w]));
      }
  });

test('Next goes down the sheet and on to the next player, and Done names the winner', async ({ page }) => {
  await page.goto('/score/taco-vs-burrito');
  await page.getByRole('button', { name: 'Start' }).click();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  for (const [player, meal, sauces, last] of [
    ['Player 1', '6', '1', 'Next'],
    ['Player 2', '9', '0', 'Done'],
  ] as const) {
    await expect(square(page, 'Ingredients', player)).toBeFocused();
    await fill(page, 'Ingredients', meal, player);
    await next.click();
    await next.click();
    // A row that takes only a few numbers has a key for each, and waits for Next.
    const keys = page.getByRole('group', { name: `Hot Sauce Bosses, ${player}` });
    await keys.getByRole('button', { name: sauces, exact: true }).click();
    await keys.getByRole('button', { name: last }).click();
  }
  await expect(totals(page)).toHaveText(['12', '9']);
  await expect(page.getByText('Player 1 wins.')).toBeVisible();
  await expect(page.getByTestId('score-keys')).toHaveCount(0);
});

test('a game of Azul scores itself from the tiles tapped, through a reload, to the winner', async ({ page }) => {
  await page.goto('/score/azul');
  await page.getByRole('button', { name: 'Start' }).click();
  const key = (name: string) => page.getByRole('button', { name, exact: true });
  // The first player fills the top row, a tile a round, and the second places nothing after round 1.
  const others = (round: number) => expect(page.getByRole('group', { name: `Round ${round}, Player 2` })).toBeVisible();
  await wallSpace(page, 1, 1).click();
  await key('Next').click();
  await others(1);
  await wallSpace(page, 3, 3).click();
  await key('Done').click();
  await key('Score round 2').click();
  await wallSpace(page, 1, 2).click();
  // The tile tapped, and whose turn it is, are kept.
  await page.reload();
  await key('Score round 2').click();
  await expect(wallSpace(page, 1, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(wallSpace(page, 1, 1)).toBeDisabled();
  await key('Next').click();
  await others(2);
  await key('Done').click();
  for (const round of [3, 4, 5]) {
    await key(`Score round ${round}`).click();
    await wallSpace(page, 1, round).click();
    await key('Next').click();
    await others(round);
    await key('Floor space 3, minus 2').click();
    await key('Done').click();
  }
  // 1 + 2 + 3 + 4 + 5, and 2 for the row. The floor line takes the other back to 0.
  await expect(totals(page)).toHaveText(['17', '0']);
  await expect(places(page)).toHaveText(['1st', '2nd']);
  await expect(page.getByText('Player 1 wins.')).toBeVisible();
  // A fix opens the sheet again, and Done ends it again.
  await square(page, 'Round 5', 'Player 2').click();
  await expect(page.getByText('Player 1 wins.')).toHaveCount(0);
  await key('Floor space 1, minus 1').click();
  await key('Done').click();
  await expect(totals(page)).toHaveText(['17', '0']);
  await expect(page.getByText('Player 1 wins.')).toBeVisible();
});

test('a round of Azul takes only a keyboard', async ({ page }) => {
  await page.goto('/score/azul');
  await page.getByRole('button', { name: 'Start' }).press('Enter');
  const wall = (player: string) => page.getByRole('group', { name: `Round 1, ${player}` });
  await expect(wall('Player 1')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(wallSpace(page, 1, 1)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(totals(page)).toHaveText(['1', '0']);
  // Escape goes back to the square, which opens the wall again.
  await page.keyboard.press('Escape');
  await expect(square(page, 'Round 1')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(wall('Player 1')).toBeFocused();
  await page.getByRole('button', { name: 'Next', exact: true }).press('Enter');
  await expect(wall('Player 2')).toBeFocused();
  await page.getByRole('button', { name: 'Done', exact: true }).press('Enter');
  await expect(square(page, 'Round 1', 'Player 2')).toBeFocused();
});

test("Catan's pad keeps score as the table builds, and crowns the winner", async ({ page }) => {
  await page.goto('/score/catan');
  await page.getByRole('button', { name: 'Start' }).click();
  const tray = page.getByRole('region', { name: 'Player 1’s points' });
  await expect(tray).toContainText('2 of 10');
  await page.getByRole('button', { name: 'Add a city for Player 1' }).click();
  await expect(tray).toContainText('3 of 10');
  await page.getByRole('button', { name: 'Undo: Player 1 upgraded to a city' }).click();
  await expect(tray).toContainText('2 of 10');

  await page.getByRole('button', { name: /^Longest Road/ }).click();
  await page.getByRole('button', { name: /^Largest Army/ }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Add a card for Player 1' }).click();
  // Named by its region: the header has a status of its own while the games load.
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toContainText('Player 1 rules the island');
  // The game survives a reload.
  await page.reload();
  await expect(result).toContainText('Player 1 rules the island');
});

test('a round is won with one tap, and End game names the winner', async ({ page }) => {
  await stubOperation(page, 'Games', () => GAMES_WHO_WON);
  await page.goto('/score/cards-against-humanity');
  await page.getByRole('button', { name: 'Start' }).click();
  const won = page.getByRole('group', { name: 'Who won the black card?' });
  await won.getByRole('button', { name: 'Player 2' }).click();
  await page.getByRole('button', { name: 'Add round 1' }).click();
  await page.getByRole('button', { name: 'End game' }).click();
  const standings = page.getByRole('region', { name: 'Standings' });
  await expect(standings).toContainText('Player 2 wins.');
  // The called end survives a reload, and can be taken back.
  await page.reload();
  await expect(standings).toContainText('Player 2 wins.');
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(won).toBeVisible();
});

test('a game with no score calculator shows the not-found page', async ({ page }) => {
  await page.goto('/score/risk');
  await expect(page.getByRole('heading', { level: 1, name: 'No score calculator', exact: true })).toBeVisible();
  await expect(page.getByText("There's no score calculator for that game.")).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Score Calculator', exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Browse the collection' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
});

test('the sheet takes typing at a computer, and the game survives a reload', async ({ page }) => {
  await openStarted(page);
  await page.keyboard.type('-2');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.type('7');
  await expect(square(page, 'Military')).toHaveText('−2');
  await expect(square(page, 'Civilian (Blue)')).toHaveText('7');
  await expect(totals(page)).toHaveText(['5', '0']);
  await page.reload();
  await expect(square(page, 'Military')).toHaveText('−2');
  await expect(totals(page)).toHaveText(['5', '0']);
});

test('7 Wonders, Ticket to Ride and Dominion show their Scoring Rules before Start, while scoring and with a result', async ({
  page,
}) => {
  for (const slug of ['7-wonders', 'ticket-to-ride', 'dominion']) {
    await page.goto(`/score/${slug}`);
    const rules = page.getByRole('region', { name: 'Scoring rules' });
    await expect(rules).toBeVisible();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(rules).toBeVisible();
    await fill(page, { '7-wonders': 'Wonder', 'ticket-to-ride': '1-train routes', dominion: 'Estates' }[slug]!, '1');
    await showResults(page);
    await expect(page.getByText('Player 1 wins.')).toBeVisible();
    await expect(rules).toBeVisible();
  }
});

test("Europe's Ticket to Ride rules open Europe's rulebook", async ({ page }) => {
  await page.goto('/score/ticket-to-ride?map=europe');
  await page.getByRole('region', { name: 'Scoring rules' }).getByRole('button', { name: 'Scoring Rules' }).click();
  await expect(page.getByRole('link', { name: 'Rulebook, p.4' }).first()).toHaveAttribute('href', /europe/);
});
