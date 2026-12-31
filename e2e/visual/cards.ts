// The owner’s cards: her edit sheet, the review sheet and what they draw (#517).
import type { Page } from '@playwright/test';
import {
  allParts,
  SHEET,
  SCORING_QUOTES,
  SCORING_LONG,
  owned,
  LONG_MARK,
  SCOREBOARD,
  SETUP_FACTS,
  withCards,
  SETUP,
  SCORING,
  QUEST,
  CUSTOM,
  TEAMS,
  NONE,
  HOWTO,
  HOWTO_LAID_OUT,
} from '../cards';
import { answer, fillingIn, settle, firstPageDrawn, type Scenario } from './kit';
import { fill, totals, showResults } from '../scoreSheet';
import { expect, openRuleHelper, stubOperation, refusal, openGameEnd } from '../fixtures';

/** The owner's edit sheet on Lost Cities with cards `parts` (#517), Setup and score row in view. */
async function cardsEdit(page: Page, parts: ReturnType<typeof allParts>) {
  await answer(page, 'GameCards', { gameCards: parts });
  const sheet = await fillingIn(page);
  await expect(sheet.getByText('Setup and score')).toBeVisible();
  await sheet.getByText('Setup and score').scrollIntoViewIfNeeded();
  return sheet;
}

/** The review sheet over it, with the part named `open` ('Setup', 'Scoring Rules', ...) opened. */
async function cardsReview(page: Page, calculator: unknown, open: string) {
  const sheet = await cardsEdit(page, allParts(calculator, 'draft'));
  await sheet.getByRole('button', { name: /Review the cards for Lost Cities/ }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await expect(review).toBeVisible();
  // The part's own heading button: the first whose words begin with `open` (Approve and Discard begin otherwise).
  for (const button of await review.getByRole('button').all()) {
    if ((await button.innerText()).trim().startsWith(open)) {
      await button.click();
      break;
    }
  }
  await settle(page);
}

/** The review sheet's sample score sheet with its keys open, which sit under it in the pop-up. */
async function cardsReviewSheetPad(page: Page) {
  await cardsReview(page, SHEET, 'Score Calculator');
  const preview = page.getByRole('group', { name: 'Live preview' });
  await preview.getByRole('button', { name: 'Start' }).click();
  await preview.getByTestId('score-keys').scrollIntoViewIfNeeded();
  await settle(page);
}

/** The review sheet: a rule citing four quotes, two of them folded (#594), then one marked too long (#696). */
async function cardsReviewQuotes(page: Page) {
  const rules = [
    SCORING_QUOTES.rules[0],
    { ...SCORING_LONG.rules[0], id: 'r2' },
    { ...SCORING_QUOTES.rules[1], id: 'r3' },
  ];
  const scoring = { ...owned('scoring', { rules }, 'draft'), tooLong: [{ ...LONG_MARK[0], line: 'r2' }] };
  const parts = allParts(SCOREBOARD, 'draft').map((c) => (c.kind === 'scoring' ? scoring : c));
  const sheet = await cardsEdit(page, parts);
  await sheet.getByRole('button', { name: /Review the cards for Lost Cities/ }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: /^Scoring Rules/ }).click();
  await expect(review.getByText('2 more quotes')).toBeVisible();
  await expect(review.getByText(LONG_MARK[0].note)).toBeVisible();
  await settle(page);
}

/** The review sheet's Setup with its facts about who starts and timing, read or `editing` (#575). */
async function cardsReviewSetup(page: Page, editing: boolean) {
  const parts = allParts(SHEET, 'draft').map((c) => (c.kind === 'setup' ? owned('setup', SETUP_FACTS, 'draft') : c));
  const sheet = await cardsEdit(page, parts);
  await sheet.getByRole('button', { name: /Review the cards for Lost Cities/ }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await review.getByRole('button', { name: /^Setup/ }).click();
  const facts = review.getByRole('region', { name: 'Start and timer' });
  await expect(facts).toBeVisible();
  if (editing) await review.getByRole('button', { name: 'Edit setup' }).click();
  await facts.scrollIntoViewIfNeeded();
  await settle(page);
}

/** The shelf game only its approved cards draw (#517), its Score Calculator `calculator`. */
async function cardsScore(page: Page, calculator: unknown) {
  await answer(page, 'Games', withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', calculator]));
  await page.goto(`/score/${QUEST}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true })).toBeVisible();
}

/** The game's rules page with its Rule Helper open, the cards `parts` drawn (#426). */
async function helperOpen(page: Page, ...parts: Parameters<typeof withCards>) {
  await answer(page, 'Games', withCards(...parts));
  await page.goto(`/rules/${QUEST}`);
  // A setup card that asks for a count opens the helper by itself: open it only when it is shut.
  await openRuleHelper(page);
  // Off the button that was just clicked, so the shot has no hover tint.
  await page.mouse.move(0, 0);
  // Open: the column has its close button, the dock its handle.
  await expect(
    page.getByRole('button', { name: /^(Close Rule Helper|Make the Rule Helper (taller|shorter))$/ }),
  ).toBeVisible();
  // Wait for the rulebook's first page and font, or shots differ from main's.
  await firstPageDrawn(page);
}

/**
 * Cards (#517): the Setup and score row's four states and the review sheet with a part open.
 * Also each calculator type, and calculators from an approved card.
 */
export const CARDS: Scenario[] = [
  {
    name: 'cards-rules-failed',
    open: async (page) => {
      await stubOperation(page, 'ApprovedCards', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/rules/catan');
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'cards-first-failed',
    open: async (page) => {
      await stubOperation(page, 'ApprovedCards', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/first/catan');
      await page.getByRole('alert').waitFor();
    },
  },
  { name: 'cards-row-none', open: async (page) => void (await cardsEdit(page, [])) },
  { name: 'cards-row-draft', open: async (page) => void (await cardsEdit(page, allParts(SHEET, 'draft'))) },
  { name: 'cards-row-approved', open: async (page) => void (await cardsEdit(page, allParts(SHEET, 'approved'))) },
  { name: 'cards-row-custom', open: async (page) => void (await cardsEdit(page, allParts(CUSTOM, 'approved'))) },
  { name: 'cards-review-scoreboard', open: (page) => cardsReview(page, SCOREBOARD, 'Score Calculator') },
  { name: 'cards-review-sheet-pad', open: cardsReviewSheetPad },
  { name: 'cards-review-quotes', open: (page) => cardsReviewQuotes(page) },
  { name: 'cards-review-setup', open: (page) => cardsReviewSetup(page, false) },
  { name: 'cards-review-setup-edit', open: (page) => cardsReviewSetup(page, true) },
  { name: 'cards-review-teams', open: (page) => cardsReview(page, TEAMS, 'Score Calculator') },
  { name: 'cards-review-none', open: (page) => cardsReview(page, NONE, 'Score Calculator') },
  { name: 'cards-review-custom', open: (page) => cardsReview(page, CUSTOM, 'Score Calculator') },
  {
    name: 'cards-rules-quotes',
    open: async (page) => {
      await answer(page, 'Games', withCards(['scoring', SCORING_QUOTES]));
      await page.goto(`/rules/${QUEST}`);
      await openGameEnd(page);
      await settle(page);
    },
  },
  {
    name: 'cards-scoreboard-setup',
    open: async (page) => {
      await cardsScore(page, SCOREBOARD);
      await page.getByRole('button', { name: 'Scoring Rules' }).click();
    },
  },
  {
    name: 'cards-scoreboard-play',
    open: async (page) => {
      await cardsScore(page, SCOREBOARD);
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('spinbutton', { name: 'Player 1' }).fill('30');
      await page.getByRole('spinbutton', { name: 'Player 2' }).fill('20');
      await page.getByRole('button', { name: 'Add round 1' }).click();
      await expect(page.getByRole('table')).toBeVisible();
    },
  },
  {
    name: 'cards-sheet-enter',
    open: async (page) => {
      await cardsScore(page, SHEET);
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, 'Eggs', '4');
      await fill(page, 'Unused food', '5');
      await expect(totals(page)).toHaveText(['6', '0']);
    },
  },
  {
    name: 'cards-sheet-results',
    open: async (page) => {
      await cardsScore(page, SHEET);
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, 'Eggs', '4');
      await showResults(page);
      await expect(page.getByText('Player 1 wins.')).toBeVisible();
    },
  },
  { name: 'cards-teams', open: (page) => cardsScore(page, TEAMS) },
  {
    // Every step ticked: the steps fold into Setup done, with a check on the tab.
    name: 'helper-setup-done',
    open: async (page) => {
      await helperOpen(page, ['setup', SETUP], ['howto', HOWTO]);
      await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '3', exact: true }).click();
      for (const box of await page
        .getByRole('region', { name: /^Setup for / })
        .getByRole('checkbox')
        .all())
        await box.click();
      await expect(page.getByRole('group', { name: 'Setup done' })).toBeVisible();
    },
  },
  {
    name: 'helper-howto-laid-out',
    open: (page) => helperOpen(page, ['setup', SETUP], ['howto', HOWTO_LAID_OUT]),
  },
];
