import type { Page } from '@playwright/test';
import { test, expect, nextOperation, refusal, stubOperation } from './fixtures';
import { LOST_CITIES_REVIEW, movedAnswer } from './games';

// The owner's review of a rulebook the fill-in run found (#391), on Lost
// Cities moved from the wishlist: the box shows it with its first page and
// what Claude checked, Approve and Turn down start the next run, a search that
// found nothing says so, and a review that has gone says so. The API is
// stubbed by operation; the phone's flow is in phone.spec.ts.

const GAME = 'Lost Cities';
const ID = 'lost-cities';
const RUN_URL = 'https://github.com/jbhirsh/BoardGames/actions/runs/101';
const SHELF = movedAnswer(ID, { status: 'OWNED', group: 'strat' });
const PREVIEWED = {
  available: true,
  state: 'SUCCEEDED',
  url: RUN_URL,
  jobs: [
    { name: 'find', state: 'SUCCEEDED', summary: "Found: www.example-publisher.test, the publisher's own site" },
    { name: 'preview', state: 'SUCCEEDED', summary: 'Ready to review: 8 pages from www.example-publisher.test' },
  ],
};
const RUNNING = { available: true, state: 'RUNNING', url: RUN_URL, jobs: [] };

const box = (page: Page) => page.getByRole('region', { name: 'Fill in this game' });
const panel = (page: Page) => page.getByRole('group', { name: `Rulebook found for ${GAME}` });

/** Signed in as the owner, Lost Cities on the shelf with no write-up, its latest run `run`; the card opened. */
async function asOwner(page: Page, run: object, review: object = LOST_CITIES_REVIEW) {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () => SHELF);
  await stubOperation(page, 'WriteUpDraft', () => ({ writeUpDraft: null }));
  await stubOperation(page, 'FillInRun', () => ({ fillInRun: run }));
  await stubOperation(page, 'RulebookReview', () => ({ rulebookReview: review }));
  await page.goto('/?v=grid&q=lost%20cities');
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
}

test('a found rulebook waits in the box with its source, what was checked and its first page', async ({ page }) => {
  await asOwner(page, PREVIEWED);
  await expect(box(page).getByText('A rulebook is waiting for your approval')).toBeVisible();
  await expect(panel(page)).toContainText(
    "The publisher's own site: www.example-publisher.test (Kosmos), 8 pages, 1.2 MB.",
  );
  await expect(panel(page).getByRole('img')).toBeVisible();
  await expect(panel(page).getByRole('list', { name: 'What Claude checked' }).getByRole('listitem')).toHaveCount(4);
  await expect(panel(page).getByRole('link', { name: 'Open the PDF at www.example-publisher.test' })).toHaveAttribute(
    'href',
    LOST_CITIES_REVIEW.url,
  );
});

test('Approve starts the publish run, and the box says it is filling in', async ({ page }) => {
  await asOwner(page, PREVIEWED);
  await stubOperation(page, 'ApproveRulebook', () => ({ approveRulebook: RUNNING }));
  const approving = nextOperation(page, 'ApproveRulebook');
  await panel(page).getByRole('button', { name: 'Approve' }).click();
  expect(await approving).toEqual({ id: ID, hash: LOST_CITIES_REVIEW.hash });
  await expect(panel(page)).toHaveCount(0);
  await expect(box(page).getByText('Filling in…')).toBeVisible();
});

test('Turn down starts the draft run, from the description alone', async ({ page }) => {
  await asOwner(page, PREVIEWED);
  await stubOperation(page, 'TurnDownRulebook', () => ({ turnDownRulebook: RUNNING }));
  const turning = nextOperation(page, 'TurnDownRulebook');
  await panel(page).getByRole('button', { name: 'Turn down' }).click();
  expect(await turning).toEqual({ id: ID, hash: LOST_CITIES_REVIEW.hash });
  await expect(panel(page)).toHaveCount(0);
});

test('a review that has gone is refused in words, with the review left to read', async ({ page }) => {
  await asOwner(page, PREVIEWED);
  const message = "Lost Cities's rulebook review isn't there any more: search again";
  await stubOperation(page, 'ApproveRulebook', () => refusal(409, 'REVIEW_GONE', message));
  await panel(page).getByRole('button', { name: 'Approve' }).click();
  await expect(box(page).getByRole('alert')).toHaveText(message);
  await expect(panel(page).getByRole('button', { name: 'Approve' })).toBeEnabled();
});

test('a search that found nothing right says so, with Fill in to search again', async ({ page }) => {
  await asOwner(page, {
    available: true,
    state: 'SUCCEEDED',
    url: RUN_URL,
    jobs: [
      { name: 'find', state: 'SUCCEEDED', summary: 'Nothing right found: no copy passed its checks.' },
      { name: 'write-up', state: 'SUCCEEDED', summary: 'Drafted: 3 sections' },
    ],
  });
  await expect(box(page).getByText('Nothing right found: no copy passed its checks.')).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await expect(box(page).getByRole('button', { name: 'Fill in' })).toBeEnabled();
});
