import type { Page } from '@playwright/test';
import { present } from '../shared/must.ts';
import {
  test,
  expect,
  nextOperation,
  openGameEnd,
  openRuleHelper,
  openSetup,
  refusal,
  stubOperation,
} from './fixtures';
import { fill, showResults, square, totals } from './scoreSheet';
import { movedAnswer } from './games';
import {
  CATEGORIES,
  CUSTOM,
  HANDS,
  HEARTS,
  HELD,
  HOWTO,
  HOWTO_LAID_OUT,
  NONE,
  SCOREBOARD,
  SCORING,
  LONG_MARK,
  SCORING_LAID_OUT,
  SCORING_LONG,
  SCORING_QUOTES,
  GAMES_ACROSS,
  GAMES_TWICE,
  SCORING_SIX,
  SETUP_SIX,
  HOWTO_SIX,
  SETUP,
  SETUP_LAID_OUT,
  SHEET,
  TEAMS,
  owned,
  allParts,
  QUEST,
  withCards,
} from './cards';

// Game cards (#517): the edit sheet's Setup and score row and review's Approve and Discard.
// Also a game drawn only from approved cards. API stubbed; no paid Generate.

const GAME = 'Lost Cities';
const ID = 'lost-cities';
const SHELF = movedAnswer(ID, { status: 'OWNED', group: 'strat' });

const sheet = (page: Page) => page.getByRole('dialog', { name: `Edit ${GAME}` });
const review = (page: Page) => page.getByRole('dialog', { name: `Review cards for ${GAME}` });
const row = (page: Page) =>
  sheet(page)
    .getByRole('status')
    .filter({ hasText: /Not drafted|Draft ready|Approved|\d of 4 approved/ });

/** Owner sheet on Lost Cities; `stored` is read live so saves show. */
async function open(page: Page, stored: { cards: ReturnType<typeof owned>[] }) {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () => SHELF);
  await stubOperation(page, 'GameCards', () => ({ gameCards: stored.cards }));
  await page.goto('/?v=grid&q=lost%20cities');
  await page.getByRole('button', { name: `Edit ${GAME}` }).click();
  await expect(sheet(page)).toBeVisible();
}

test('Setup and score, nothing drafted: it says so and nothing runs until Generate is tapped', async ({ page }) => {
  const asked: string[] = [];
  await stubOperation(page, 'GenerateGameCards', () => {
    asked.push('generate');
    return refusal(500, 'INTERNAL', 'must not run');
  });
  await open(page, { cards: [] });
  await expect(row(page)).toHaveText('Not drafted');
  await expect(sheet(page).getByRole('button', { name: 'Generate setup and score' })).toBeEnabled();
  expect(asked).toEqual([]);
});

test('Generate drafts the cards, opens the review sheet, and the row then says a draft is ready', async ({ page }) => {
  const stored = { cards: [] as ReturnType<typeof owned>[] };
  await open(page, stored);
  await stubOperation(page, 'GenerateGameCards', () => {
    stored.cards = allParts(SHEET, 'draft');
    return {
      generateGameCards: {
        cards: stored.cards,
        kept: [],
        notStored: [],
        unsourced: [{ kind: 'scoring', text: 'Bonus for a long road', reason: 'quote not on page 5' }],
      },
    };
  });
  const generating = nextOperation(page, 'GenerateGameCards');
  await sheet(page).getByRole('button', { name: 'Generate setup and score' }).click();
  expect(await generating).toEqual({ id: ID, kinds: null, part: '' });
  // The drafts are the review sheet's, folded to a name and one line each.
  await expect(review(page)).toBeVisible();
  await expect(review(page).getByRole('button', { name: /^Setup/ })).toContainText('Draft: 3 steps');
  await expect(review(page).getByRole('button', { name: /^Scoring Rules/ })).toContainText(
    'Draft: 2 rules, 1 quote not found',
  );
  await expect(review(page).getByRole('button', { name: /^Score Calculator/ })).toContainText('Score sheet');
  await review(page)
    .getByRole('button', { name: /^Scoring Rules/ })
    .click();
  await expect(review(page).getByText('Left out, quote not found on its page: Bonus for a long road')).toBeVisible();
  await review(page).getByRole('button', { name: 'Close' }).click();
  await expect(review(page)).toBeHidden();
  await expect(row(page)).toContainText('Draft ready to review');
  await expect(sheet(page).getByRole('button', { name: 'Regenerate setup and score' })).toBeVisible();
});

test('Generate says in the API words why it could not, and the row stays as it was', async ({ page }) => {
  await open(page, { cards: [] });
  await stubOperation(page, 'GenerateGameCards', () =>
    refusal(409, 'NO_SOURCES', 'Lost Cities has no rulebook text to draft from.'),
  );
  await sheet(page).getByRole('button', { name: 'Generate setup and score' }).click();
  await expect(sheet(page).getByText('Lost Cities has no rulebook text to draft from.')).toBeVisible();
  await expect(row(page)).toHaveText('Not drafted');
});

test('the review sheet approves one part on its own, then the rest with Approve all', async ({ page }) => {
  const stored = { cards: allParts(SCOREBOARD, 'draft') };
  await open(page, stored);
  await stubOperation(page, 'SaveGameCard', ({ kind, body, approve }) => {
    const saved = owned(kind as 'setup', JSON.parse(String(body)), approve ? 'approved' : 'draft');
    stored.cards = stored.cards.map((c) => (c.kind === kind ? saved : c));
    return { saveGameCard: saved };
  });
  await expect(row(page)).toContainText('Draft ready to review');
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await expect(review(page)).toBeVisible();

  // Each part is folded until its chevron is tapped.
  const scoring = review(page).getByRole('button', { name: /^Scoring Rules/ });
  await expect(scoring).toHaveAttribute('aria-expanded', 'false');
  await scoring.click();
  await expect(scoring).toHaveAttribute('aria-expanded', 'true');
  await expect(review(page).getByText('Hold a continent: 3 points a turn')).toBeVisible();
  await expect(review(page).getByText('p.5')).toBeVisible();
  const saving = nextOperation(page, 'SaveGameCard');
  await review(page).getByRole('button', { name: 'Approve rules' }).click();
  expect(await saving).toMatchObject({ id: ID, kind: 'scoring', approve: true });
  await expect(review(page).getByRole('button', { name: /^Scoring Rules/ })).toContainText('Approved: 2 rules');
  await expect(review(page).getByRole('button', { name: 'Approve rules' })).toHaveCount(0);
  // The rest are still drafts, so the page still says so.

  await review(page).getByRole('button', { name: 'Approve all' }).click();
  await expect(review(page).getByRole('button', { name: 'Approve all' })).toBeDisabled();
  await expect.poll(() => stored.cards.map((c) => c.status)).toEqual(['approved', 'approved', 'approved', 'approved']);
  await review(page).getByRole('button', { name: 'Close' }).click();
  await expect(row(page)).toContainText('Approved');
  // Every part is approved, so nothing is left to draft: no pill, and the row's tap still reviews.
  await expect(sheet(page).getByRole('button', { name: /generate setup and score/i })).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: /Review the cards for/ })).toBeVisible();
});

test('a rule that is too long is marked, and shortening it with the pencil clears the mark', async ({ page }) => {
  const long = { ...owned('scoring', SCORING_LONG, 'draft'), tooLong: LONG_MARK };
  const stored = { cards: allParts(SCOREBOARD, 'draft').map((c) => (c.kind === 'scoring' ? long : c)) };
  await open(page, stored);
  await stubOperation(page, 'SaveGameCard', ({ kind, body, approve }) => {
    const saved = owned(kind as 'setup', JSON.parse(String(body)), approve ? 'approved' : 'draft');
    stored.cards = stored.cards.map((c) => (c.kind === kind ? saved : c));
    return { saveGameCard: saved };
  });
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  const scoring = review(page).getByRole('button', { name: /^Scoring Rules/ });
  await expect(scoring).toContainText('Draft: 2 rules, 1 too long');
  await scoring.click();
  const mark = review(page).getByText(LONG_MARK[0].note);
  await expect(mark).toBeVisible();
  await review(page).getByRole('button', { name: 'Edit rules' }).click();
  await review(page)
    .getByRole('textbox', { name: 'Rule 1' })
    .fill('Take an army for every three territories you hold.');
  await review(page).getByRole('button', { name: 'Save' }).click();
  await expect(mark).toHaveCount(0);
  await expect(scoring).toContainText('Draft: 2 rules');
  await expect(scoring).not.toContainText('too long');
});

test('the review sheet edits the rules: change one, add one, drag them into order, and Done saves the draft', async ({
  page,
}) => {
  const stored = { cards: allParts(SCOREBOARD, 'draft') };
  await open(page, stored);
  await stubOperation(page, 'SaveGameCard', ({ kind, body, approve }) => {
    const saved = owned(kind as 'setup', JSON.parse(String(body)), approve ? 'approved' : 'draft');
    stored.cards = stored.cards.map((c) => (c.kind === kind ? saved : c));
    return { saveGameCard: saved };
  });
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await review(page)
    .getByRole('button', { name: /^Scoring Rules/ })
    .click();
  await review(page).getByRole('button', { name: 'Edit rules' }).click();
  await expect(review(page).getByRole('textbox', { name: 'Rule 1' })).toBeVisible();

  await review(page).getByRole('textbox', { name: 'Rule 1' }).fill('Hold a continent: **4** points a turn');
  await review(page).getByRole('button', { name: 'Add rule' }).click();
  await expect(review(page).getByRole('textbox', { name: 'Rule 3' })).toBeFocused();
  await page.keyboard.type('A fort is worth **1** point.');

  // Drag the new rule, by its handle, above the first.
  const from = (await review(page).getByRole('button', { name: 'Move Rule 3' }).boundingBox())!;
  const to = (await review(page).getByRole('textbox', { name: 'Rule 1' }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y - 4, { steps: 8 });
  await page.mouse.up();
  await expect(review(page).getByRole('textbox', { name: 'Rule 1' })).toHaveValue('A fort is worth **1** point.');

  const saving = nextOperation(page, 'SaveGameCard');
  await review(page).getByRole('button', { name: 'Save' }).click();
  expect(await saving).toMatchObject({ id: ID, kind: 'scoring', approve: false });
  const { rules } = JSON.parse(stored.cards[1].body) as {
    rules: { text: string; sources: unknown[] }[];
  };
  expect(rules.map((r) => r.text)).toEqual([
    'A fort is worth **1** point.',
    'Hold a continent: **4** points a turn',
    'The game ends when a player holds every territory',
  ]);
  expect(rules[0].sources).toEqual([]);
  await expect(review(page).getByText('Saved Scoring Rules.')).toBeVisible();
  // The rule the owner wrote has no page chip; the ones from the rulebook keep theirs.
  await expect(review(page).getByText('A fort is worth 1 point.')).toBeVisible();
  await expect(review(page).getByText('p.5')).toHaveCount(1);
});

test('the review sheet says why when Approve is refused, and keeps the part a draft', async ({ page }) => {
  await open(page, { cards: allParts(SCOREBOARD, 'draft') });
  await stubOperation(page, 'SaveGameCard', () =>
    refusal(409, 'NEEDS_KINGDOM', 'Not approved: this card would drop the Choose Kingdom cards button.'),
  );
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await review(page)
    .getByRole('button', { name: /^Setup/ })
    .click();
  await review(page).getByRole('button', { name: 'Approve setup' }).click();
  await expect(
    review(page).getByText('Not approved: this card would drop the Choose Kingdom cards button.'),
  ).toBeVisible();
  await expect(review(page).getByRole('button', { name: 'Approve setup' })).toBeVisible();
});

test('a rule citing four quotes shows the second beside it and folds the other two', async ({ page }) => {
  const stored = { cards: [owned('scoring', SCORING_QUOTES, 'draft')] };
  await open(page, stored);
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await review(page)
    .getByRole('button', { name: /^Scoring Rules/ })
    .click();
  const rule = review(page).getByRole('listitem').first();
  await expect(rule.getByText('A continent is held when you own every territory in it.')).toBeVisible();
  const folded = rule.getByText('2 more quotes');
  await expect(rule.getByText('Points are counted at the start of your turn.')).toBeHidden();
  await folded.click();
  await expect(rule.getByText('Points are counted at the start of your turn.')).toBeVisible();
  await expect(rule.getByText('p.8')).toBeVisible();
});

test('a rule citing several quotes has one page chip for each page on its rules page', async ({ page }) => {
  await stubOperation(page, 'Games', () => withCards(['scoring', SCORING_QUOTES]));
  await page.goto(`/rules/${QUEST}`);
  await openGameEnd(page);
  const rule = page.getByRole('region', { name: 'Scoring rules' }).getByRole('listitem').first();
  // Four sources, two of them on page 5.
  await expect(rule.getByRole('link')).toHaveText(['Base game, p.5', 'Base game, p.7', 'Base game, p.8']);
});

test('Discard drops one part, and Discard all the rest, which closes the sheet to Not drafted', async ({ page }) => {
  const stored = { cards: allParts(SCOREBOARD, 'draft') };
  await open(page, stored);
  await stubOperation(page, 'DiscardGameCard', ({ kind }) => {
    stored.cards = stored.cards.filter((c) => c.kind !== kind);
    return { discardGameCard: true };
  });
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await review(page)
    .getByRole('button', { name: /^Setup/ })
    .click();
  const discarding = nextOperation(page, 'DiscardGameCard');
  await review(page).getByRole('button', { name: 'Discard setup' }).click();
  expect(await discarding).toEqual({ id: ID, kind: 'setup', part: '' });
  await expect(review(page).getByRole('button', { name: /^Setup/ })).toContainText('Not written');
  await expect(review(page).getByRole('button', { name: /^Setup/ })).toBeDisabled();

  await review(page).getByRole('button', { name: 'Discard all' }).click();
  // The sheet stays open, each part with its own Generate; closing it leaves the row at Not drafted.
  await expect(review(page).getByRole('button', { name: 'Generate Scoring Rules' })).toBeVisible();
  await review(page).getByRole('button', { name: 'Close' }).click();
  await expect(review(page)).toBeHidden();
  await expect(row(page)).toHaveText('Not drafted');
  await expect(sheet(page).getByRole('button', { name: 'Generate setup and score' })).toBeVisible();
});

test('approved: the row says Approved with no Generate; a missing part is asked for alone and the approved ones kept', async ({
  page,
}) => {
  const stored = { cards: allParts(SCOREBOARD, 'approved') };
  await open(page, stored);
  await expect(row(page)).toContainText('Approved');
  await expect(sheet(page).getByRole('button', { name: /generate setup and score/i })).toHaveCount(0);
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await expect(review(page).getByRole('button', { name: 'Approve all' })).toBeDisabled();
  await review(page).getByRole('button', { name: 'Close' }).click();
  await expect(review(page)).toBeHidden();

  // The calculator is gone (discarded elsewhere): Generate, never Regenerate, asks for it alone.
  stored.cards = stored.cards.filter((c) => c.kind !== 'calculator');
  await page.reload();
  await page.getByRole('button', { name: `Edit ${GAME}` }).click();
  // Parts are written, so the row says Review; the missing one is generated from its own row in the sheet.
  await expect(sheet(page).getByRole('button', { name: /generate setup and score/i })).toHaveCount(0);
  await stubOperation(page, 'GenerateGameCards', () => ({
    generateGameCards: { cards: stored.cards, kept: ['setup', 'scoring'], notStored: [], unsourced: [] },
  }));
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await expect(review(page).getByRole('button', { name: /^Regenerate/ })).toHaveCount(0);
  const again = nextOperation(page, 'GenerateGameCards');
  await review(page).getByRole('button', { name: 'Generate Score Calculator' }).click();
  expect(await again).toEqual({ id: ID, kinds: ['calculator'], part: '' });
  await review(page).getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page).getByText('Kept the approved setup, scoring.')).toBeVisible();
});

test('Discard of an approved part asks first, and keeps it on No', async ({ page }) => {
  const stored = { cards: allParts(SCOREBOARD, 'approved') };
  await open(page, stored);
  await stubOperation(page, 'DiscardGameCard', ({ kind }) => {
    stored.cards = stored.cards.filter((c) => c.kind !== kind);
    return { discardGameCard: true };
  });
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await review(page)
    .getByRole('button', { name: /^Setup/ })
    .click();
  await review(page).getByRole('button', { name: 'Discard setup' }).click();
  const ask = page.getByRole('dialog', { name: 'Discard Setup?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toBeHidden();
  expect(stored.cards).toHaveLength(4);
  const discarding = nextOperation(page, 'DiscardGameCard');
  await review(page).getByRole('button', { name: 'Discard setup' }).click();
  await page
    .getByRole('dialog', { name: 'Discard Setup?' })
    .getByRole('button', { name: 'Discard', exact: true })
    .click();
  expect(await discarding).toEqual({ id: ID, kind: 'setup', part: '' });
});

test('a game that needs a custom calculator shows 3 of 4 approved, and the review has the reason and Open issue', async ({
  page,
}) => {
  await open(page, { cards: allParts(CUSTOM, 'approved') });
  await expect(row(page)).toHaveText('3 of 4 approved');
  await expect(sheet(page).getByRole('link', { name: /Open issue/ })).toHaveCount(0);
  // The reason and the prefilled issue are in the review sheet, on its Score Calculator row.
  await sheet(page)
    .getByRole('button', { name: `Review the cards for ${GAME}` })
    .click();
  await review(page)
    .getByRole('button', { name: /^Score Calculator/ })
    .click();
  await expect(review(page).getByText(CUSTOM.reason)).toBeVisible();
  const href = (await review(page).getByRole('link', { name: 'Open issue' }).getAttribute('href')) ?? '';
  const url = new URL(href);
  expect(`${url.origin}${url.pathname}`).toBe('https://github.com/jbhirsh/BoardGames/issues/new');
  expect(href).toContain(encodeURIComponent(GAME).replace(/%20/g, '+'));
});

test('the review sheet previews a score calculator of each type the card can choose', async ({ page }) => {
  const stored = { cards: allParts(SCOREBOARD, 'draft') };
  await open(page, stored);
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  const calculator = review(page).getByRole('button', { name: /^Score Calculator/ });
  await calculator.click();
  // The inputs it is given, each from the scoring rules (with its page) or typed in by the players.
  const inputs = review(page).getByRole('list').filter({ hasText: 'Ends at 50' });
  await expect(inputs.getByRole('listitem').filter({ hasText: 'Ends at 50' })).not.toContainText(
    'From the scoring rules',
  );
  await expect(inputs.getByRole('listitem').filter({ hasText: 'The highest total wins' })).toBeVisible();
  await expect(inputs.getByRole('listitem').filter({ hasText: 'Players’ names' })).toContainText(
    'Typed in by the players',
  );
  await expect(calculator).toContainText('Scoreboard');
  await page.reload();

  for (const [card, summary, line, said] of [
    [SHEET, 'Score sheet', 'Unused food', '2 unused food = 1 pt'],
    [TEAMS, 'Two teams', 'A turn lasts 45 seconds', TEAMS.source.quote],
    [NONE, 'No calculator', NONE.why, NONE.why],
  ] as const) {
    stored.cards = allParts(card, 'draft');
    await page.getByRole('button', { name: `Edit ${GAME}` }).click();
    await sheet(page)
      .getByRole('button', { name: /Review the cards for/ })
      .click();
    const part = review(page).getByRole('button', { name: /^Score Calculator/ });
    await expect(part).toContainText(summary);
    await part.click();
    await expect(review(page).getByText(line).first()).toBeVisible();
    await expect(review(page).getByText(said)).toBeVisible();
    // Only a calculator the players can use is previewed live; a game with none says why.
    await expect(review(page).getByRole('group', { name: 'Live preview' })).toHaveCount(card === NONE ? 0 : 1);
    await page.reload();
  }
});

test('the live preview plays the calculator on sample players and never touches the saved game', async ({ page }) => {
  await open(page, { cards: allParts(SCOREBOARD, 'draft') });
  const saved = JSON.stringify({ names: ['Ana', 'Ben'], rounds: [[1, 2]], started: true });
  await page.evaluate((value) => localStorage.setItem('gameroom:score:card:preview', value), saved);
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  await review(page)
    .getByRole('button', { name: /^Score Calculator/ })
    .click();
  const preview = review(page).getByRole('group', { name: 'Live preview' });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Player 1');
  await preview.getByRole('button', { name: 'Start' }).click();
  await preview.getByRole('spinbutton', { name: 'Player 1' }).fill('30');
  await preview.getByRole('spinbutton', { name: 'Player 2' }).fill('20');
  await preview.getByRole('button', { name: 'Add round 1' }).click();
  await expect(preview.getByRole('table')).toBeVisible();
  // The sheet scrolls, so the preview is as tall as its pad needs.
  await expect(preview).toBeInViewport();
  expect(await page.evaluate(() => localStorage.getItem('gameroom:score:card:preview'))).toBe(saved);
  expect(await page.evaluate(() => localStorage.getItem('gameroom:score:card:lost-cities'))).toBeNull();
});

// No card in code and no score pad: pages draw it from approved cards.

test('a game with only approved cards shows its setup card and Scoring Rules, and a Score link to its scoreboard', async ({
  page,
}) => {
  await stubOperation(page, 'Games', () =>
    withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', SCOREBOARD]),
  );
  await page.goto(`/rules/${QUEST}?p=3`);
  await openSetup(page);
  const card = page.getByRole('region', { name: 'Setup for Fixture Quest' });
  // Three players: the steps for everyone, and the one for three.
  await expect(card.getByRole('checkbox', { name: /Each player takes 35 armies/ })).toBeVisible();
  await expect(card.getByRole('checkbox', { name: /Put the board in the middle/ })).toBeVisible();
  await expect(card.getByRole('link', { name: /p\.2/ }).first()).toBeVisible();
  await openGameEnd(page);
  await page.getByRole('link', { name: 'Open the full score page' }).click();
  await expect(page).toHaveURL(/\/score\/fixture-quest$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true })).toBeVisible();
});

test('a setup step with a list ticks from its box and from its words, and keeps its page', async ({ page }) => {
  await stubOperation(page, 'Games', () => withCards(['setup', SETUP_LAID_OUT], ['scoring', SCORING_LAID_OUT]));
  await page.goto(`/rules/${QUEST}?p=3`);
  await openSetup(page);
  const card = page.getByRole('region', { name: 'Setup for Fixture Quest' });
  const box = card.getByRole('checkbox', { name: /^First round\. The first player places: 1 settlement/ });
  await expect(card.getByText('1 road next to it')).toBeVisible();
  await box.click();
  await expect(box).toBeChecked();
  await card.getByText('1 road next to it').click();
  await expect(box).not.toBeChecked();
  await expect(card.getByRole('cell', { name: '35' })).toBeVisible();
  await expect(card.getByRole('link', { name: /p\.2/ })).toHaveCount(2);
  await openGameEnd(page);
  await expect(page.getByRole('columnheader', { name: 'Points' })).toBeVisible();
});

test('a scoreboard card: players and Start, no setup controls, rounds to the target in Scoring Rules, a winner', async ({
  page,
}) => {
  await stubOperation(page, 'Games', () =>
    withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', SCOREBOARD]),
  );
  await page.goto(`/score/${QUEST}`);
  // Nothing the rulebook knows is asked: no target, direction or start to set.
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Players' }).getByRole('textbox')).toHaveCount(2);
  const rules = page.getByRole('region', { name: 'Scoring rules' });
  await rules.getByRole('button', { name: 'Scoring Rules' }).click();
  await expect(rules.getByText('Hold a continent: 3 points a turn')).toBeVisible();
  await expect(rules.getByRole('link', { name: /p\.5/ })).toBeVisible();
  await page.getByLabel('Player 1 name').fill('Ana');
  await page.getByLabel('Player 2 name').fill('Ben');
  await page.getByRole('button', { name: 'Start' }).click();

  await page.getByRole('spinbutton', { name: 'Ana' }).fill('30');
  await page.getByRole('spinbutton', { name: 'Ben' }).fill('20');
  await page.getByRole('button', { name: 'Add round 1' }).click();
  const table = page.getByRole('table');
  const total = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Total' }) });
  await expect(total.getByRole('cell')).toHaveText(['30', '20']);
  await page.getByRole('spinbutton', { name: 'Ana' }).fill('25');
  await page.getByRole('spinbutton', { name: 'Ben' }).fill('0');
  await page.getByRole('button', { name: 'Add round 2' }).click();
  await expect(total.getByRole('cell')).toHaveText(['55', '20']);
  await expect(page.getByText('Ana wins.')).toBeVisible();
  // The game survives a reload.
  await page.reload();
  await expect(page.getByText('Ana wins.')).toBeVisible();
});

test('a score sheet card: a row a category, a rate worked out, and the winner crowned', async ({ page }) => {
  await stubOperation(page, 'Games', () => withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', SHEET]));
  await page.goto(`/score/${QUEST}`);
  await page.getByRole('button', { name: 'Start' }).click();
  await fill(page, 'Eggs', '4');
  // Five unused food at two a point: two points.
  await fill(page, 'Unused food', '5');
  await expect(page.getByRole('group', { name: 'Unused food, Player 1' })).toContainText('5 ÷ 2 × 1 point');
  await expect(square(page, 'Unused food')).toHaveText('2');
  await expect(totals(page)).toHaveText(['6', '0']);
  await showResults(page);
  await expect(page.getByText('Player 1 wins.')).toBeVisible();
});

test('a teams card opens the team calculator, and a none card shows its Scoring Rules on the rules page', async ({
  page,
}) => {
  await stubOperation(page, 'Games', () => withCards(['scoring', SCORING], ['calculator', TEAMS]));
  await page.goto(`/score/${QUEST}`);
  await expect(page.getByLabel('Team 1 name')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();

  // None: no Score link, and the page holds the Scoring Rules, which no pad does.
  await stubOperation(page, 'Games', () => withCards(['scoring', SCORING], ['calculator', NONE]));
  await page.goto(`/rules/${QUEST}`);
  await expect(page.getByRole('link', { name: 'Open the full score page' })).toHaveCount(0);
  await openGameEnd(page);
  await expect(page.getByText('The game ends when a player holds every territory')).toBeVisible();
  // The Scoring Rules start with why no points are kept, rather than a not-found page.
  await expect(page.getByText('No points are kept. You win or lose together.')).toBeVisible();
  await page.goto(`/score/${QUEST}`);
  await expect(page.getByRole('heading', { name: 'No score calculator' })).toHaveCount(0);
  await expect(page.getByText(NONE.why)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Scoring Rules' }).click();
  await expect(page.getByText('The game ends when a player holds every territory')).toBeVisible();
});

test('needs-custom approved: visitors get the Scoring Rules and no calculator', async ({ page }) => {
  await stubOperation(page, 'Games', () => withCards(['scoring', SCORING], ['calculator', CUSTOM]));
  await page.goto(`/rules/${QUEST}`);
  await expect(page.getByRole('link', { name: 'Open the full score page' })).toHaveCount(0);
  await openGameEnd(page);
  await expect(page.getByText(CUSTOM.reason)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open issue' })).toBeVisible();
  // Its score page says the same, not NotFound.
  await page.goto(`/score/${QUEST}`);
  await expect(page.getByRole('heading', { name: 'No score calculator' })).toHaveCount(0);
  await expect(page.getByText(CUSTOM.reason)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open issue' })).toBeVisible();
});

test("the Rule Helper's How to play tab: its count is the Setup card's, a line for four shows only at four, the other tab asks", async ({
  page,
}) => {
  await stubOperation(page, 'Games', () => withCards(['setup', SETUP], ['howto', HOWTO]));
  await page.goto(`/rules/${QUEST}`);
  await openRuleHelper(page);
  const helper = page.getByRole('group', { name: 'Rule Helper' });
  // A Setup card asking for a count opens on Setup; How to play is the next tab.
  await helper.getByRole('button', { name: 'How to play' }).click();
  await expect(helper.getByRole('button', { name: 'How to play' })).toHaveAttribute('aria-pressed', 'true');
  const card = page.getByLabel('How to play', { exact: true });
  // The steps of a turn are numbered, and every line has its page.
  await expect(card.getByRole('region', { name: 'A turn' }).getByRole('listitem')).toHaveCount(2);
  await expect(card.getByRole('link', { name: /p\.2$/ })).toBeVisible();
  // With no count picked the line for four says so; a count picked on the card shows only its lines.
  await expect(card.getByText('For 4 players: With 4 players, play two to a team.')).toBeVisible();
  await card.getByRole('group', { name: 'Players' }).getByRole('button', { name: '3', exact: true }).click();
  await expect(card.getByText(/play two to a team/)).toBeHidden();
  await card.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true }).click();
  await expect(card.getByText('With 4 players, play two to a team.')).toBeVisible();
  // The count carries into the Setup card.
  await openSetup(page);
  await expect(
    page.getByLabel('Setup for Fixture Quest').getByRole('button', { name: '4', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  // Asking the AI is the pill, and the chat opens beside the card.
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await expect(page.getByPlaceholder('Ask a question')).toBeVisible();
  await expect(helper.getByRole('button', { name: 'How to play' })).toBeVisible();
});

test('the How to play card heads its turn by phase and lays out steps and tables', async ({ page }) => {
  await stubOperation(page, 'Games', () => withCards(['setup', SETUP], ['howto', HOWTO_LAID_OUT]));
  await page.goto(`/rules/${QUEST}`);
  await openRuleHelper(page);
  await page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'How to play' }).click();
  const turn = page.getByLabel('How to play', { exact: true }).getByRole('region', { name: 'A turn' });
  await expect(turn.getByRole('heading', { level: 3 })).toHaveText(['Morning', 'Night']);
  await expect(turn.getByRole('listitem').filter({ hasText: 'Draw one card.' }).last()).toHaveText('Draw one card.');
  await expect(turn.getByRole('term')).toHaveText(['Black', 'Red']);
  const forget = page.getByLabel('How to play', { exact: true }).getByRole('region', { name: 'Don’t forget' });
  await expect(forget.getByRole('columnheader')).toHaveText(['Players', 'Cards']);
});

test('a game with no How to play card has no How to play tab, and the chat still opens from its pill', async ({
  page,
}) => {
  await stubOperation(page, 'Games', () => withCards(['setup', SETUP]));
  await page.goto(`/rules/${QUEST}`);
  await openRuleHelper(page);
  const helper = page.getByRole('group', { name: 'Rule Helper' });
  await expect(helper.getByRole('button', { name: 'Setup' })).toBeVisible();
  await expect(helper.getByRole('button', { name: 'How to play' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await expect(page.getByPlaceholder('Ask a question')).toBeVisible();
});

test('a How to play card with no Setup card keeps its own count and its level switch', async ({ page }) => {
  const lines = [
    ...HOWTO.lines,
    {
      id: 'h6',
      section: 'first',
      text: 'Use every optional rule.',
      counts: null,
      level: 'experienced',
      sources: [],
    },
  ];
  await stubOperation(page, 'Games', () => withCards(['howto', { lines }]));
  await page.goto(`/rules/${QUEST}`);
  await page.getByRole('button', { name: 'Rule Helper' }).click();
  const card = page.getByLabel('How to play', { exact: true });
  await expect(card.getByText('Use every optional rule.')).toBeHidden();
  await card.getByRole('button', { name: 'Experienced' }).click();
  await expect(card.getByText('Use every optional rule.')).toBeVisible();
  await card.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true }).click();
  await expect(card.getByText('With 4 players, play two to a team.')).toBeVisible();
});

test('a hearts scoreboard keeps Love Letter’s tokens, a held box moves between players, hands score by the card', async ({
  page,
}) => {
  await stubOperation(page, 'Games', () => withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', HEARTS]));
  await page.goto(`/score/${QUEST}`);
  await page.getByRole('button', { name: 'Start' }).click();
  // Two to four players, so the pad starts with the setup card's fewest: five tokens at two.
  await expect(page.getByRole('group', { name: 'Player 1 has 0 of 5 tokens' })).toBeVisible();
  await page.getByRole('button', { name: 'Set Player 1 to 2 tokens' }).click();
  await expect(page.getByRole('group', { name: 'Player 1 has 2 of 5 tokens' })).toBeVisible();

  await stubOperation(page, 'Games', () => withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', HELD]));
  await page.goto(`/score/${QUEST}`);
  await page.getByRole('button', { name: 'Start' }).click();
  await fill(page, 'Longest Road', '+2');
  await expect(totals(page)).toHaveText(['2', '0']);
  await fill(page, 'Longest Road', '+2', 'Player 2');
  await expect(totals(page)).toHaveText(['0', '2']);

  await stubOperation(page, 'Games', () => withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', HANDS]));
  await page.goto(`/score/${QUEST}`);
  // Named sides and no seats: the two partnerships first.
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Team 2' }).click();
  await page.getByRole('spinbutton', { name: 'Tricks they took' }).fill('2');
  await page.getByRole('button', { name: 'Add hand 1' }).click();
  // Team 2 chose trump and took two: euchred, so Team 1 scores two.
  await expect(page.getByRole('list', { name: 'Standings' }).getByRole('listitem').first()).toContainText('2');

  await stubOperation(page, 'Games', () =>
    withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', CATEGORIES]),
  );
  await page.goto(`/score/${QUEST}`);
  await expect(page.getByRole('textbox')).toHaveCount(3);
});

// A game inside a game keeps its own cards (#575): the pencil opens the shown page's cards.
test('the pencil on a deck’s card opens the cards of the game it shows, not the deck’s', async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'GameCards', () => ({ gameCards: [] }));
  await page.goto('/?v=grid&q=card%20deck');
  // Turn the card, with the arrows over its art, to Euchre.
  await page.getByRole('button', { name: 'Next: Euchre' }).dispatchEvent('click');
  await expect(page.getByRole('button', { name: 'Previous: Card Deck' })).toBeVisible();
  const reading = nextOperation(page, 'GameCards');
  await page.getByRole('button', { name: 'Edit Euchre' }).click();
  expect(await reading).toEqual({ id: 'card-deck', part: 'euchre' });
  // Straight to Euchre's own cards, not Card Deck's edit sheet.
  await expect(page.getByRole('dialog', { name: 'Edit Euchre' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Edit game' })).toHaveCount(0);
});

test('on a grid card the owner’s pencil never covers the art pager’s arrows', async ({ page }) => {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await page.goto('/?v=grid&q=card%20deck');
  const next = page.getByRole('button', { name: 'Next: Euchre' });
  const box = (await next.boundingBox())!;
  // A real click on the arrow's centre, as a mouse does it.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('button', { name: 'Edit Euchre' })).toBeVisible();
});

test('the pop-up has the owner’s pencil, and a visitor sees none', async ({ page }) => {
  await page.goto('/?v=grid');
  await page.getByRole('img', { name: 'Azul box art' }).click();
  const pop = page.getByRole('dialog', { name: 'About Azul' });
  await expect(pop).toBeVisible();
  await expect(pop.getByRole('button', { name: 'Edit Azul' })).toHaveCount(0);
  await pop.getByRole('button', { name: 'Close' }).click();
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await page.goto('/?v=grid');
  await page.getByRole('img', { name: 'Azul box art' }).click();
  await pop.getByRole('button', { name: 'Edit Azul' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit Azul' })).toBeVisible();
});

test('on a phone an unwritten part’s Generate sits at its row’s end, clear of the words', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 681 });
  await open(page, { cards: allParts(SCOREBOARD, 'draft').filter((c) => c.kind !== 'howto') });
  await sheet(page)
    .getByRole('button', { name: /Review the cards for/ })
    .click();
  const row = (await review(page)
    .getByRole('button', { name: /^How to play/ })
    .boundingBox())!;
  const words = (await review(page).getByText('Not written', { exact: true }).boundingBox())!;
  const generate = (await review(page).getByRole('button', { name: 'Generate How to play' }).boundingBox())!;
  expect(generate.x).toBeGreaterThan(words.x + words.width);
  expect(row.x + row.width - (generate.x + generate.width)).toBeCloseTo(16, 0);
  expect(generate.y + generate.height / 2).toBeCloseTo(row.y + row.height / 2, 0);
});

test('a quote cut by a page break has one chip, which marks both halves and brings them on screen', async ({
  page,
}) => {
  // A phone, as this project is a desktop's: the two halves have to fit its screen.
  await page.setViewportSize({ width: 402, height: 874 });
  await stubOperation(page, 'Games', () => GAMES_ACROSS);
  await page.goto(`/rules/${QUEST}`);
  await openSetup(page);
  const chip = page.getByRole('link', { name: /pages 5 to 6/ });
  await expect(chip).toHaveText(/pp\. 5–6/);
  await chip.click();
  await expect(page).toHaveURL(/\?page=5$/);
  // Each half is marked on its page, the page number between them left alone.
  const first = page
    .getByRole('group', { name: 'Page 5 of 6' })
    .getByText('Every mounted knight guards one village', { exact: true });
  const second = page
    .getByRole('group', { name: 'Page 6 of 6' })
    .getByText('and repels barbarian attackers without moving.', { exact: true });
  await expect(first).toHaveClass(/pdf-hit--cited/);
  await expect(second).toHaveClass(/pdf-hit--cited/);
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(second).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(/Highlighted across pages 5 and 6: Every mounted knight/)).toBeAttached();
});

test('two sources on one page share a chip, which marks both', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await stubOperation(page, 'Games', () => GAMES_TWICE);
  await page.goto(`/rules/${QUEST}`);
  await openSetup(page);
  const step = page.getByRole('region', { name: 'Setup for Fixture Quest' }).getByRole('listitem').first();
  await expect(step.getByRole('link')).toHaveCount(1);
  await step.getByRole('link', { name: /p\.5/ }).click();
  await expect(page).toHaveURL(/\?page=5$/);
  const five = page.getByRole('group', { name: /^Page 5 of/ });
  for (const words of [
    'Each of your settlements must connect to at least 1 of your',
    'upgrading one of your settlements.',
  ]) {
    const mark = five.getByText(words, { exact: true });
    await expect(mark).toHaveClass(/pdf-hit--cited/);
    await expect(mark).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByText(/Highlighted 2 passages: Each of your settlements/)).toBeAttached();
});

test('a line citing six places shows two chips and folds the other four, on Setup, How to play and Game end', async ({
  page,
}) => {
  await stubOperation(page, 'Games', () =>
    withCards(['setup', SETUP_SIX], ['scoring', SCORING_SIX], ['howto', HOWTO_SIX]),
  );
  await page.goto(`/rules/${QUEST}`);
  await openSetup(page);
  const step = page.getByRole('region', { name: 'Setup for Fixture Quest' }).getByRole('listitem').first();
  await expect(step.getByRole('link')).toHaveCount(2);
  await expect(step.getByRole('button', { name: '+4' })).toBeVisible();
  await page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'How to play' }).click();
  const how = page.getByLabel('How to play', { exact: true }).getByRole('listitem').first();
  await expect(how.getByRole('link')).toHaveCount(2);
  await expect(how.getByRole('button', { name: '+4' })).toBeVisible();
  // Opened, the chips stack rather than run beside the line, which would squeeze it to a word a row.
  const words = how.getByText('Guard a village.');
  const { width } = present(await words.boundingBox());
  await how.getByRole('button', { name: '+4' }).click();
  await expect(how.getByRole('link')).toHaveCount(6);
  expect(present(await words.boundingBox()).width).toBeGreaterThanOrEqual(width);
  await openGameEnd(page);
  const rule = page.getByRole('region', { name: 'Scoring rules' }).getByRole('listitem').first();
  await expect(rule.getByRole('link')).toHaveCount(2);
  await expect(rule.getByRole('button', { name: '+4' })).toBeVisible();
});
