import type { Page } from '@playwright/test';
import { test, expect, nextOperation, refusal, stubOperation } from './fixtures';
import { LOST_CITIES_DRAFT, movedAnswer } from './games';

// The owner's Fill in button (#391), on a game moved from the wishlist with
// no write-up: starting the run, a run going when the game is opened, what a
// finished one came to, and the box where GitHub is out of reach. The API is
// stubbed by operation; a phone's flow is in phone.spec.ts.

const GAME = 'Lost Cities';
const ID = 'lost-cities';
const RUN_URL = 'https://github.com/jbhirsh/BoardGames/actions/runs/101';
const SHELF = movedAnswer(ID, { status: 'OWNED', group: 'strat' });

type Run = { available: boolean; state: string; url: string | null; jobs: Array<Record<string, unknown>> };
const NONE: Run = { available: true, state: 'NONE', url: null, jobs: [] };
const RUNNING: Run = { available: true, state: 'RUNNING', url: RUN_URL, jobs: [] };
const ended = (state: 'SUCCEEDED' | 'FAILED', summary: string | null): Run => ({
  available: true,
  state,
  url: RUN_URL,
  jobs: [{ name: 'write-up', state, summary }],
});

const box = (page: Page) => page.getByRole('region', { name: 'Fill in this game' });

/** Signed in as the owner, Lost Cities on the shelf with no write-up, `run` its fill-in run and `draft` its draft; the card opened. */
async function asOwner(page: Page, run: () => Run, draft: typeof LOST_CITIES_DRAFT | null = null) {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () => SHELF);
  await stubOperation(page, 'WriteUpDraft', () => ({ writeUpDraft: draft && { sections: draft } }));
  await stubOperation(page, 'FillInRun', () => ({ fillInRun: run() }));
  await page.goto('/?v=grid&q=lost%20cities');
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
}

test('Fill in starts the run, and the box says it is filling in, now and when the game is opened again', async ({
  page,
}) => {
  let run = NONE;
  await asOwner(page, () => run);
  await expect(box(page).getByText('None yet')).toBeVisible();
  run = RUNNING;
  await stubOperation(page, 'StartFillIn', () => ({ startFillIn: RUNNING }));
  const starting = nextOperation(page, 'StartFillIn');
  await box(page).getByRole('button', { name: 'Fill in' }).click();
  expect(await starting).toEqual({ id: ID });
  await expect(box(page).getByRole('status')).toHaveText('Filling in…');
  await expect(box(page).getByRole('button', { name: 'Fill in' })).toHaveCount(0);
  await expect(box(page).getByRole('heading', { name: 'Write-up' })).toBeFocused();

  // Opened again (a reload), the box reads the run from the API and shows it going.
  await page.reload();
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
  await expect(box(page).getByRole('status')).toHaveText('Filling in…');
  await expect(box(page).getByRole('button', { name: 'Fill in' })).toHaveCount(0);
  // Drafting by hand is still there.
  await expect(box(page).getByRole('button', { name: 'Draft now' })).toBeEnabled();
});

test('a finished run shows its result line over the draft it left, which opens for review', async ({ page }) => {
  await asOwner(page, () => ended('SUCCEEDED', 'Drafted: 2 sections, 1 to check'), LOST_CITIES_DRAFT);
  await expect(box(page).getByText('Drafted: 2 sections, 1 to check')).toBeVisible();
  await expect(box(page).getByText('A draft is waiting for you')).toBeVisible();
  await box(page).getByRole('button', { name: 'Review the draft' }).click();
  await expect(page.getByRole('dialog', { name: `Write-up: ${GAME}` })).toBeVisible();
});

test('a failed run gives its reason in words and a link to it, with Fill in to start another', async ({ page }) => {
  await asOwner(page, () => ended('FAILED', "No draft: Claude's spend cap is reached."));
  const alert = box(page).getByRole('alert');
  await expect(alert).toContainText("No draft: Claude's spend cap is reached.");
  await expect(alert.getByRole('link', { name: 'See the run on GitHub' })).toHaveAttribute('href', RUN_URL);
  await expect(box(page).getByRole('button', { name: 'Fill in' })).toBeEnabled();
});

test('a refused start shows the API’s words, and Fill in stays to try again', async ({ page }) => {
  await asOwner(page, () => NONE);
  const message = "Couldn't start the run for Lost Cities. GitHub refused the site's token.";
  await stubOperation(page, 'StartFillIn', () => refusal(502, 'DISPATCH_FAILED', message));
  await box(page).getByRole('button', { name: 'Fill in' }).click();
  await expect(box(page).getByRole('alert')).toHaveText(message);
  await expect(box(page).getByRole('button', { name: 'Fill in' })).toBeEnabled();
  await expect(box(page).getByText('None yet')).toBeVisible();
});

test('where GitHub is out of reach (a preview) the box says the run is only on the live site', async ({ page }) => {
  await asOwner(page, () => ({ ...NONE, available: false }));
  await expect(box(page).getByText('Searching and checking run only on the live site')).toBeVisible();
  await expect(box(page).getByRole('button', { name: 'Fill in' })).toHaveCount(0);
  await expect(box(page).getByRole('button', { name: 'Draft now' })).toBeEnabled();
});
