import { test, expect, openSetup, openGameEnd } from './fixtures';
import { fill, places, sheet, showResults, totals } from './scoreSheet';

// The pads past 7 Wonders (score.spec.ts has those), on a phone, as they're
// played at the table.
test.use({ viewport: { width: 390, height: 844 } });

test("a deck's Hearts is scored hand by hand from its rules page, to the end", async ({ page }) => {
  await page.goto('/rules/card-deck/hearts');
  // Hearts asks how many are playing first: tapping a count keeps it.
  const count = page.getByRole('dialog', { name: 'How many are playing?' });
  await count.getByRole('button', { name: '4', exact: true }).click();
  await openGameEnd(page);
  await page.getByRole('link', { name: 'Open the full score page' }).click();
  await expect(page).toHaveURL(/\/score\/card-deck\/hearts$/);
  await expect(page.getByText('Hearts', { exact: true })).toBeVisible();

  // The pad starts with the four picked for the deck (#780). One of them sits this one out.
  await expect(page.getByLabel('Player 4 name')).toBeVisible();
  await page.getByRole('button', { name: 'Remove Player 4' }).click();
  for (const [i, name] of ['Ana', 'Ben', 'Cy'].entries()) await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  const add = page.getByRole('button', { name: /^Add hand/ });
  await expect(add).toBeDisabled();
  await page.getByRole('spinbutton', { name: 'Ana' }).fill('13');
  await page.getByRole('spinbutton', { name: 'Ben' }).fill('9');
  await page.getByRole('spinbutton', { name: 'Cy' }).fill('3');
  await expect(page.getByRole('status').filter({ hasText: 'These add up to 25' })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Cy' }).fill('4');
  await expect(page.getByText(/These add up to|so far/)).toHaveCount(0);
  await add.click();

  await page.getByRole('group', { name: 'Did anyone shoot the moon?' }).getByRole('button', { name: 'Ben' }).click();
  await page.getByRole('button', { name: 'Add hand 2' }).click();
  const sheet = page.getByRole('table', { name: 'Scores by hand' });
  const total = sheet.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Total' }) });
  await expect(total.getByRole('cell')).toHaveText(['39', '9', '30']);

  // The game survives a reload, and a hand can be put right.
  await page.reload();
  await sheet.getByRole('button', { name: 'Fix hand 1' }).click();
  await expect(page.getByRole('heading', { name: 'Fix hand 1' })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Ana' }).fill('3');
  await page.getByRole('spinbutton', { name: 'Cy' }).fill('14');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(total.getByRole('cell')).toHaveText(['29', '9', '40']);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("Uno's Score Calculator opens its pad, and the first to 500 wins", async ({ page }) => {
  await page.goto('/');
  await page.getByPlaceholder('Search games...').fill('Uno');
  // A phone lists a line per game. Wait for Uno, so no tap meets a changing list.
  await expect(page.getByRole('button', { name: /^More about / })).toHaveCount(1);
  await page.getByRole('link', { name: 'Play Uno' }).click();
  await openGameEnd(page);
  await page.getByRole('link', { name: 'Open the full score page' }).click();
  await expect(page).toHaveURL(/\/score\/uno$/);
  await page.getByRole('button', { name: 'Start' }).click();
  const out = page.getByRole('group', { name: 'Who went out?' });
  for (let round = 1; round <= 3; round++) {
    await out.getByRole('button', { name: 'Player 1' }).click();
    await page.getByRole('spinbutton', { name: 'Player 2' }).fill('180');
    await page.getByRole('button', { name: `Add round ${round}` }).click();
  }
  await expect(page.getByRole('status').filter({ hasText: 'Player 1 wins.540' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Round 4' })).toHaveCount(0);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('dialog', { name: 'Start a new game?' }).getByRole('button', { name: 'Start over' }).click();
  // Back to the names, kept, and Start begins again from round 1.
  await expect(page.getByLabel('Player 1 name')).toHaveValue('Player 1');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { name: 'Round 1' })).toBeVisible();
});

test('Golf takes a score below zero typed at the keyboard', async ({ page }) => {
  await page.goto('/score/card-deck/golf');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('spinbutton', { name: 'Player 1' }).pressSequentially('-2');
  await page.getByRole('spinbutton', { name: 'Player 2' }).pressSequentially('12');
  await page.getByRole('button', { name: 'Add hole 1' }).click();
  const total = page
    .getByRole('table', { name: 'Scores by hole' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Total' }) });
  await expect(total.getByRole('cell')).toHaveText(['−2', '12']);
});

test('Spades scores partnerships, and Euchre the makers', async ({ page }) => {
  await page.goto('/score/card-deck/spades');
  await page.getByRole('button', { name: 'Start' }).click();
  const bids = [3, 4, 2, 2];
  const tricks = [4, 4, 2, 3];
  for (const [i, bid] of bids.entries()) {
    await page.getByRole('spinbutton', { name: `Player ${i + 1} bid` }).fill(String(bid));
    await page.getByRole('spinbutton', { name: `Player ${i + 1} tricks` }).fill(String(tricks[i]));
  }
  await page.getByRole('button', { name: 'Add hand 1' }).click();
  await expect(page.getByRole('region', { name: 'Standings' }).getByText('1 bag')).toHaveCount(2);

  await page.goto('/score/card-deck/euchre');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('group', { name: 'Who chose trump?' }).getByRole('button', { name: 'Team 2' }).click();
  await page.getByRole('group', { name: 'Tricks they took' }).getByRole('button', { name: '5', exact: true }).click();
  await page.getByRole('checkbox', { name: 'One of them went alone' }).check();
  await page.getByRole('button', { name: 'Add hand 1' }).click();
  const total = page
    .getByRole('table', { name: 'Scores by hand' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Total' }) });
  await expect(total.getByRole('cell')).toHaveText(['0', '4']);
});

test("Ticket to Ride scores each player's routes and tickets on the map played", async ({ page }) => {
  await page.goto('/score/ticket-to-ride?map=europe');
  await page.getByRole('button', { name: 'Start' }).click();
  await fill(page, '4-train routes', '2');
  await fill(page, '8-train routes', '1');
  await fill(page, 'Destination tickets', '21+8-9');
  await expect(page.getByRole('group', { name: 'Destination tickets, Player 1' })).toContainText('21 + 8 − 9');
  await fill(page, '6-train routes', '2', 'Player 2');
  await fill(page, 'European Express', '+10', 'Player 2');
  // 14 + 21 + 20 + 12; Player 2's three stations, never built, are 12 more.
  await expect(totals(page)).toHaveText(['67', '52']);
  await showResults(page);
  await expect(places(page)).toHaveText(['1st', '2nd']);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('Dominion counts only the Kingdom cards picked', async ({ page }) => {
  await page.goto('/score/dominion');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(sheet(page).getByRole('rowheader', { name: 'Gardens' })).toHaveCount(0);
  // The table picks its Kingdom on the setup card, in the Choose Kingdom cards pop-up.
  await page.goto('/rules/dominion?p=3');
  await openSetup(page);
  await page.getByRole('button', { name: 'Experienced' }).click();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).click();
  await page
    .getByRole('dialog', { name: 'Kingdom cards' })
    .getByRole('button', { name: /^Gardens/ })
    .click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.goto('/score/dominion');
  await fill(page, 'Provinces', '5');
  await fill(page, 'Gardens', '2');
  await fill(page, 'Cards in your deck', '35');
  await expect(totals(page)).toHaveText(['36', '0']);
  await page.reload();
  await expect(totals(page)).toHaveText(['36', '0']);
});

test('Love Letter sets the players, saves them, counts favor tokens and ends the game', async ({ page }) => {
  // Confetti is motion.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/score/love-letter');
  await page.getByLabel('Player 1 name').fill('Ana');
  await page.getByLabel('Player 2 name').fill('Ben');
  await page.getByRole('button', { name: 'Start' }).click();
  // Two players need 6 tokens; once saved the players are text and can't change.
  await expect(page.getByRole('group', { name: 'Ana has 0 of 6 tokens' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add player' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Set Ana to 6 tokens' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ana wins.' })).toContainText('6 tokens');
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'Ana wins.' })).toBeVisible();
  // A finished game opens without confetti; a tap on the winner panel brings it.
  const confetti = () =>
    page.evaluate(() => document.getAnimations().some((a) => (a as CSSAnimation).animationName === 'confetti'));
  expect(await confetti()).toBe(false);
  await page.getByRole('button', { name: 'Celebrate again' }).click();
  await expect.poll(confetti).toBe(true);
  // New game asks first, then goes back to the setup with the players kept.
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('dialog', { name: 'Start a new game?' }).getByRole('button', { name: 'Start over' }).click();
  await expect(page.getByLabel('Player 1 name')).toHaveValue('Ana');
});

test('Analyze Me names three players, marks the categories won, and ends when one has all four', async ({ page }) => {
  await page.goto('/score/analyze-me');
  for (const [i, name] of ['Ana', 'Ben', 'Cy'].entries()) await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('group', { name: 'Ana has 0 of 4 categories' })).toBeVisible();
  for (const c of ['Play', 'Work', 'Social']) await page.getByRole('button', { name: `Ana: ${c}` }).click();
  await expect(page.getByRole('group', { name: 'Ana has 3 of 4 categories' })).toBeVisible();
  await page.getByRole('button', { name: 'Ana: Private' }).click();
  // The page header announces its own status too, so the result is found by its text, as Love Letter's is.
  const result = page.getByRole('status').filter({ hasText: 'Ana wins.' });
  await expect(result).toContainText('A card from every category');
  await page.reload();
  await expect(result).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('the Dungeon Crawler Carl sheet records a floor, keeps it across a reload, and starts over only after asking', async ({
  page,
}) => {
  await page.goto('/score/dungeon-crawler-carl-unstoppable');
  await expect(page.getByText('Floor 1 is next')).toBeVisible();
  await page.getByRole('button', { name: /Floor 1\s*Record/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Yes' }).click();
  await sheet.getByRole('button', { name: 'HI ZEV!, 1 XP' }).click();
  await sheet.getByRole('button', { name: 'Medusadon, 2 XP' }).click();
  await sheet.getByRole('button', { name: 'Save floor' }).click();
  await expect(page.getByText('Floor 2 is next')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Where you are' })).toContainText(/Score so far\s*3/);
  await page.reload();
  await expect(page.getByText('Floor 2 is next')).toBeVisible();
  // Races and classes open once Floor 2 is cleared, never before.
  await expect(page.getByRole('button', { name: /^Carl/ })).not.toContainText('Choose race and class');
  await page.getByRole('button', { name: 'New campaign' }).click();
  await page.getByRole('dialog', { name: 'Start a new campaign?' }).getByRole('button').last().click();
  await expect(page.getByText('Floor 1 is next')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('the team pad scores a turn at a time with the timer, ends on equal turns, and keeps the game', async ({
  page,
}) => {
  await page.goto('/score/taboo');
  await page.getByLabel('Team 1 name').fill('Owls');
  await page.getByRole('button', { name: 'Fewer turns' }).click();
  await page.getByRole('button', { name: 'Fewer turns' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Owls' })).toBeVisible();
  await page.getByRole('button', { name: /^Start the timer/ }).click();
  await expect(page.getByRole('button', { name: /^Pause/ })).toBeVisible();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'More Guessed' }).click();
  await page.getByRole('button', { name: 'More Squeaked or skipped' }).click();
  await page.getByRole('button', { name: /^End turn/ }).click();
  await expect(page.getByLabel('Owls: 4')).toBeVisible();
  await expect(page.getByLabel('Team 2: 1')).toBeVisible();
  // Undo last turn takes it back, and the same turn can be ended again.
  await page.getByRole('button', { name: 'Undo last turn' }).click();
  await expect(page.getByLabel('Owls: 0')).toBeVisible();
  await page.getByRole('button', { name: /^End turn/ }).click();
  await expect(page.getByLabel('Owls: 4')).toBeVisible();
  // Ending a turn resets the timer for the next team.
  await expect(page.getByRole('button', { name: /^Start the timer/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Owls: 4')).toBeVisible();
  await page.getByRole('button', { name: 'More Guessed' }).click();
  await page.getByRole('button', { name: /^End turn/ }).click();
  await expect(page.getByRole('status')).toContainText('Owls won.by 2 points');
});

test("Poetry's two-player way adds both players' turns and rates the total", async ({ page }) => {
  await page.goto('/score/poetry-for-neanderthals');
  await page.getByRole('switch', { name: 'Two players' }).click();
  await page.getByRole('button', { name: 'Fewer turns' }).click();
  await page.getByRole('button', { name: 'Fewer turns' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'More 3-point phrase' }).click();
  await page.getByRole('button', { name: 'More Skipped' }).click();
  await page.getByRole('button', { name: /^End turn/ }).click();
  await expect(page.getByLabel('Player 1: 11')).toBeVisible();
  await page.getByRole('button', { name: 'End the game' }).click();
  await expect(page.getByRole('status')).toContainText('Player 1 Is So-So At Make Words');
});

test("Dominion's rules show a card's picture beside its name", async ({ page }) => {
  await page.goto('/score/dominion');
  await page.getByRole('button', { name: 'Scoring Rules' }).click();
  const drawn = () =>
    page.evaluate(() => {
      const picture = document.querySelector('span[aria-hidden="true"].bg-cover');
      return picture && getComputedStyle(picture).backgroundImage;
    });
  await expect.poll(drawn).toMatch(/^url\("data:image/);
  await expect(page.getByText('Unofficial fan site, not affiliated with Rio Grande Games.')).toBeVisible();
});

test("pointing at a card in Dominion's hand shows it whole, with a minus that takes it out", async ({ page }) => {
  await page.setViewportSize({ width: 1470, height: 956 });
  await page.goto('/rules/dominion?p=3');
  await openSetup(page);
  await page.getByRole('button', { name: 'Experienced' }).click();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).click();
  const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
  await panel.getByRole('button', { name: 'Deal 10' }).click();
  await panel.getByRole('menuitem', { name: /^Any cards/ }).click();
  const hand = panel.getByRole('group', { name: 'Your Kingdom' });
  const held = hand.getByRole('button', { name: /^Look at / });
  const minus = hand.getByRole('button', { name: /^Remove / });
  await expect(held).toHaveCount(10);
  // From one end to the other, there is always one card up, and a press brings up that one.
  const box = (await hand.boundingBox())!;
  const middle = box.x + box.width / 2;
  for (let x = middle - 290; x <= middle + 290; x += 58) {
    await page.mouse.move(x, box.y + 80);
    await expect(minus).toHaveCount(1);
    const name = (await minus.getAttribute('aria-label'))!.replace('Remove ', '');
    await page.mouse.down();
    await page.mouse.up();
    const card = page.getByRole('dialog', { name: `${name}, costs` });
    await card.getByRole('button', { name: 'Keep' }).click();
    await expect(card).toBeHidden();
  }
  await minus.click();
  await expect(held).toHaveCount(9);
  // Tabbing goes from card to minus to card, though the cards slide about under the resting mouse.
  await held.first().focus();
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  for (let card = 2; card <= 9; card++) {
    await page.keyboard.press('Tab');
    await expect.poll(focused).toMatch(/^Look at /);
    await page.keyboard.press('Tab');
    await expect.poll(focused).toMatch(/^Remove /);
  }
});

test("Dominion's hand is tabbed through as it lies, and never hides the card in focus", async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 700 });
  await page.goto('/rules/dominion?p=3');
  await openSetup(page);
  await page.getByRole('button', { name: 'Experienced' }).click();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).click();
  const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
  for (const name of [/^Bandit/, /^Cellar/, /^Chapel/, /^Witch/, /^Village/])
    await panel.getByRole('button', { name }).click();
  await panel.getByRole('button', { name: 'Sort' }).click();
  await panel.getByRole('menuitemradio', { name: 'Cost, low to high' }).click();
  const hand = panel.getByRole('group', { name: 'Your Kingdom' });
  const looks = hand.getByRole('button', { name: /^Look at / });
  await expect
    .poll(() => looks.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!.slice(8))))
    .toEqual(['Cellar', 'Chapel', 'Village', 'Bandit', 'Witch']);
  // Down the list by Tab: each card's top stays clear of the hand.
  const cards = panel.getByRole('group', { name: 'Cards' }).getByRole('button');
  await cards.first().focus();
  const top = (await hand.boundingBox())!.y;
  for (let i = 1; i < 12; i++) {
    await page.keyboard.press('Tab');
    await expect(cards.nth(i)).toBeFocused();
    await expect.poll(async () => (await cards.nth(i).boundingBox())!.y).toBeLessThan(top - 40);
  }
});
