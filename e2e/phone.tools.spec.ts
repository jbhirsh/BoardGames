import { coverUrl, serveCovers } from './covers';
import { expectCover, watchCovers } from './cover';
import { GAMES, GAMES_ANSWER, movedAnswer } from './games';
import type { Page } from '@playwright/test';
import { test, expect, openSetup, openGameEnd, refusal, holdGames, stubOperation } from './fixtures';
import { saveAzul, wallSpace } from './azul';
import { sheet, square } from './scoreSheet';
import { QUEST, SETUP, SETUP_FACTS, owned, withCards } from './cards';
import { takesTaps44 } from './taps';

/** The bar along the bottom of the screen. */
const bar = (page: Page) => page.getByRole('navigation', { name: 'Which games to show' });

/** A poll of the shelf's first three games, as the API answers it. */
function pollAnswer(over: Record<string, unknown> = {}) {
  return {
    id: '0123456789abcdef',
    title: 'Game night',
    games: GAMES.slice(0, 3).map((g) => g.slug),
    addedGames: [],
    closesAt: 1_900_000_000_000,
    masked: false,
    ballots: [{ name: 'Sam', alias: null, picks: [GAMES[1].slug] }],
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
  let mine: { name: string; alias: null; picks: string[] } | null = null;
  let failNext = false;
  let added = false;
  const current = () =>
    pollAnswer({
      mine,
      ballots: [{ name: 'Sam', alias: null, picks: [GAMES[1].slug] }],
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
    mine = { name: String(name), alias: null, picks: picks as string[] };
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
  await expect(page.getByRole('heading', { level: 2, name: 'Game night' })).toBeVisible();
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
  await page.getByRole('button', { name: 'Suggest a game' }).click();
  const add = page.getByRole('dialog', { name: 'Suggest a game' });
  await add.getByLabel('Search').fill('wingspan');
  await add.getByRole('button', { name: 'Search' }).click();
  await expect(add.getByText('Attract birds.')).toBeVisible();
  await add.getByRole('button', { name: 'Add Wingspan' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByText('Added by Dana')).toBeVisible();

  // The home page's search, within the poll's games, and its way home.
  await page.getByPlaceholder('Search games...').fill(GAMES[0].name);
  await expect(page.getByRole('button', { name: /^Vote for / })).toHaveCount(1);
  await expect(page.getByRole('link', { name: '← The Game Room Home Page' })).toHaveAttribute('href', '/');
});

test('a poll takes a vote with no name, and shows Clue characters for the others', async ({ page }) => {
  let sent: unknown = null;
  let answer = pollAnswer();
  await stubOperation(page, 'Poll', () => ({ poll: answer }));
  await stubOperation(page, 'SetBallot', ({ name }) => {
    sent = name;
    answer = pollAnswer({
      masked: true,
      ballots: [{ name: 'Mrs. Peacock', alias: 'Mrs. Peacock', picks: [GAMES[1].slug] }],
      mine: { name: '', alias: 'Professor Plum', picks: [GAMES[1].slug] },
    });
    return { setBallot: answer };
  });
  await page.goto('/poll/0123456789abcdef');
  await page.getByRole('button', { name: new RegExp(`^Vote for ${GAMES[1].name} `) }).click();
  await page.getByRole('dialog', { name: "Who's voting?" }).getByRole('button', { name: 'Vote' }).click();
  await expect(page.getByRole('button', { name: 'Voting as Anonymous. Change name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voted by Mrs. Peacock, Professor Plum' })).toBeVisible();
  expect(sent).toBe('');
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
  await page.clock.install({ time: CLOCK_START });
  await page.goto('/first/poetry-for-neanderthals');
  await expect(page.getByRole('link', { name: 'Rulebook, p.1' })).toBeVisible();

  // The wheel: the first player with Math.random pinned to 0, after its shortest spin, 8 seconds.
  await page.getByRole('button', { name: 'Spin' }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.clock.runFor(8_000);
  await expect(page.getByRole('status')).toHaveText('Player 1 goes first');

  // The cards: the first card is the 1st.
  await page.getByRole('button', { name: /Way to pick/ }).click();
  await page.getByRole('button', { name: 'Cards' }).click();
  await page.getByRole('button', { name: 'Card 1, face down' }).click();
  await expect(page.getByRole('status')).toHaveText('Player 1 goes first');

  // Fingers: all four players' touches held still pick one.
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
  // A step that lets the table choose opens the picker, which has its own full page.
  await openSetup(page);
  await page.getByRole('button', { name: 'Pick a player' }).click();
  await page.getByRole('link', { name: 'Open the full Pick a player page' }).click();
  await expect(page).toHaveURL(/\/first\/poetry-for-neanderthals$/);
  await expect(page.getByRole('link', { name: 'Rulebook, p.1' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start the timer' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Spin' }).click();
  await expect(page.getByRole('status')).toHaveText('Player 1 goes first', { timeout: 10_000 });
  await page.getByRole('link', { name: 'Start the timer' }).click();
  await expect(page).toHaveURL(/\/timer\/poetry-for-neanderthals$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Table Timer' })).toBeVisible();
});

test('Pick a player opens under its setup step, hands over to the Timer tab, and Back returns to it open', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto('/rules/poetry-for-neanderthals');
  await openSetup(page);
  const words = page.getByRole('button', { name: 'Pick a player' });
  await words.tap();
  await expect(page.getByRole('button', { name: 'Make the Rule Helper shorter' })).toBeVisible();
  const picker = page.getByRole('region', { name: 'Pick a player' });
  await picker.getByRole('link', { name: 'Open the full Pick a player page' }).tap();
  await expect(page).toHaveURL(/\/first\/poetry-for-neanderthals$/);
  await page.goBack();
  await expect(words).toHaveAttribute('aria-expanded', 'true');
  await picker.getByRole('button', { name: 'Spin' }).tap();
  await expect(picker.getByRole('status')).toHaveText('Player 1 goes first', { timeout: 10_000 });
  await picker.getByRole('button', { name: 'Start the timer' }).tap();
  await expect(page).toHaveURL(/\/rules\/poetry-for-neanderthals$/);
  await expect(
    page.getByRole('region', { name: 'Rule Helper' }).getByRole('button', { name: 'Timer' }),
  ).toHaveAttribute('aria-pressed', 'true');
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
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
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
  expect(third.y).toBe(first.y);
  expect(fourth.y).toBeGreaterThan(first.y);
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

test("Dominion's first game: New players get the Recommended Kingdom cards picked, and keep a swap", async ({
  page,
}) => {
  await page.goto('/rules/dominion?p=3');
  await openSetup(page, true);
  await page.getByRole('button', { name: 'Use these cards' }).tap();
  const panel = page.getByRole('dialog', { name: 'Recommended Kingdom cards' });
  const count = panel.getByRole('button', { name: 'Show only chosen cards' });
  await expect(count).toContainText('10 of 10');
  await panel.getByRole('group', { name: 'Cards' }).getByRole('button', { name: /^Moat/ }).tap();
  await panel.getByRole('button', { name: 'Done' }).tap();
  await page.reload();
  await openSetup(page, true);
  // Experienced keeps a list of its own, so nothing is picked there yet.
  await page.getByRole('button', { name: 'Experienced' }).tap();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).tap();
  await expect(page.getByRole('dialog', { name: 'Kingdom cards', exact: true })).toContainText('0 of 10');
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
  const body = JSON.parse(stored.cards[0].body) as { turnSeconds: number; starter?: unknown };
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

test("Azul's small wall grows large when tapped on a phone, and goes back", async ({ page }) => {
  await saveAzul(page, 4);
  await page.goto('/score/azul');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const small = page.getByRole('button', { name: 'Enlarge Ana’s wall after round 4' });
  await takesTaps44([small]);
  await small.tap();
  const zoom = page.getByRole('dialog', { name: 'Ana, round 4' });
  await expect(zoom.getByRole('img', { name: 'Ana, round 4: the wall' })).toBeVisible();
  await zoom.getByRole('button', { name: 'Close' }).tap();
  await expect(zoom).toHaveCount(0);
  // The round's name still opens how it scores.
  await page.getByRole('button', { name: 'Round 4, how it scores' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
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

// A poll's pop-up grows out of its row like the list's (#862).
test("a poll's row grows out and goes back", async ({ page }) => {
  await watchCovers(page);
  await stubOperation(page, 'Poll', () => ({ poll: pollAnswer() }));
  await page.goto('/poll/0123456789abcdef');
  await expectCover(page, 'open', () =>
    page.getByRole('button', { name: `More about ${GAMES[0].name}`, exact: true }).dispatchEvent('click'),
  );
  await expectCover(page, 'shut', () => page.getByRole('dialog').getByRole('button', { name: 'Close' }).click());
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('who goes first fits the screen, so dragging it moves nothing', async ({ page }) => {
  // The rule wrapped to three lines, as some fonts set it: the tallest it has been seen.
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '[data-rule] b { letter-spacing: 1.5px }';
      document.head.append(style);
    });
  });
  for (const [path, height] of [
    ['/first', 659],
    ['/first', 874],
    ['/first/poetry-for-neanderthals', 874],
    ['/first/poetry-for-neanderthals', 695],
  ] as const) {
    await page.setViewportSize({ width: 402, height });
    await page.goto(path);
    await expect(page.getByRole('button', { name: 'Spin' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
  }
});

test('a piece’s picture opens over the card review sheet, from its underlined word', async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  const lines = [{ ...SETUP_FACTS.lines[0], text: ['Put the robber on the desert.'] }];
  await stubOperation(page, 'GameCards', () => ({ gameCards: [owned('setup', { ...SETUP_FACTS, lines }, 'draft')] }));
  await page.goto('/?v=grid&q=catan');
  await page.getByRole('button', { name: 'Edit Catan' }).click();
  await page
    .getByRole('dialog', { name: 'Edit Catan' })
    .getByRole('button', { name: /Review the cards for Catan/ })
    .click();
  const review = page.getByRole('dialog', { name: 'Review cards for Catan' });
  await review.getByRole('button', { name: /^Setup/ }).click();
  await review.getByRole('button', { name: 'robber, show its picture' }).tap();
  // A trial tap fails on a pop-up the sheet covers.
  await page.getByRole('dialog', { name: 'robber' }).tap({ trial: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'robber' })).toBeHidden();
  await expect(review).toBeVisible();
});

test('a rule’s timer, the Timer tab and the tab’s label show one countdown, and the red screen covers any tab', async ({
  page,
}) => {
  // Quest's setup card, with a turn length and a step that names a timer.
  const timed = { ...SETUP, turnSeconds: 60, lines: [{ ...SETUP.lines[0], text: ['Set out the timer.'] }] };
  await stubOperation(page, 'Games', () => withCards(['setup', timed]));
  await page.clock.install();
  await page.goto(`/rules/${QUEST}`);
  await openSetup(page, true);
  const helper = page.getByRole('region', { name: 'Rule Helper' });
  await helper.getByRole('button', { name: 'timer', exact: true }).tap();
  await helper.getByRole('button', { name: 'Start', exact: true }).tap();
  await page.clock.runFor(4_000);
  await expect(helper.getByRole('timer', { name: 'Time left' })).toHaveText('0:56');
  await helper.getByRole('button', { name: 'Open the Timer tab' }).tap();
  await expect(helper.getByRole('button', { name: 'Timer, 0:56' })).toBeVisible();
  await expect(helper.getByRole('timer', { name: '0:56' })).toBeVisible();
  await helper.getByRole('button', { name: 'Setup', exact: true }).tap();
  await page.clock.runFor(60_000);
  const up = page.getByRole('alertdialog', { name: "Time's up" });
  await expect(up).toBeVisible();
  await up.getByRole('button', { name: /Reset/ }).tap();
  await expect(helper.getByRole('button', { name: 'Timer', exact: true })).toBeVisible();
});

test('the calculator opens in Game end at full height, and the full page keeps the names and comes back to it', async ({
  page,
}) => {
  await page.goto('/rules/taboo');
  await openGameEnd(page);
  const card = page.getByRole('region', { name: 'Calculator' });
  await card.getByRole('button', { name: 'Calculator', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Make the Rule Helper shorter' })).toBeVisible();
  await card.getByRole('textbox', { name: /Team 1/ }).fill('Owls');
  await card.getByRole('link', { name: 'Open the full score page' }).tap();
  await expect(page).toHaveURL(/\/score\/taboo$/);
  await expect(page.getByRole('textbox', { name: /Team 1/ })).toHaveValue('Owls');
  await page.getByRole('link', { name: /← Taboo/ }).tap();
  await expect(card.getByRole('textbox', { name: /Team 1/ })).toHaveValue('Owls');
});

test('a square picked in the helper’s score sheet stays above its number keys', async ({ page }) => {
  await page.goto('/rules/7-wonders');
  await openGameEnd(page);
  const card = page.getByRole('region', { name: 'Calculator' });
  await card.getByRole('button', { name: 'Calculator', exact: true }).tap();
  await card.getByRole('button', { name: 'Start', exact: true }).tap();
  const squares = card.getByRole('table').getByRole('button', { name: /, Player 1/ });
  const count = await squares.count();
  // Start opens the first square. Next walks down the column; each square it opens holds focus.
  const keys = page.getByTestId('score-keys');
  for (let i = 0; i < count; i++) {
    await expect
      .poll(() =>
        keys.evaluate((k) => {
          const square = document.activeElement!.getBoundingClientRect();
          const tab = document.activeElement!.closest('[data-helper-panel]')!.getBoundingClientRect();
          return square.top >= tab.top && square.bottom <= k.getBoundingClientRect().top;
        }),
      )
      .toBe(true);
    await keys.getByRole('button', { name: /^(Next|Done)$/ }).tap();
  }
});
