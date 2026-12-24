import type { Locator, Page } from '@playwright/test';
import { test, expect, nextOperation, refusal, stubOperation } from './fixtures';
import { LOST_CITIES_DRAFT, LOST_CITIES_REVIEW, movedAnswer } from './games';

// The edit sheet's Descriptions and Rulebook rows (#456, #516), on Lost Cities
// on the shelf with no write-up: Draft, then review, edit and publish or
// discard; Find, then review, Approve or Turn down; each refusal in the API's
// words. Nothing runs unless the owner taps it. The API is stubbed by
// operation.

const GAME = 'Lost Cities';
const ID = 'lost-cities';
const RUN_URL = 'https://github.com/jbhirsh/BoardGames/actions/runs/101';
const SHELF = movedAnswer(ID, { status: 'OWNED', group: 'strat' });
const RUNNING = { available: true, state: 'RUNNING', url: RUN_URL, jobs: [] };
const PREVIEWED = {
  available: true,
  state: 'SUCCEEDED',
  url: RUN_URL,
  jobs: [
    { name: 'find', state: 'SUCCEEDED', summary: "Found: www.example-publisher.test, the publisher's own site" },
    { name: 'preview', state: 'SUCCEEDED', summary: 'Ready to review: www.example-publisher.test' },
  ],
};

/** The review's pages are drawn one at a time and the sheet grows with them, moving its buttons: wait for the last. */
const allDrawn = (panel: Locator) => expect(panel).toContainText('1 / 3');

const sheet = (page: Page) => page.getByRole('dialog', { name: `Edit ${GAME}` });
const writeUp = (page: Page) => page.getByRole('dialog', { name: `Write-up: ${GAME}` });

/** Signed in as the owner, the sheet open on Lost Cities, `draft` waiting (or none) and `run` the latest rulebook run. */
async function open(page: Page, { draft = null, run = null }: { draft?: unknown; run?: object | null } = {}) {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () => SHELF);
  await stubOperation(page, 'WriteUpDraft', () => ({ writeUpDraft: draft && { sections: draft } }));
  if (run) await stubOperation(page, 'FillInRun', () => ({ fillInRun: run }));
  await stubOperation(page, 'RulebookReview', () => ({ rulebookReview: LOST_CITIES_REVIEW }));
  await page.goto('/?v=grid&q=lost%20cities');
  await page.getByRole('button', { name: `Edit ${GAME}` }).click();
  await expect(sheet(page)).toBeVisible();
}

test('nothing runs until the owner taps: opening the sheet asks only what is there', async ({ page }) => {
  const started: string[] = [];
  await stubOperation(page, 'DraftWriteUp', () => {
    started.push('draft');
    return { draftWriteUp: { sections: LOST_CITIES_DRAFT } };
  });
  await stubOperation(page, 'StartFillIn', () => {
    started.push('find');
    return { startFillIn: RUNNING };
  });
  await open(page);
  await expect(sheet(page).getByRole('button', { name: 'Generate', exact: true })).toBeEnabled();
  await expect(sheet(page).getByRole('button', { name: 'Find' })).toBeEnabled();
  expect(started).toEqual([]);
});

test('the owner generates both descriptions: the short line fills its field, the long one is edited and published', async ({
  page,
}) => {
  const line = 'Race to lay expedition cards in rising order, and mind the cost of each trip.';
  await stubOperation(page, 'DraftWriteUp', () => ({
    draftWriteUp: { sections: LOST_CITIES_DRAFT, short: line, shortNote: null },
  }));
  let published: unknown = null;
  await stubOperation(page, 'PublishWriteUp', ({ sections }) => {
    published = sections;
    return { publishWriteUp: sections };
  });
  await open(page);
  const drafting = nextOperation(page, 'DraftWriteUp');
  await sheet(page).getByRole('button', { name: 'Generate', exact: true }).click();
  expect(await drafting).toEqual({ id: ID });
  // The one-line description is in its field for review, and nothing is saved until Save.
  await expect(sheet(page).getByRole('textbox', { name: 'Short description' })).toHaveValue(line);

  // The draft opens at once as the text the card will show, its flagged word marked; Edit opens the fields.
  await expect(writeUp(page)).toBeVisible();
  await expect(writeUp(page).getByRole('heading', { level: 3, name: 'The Expeditions' })).toBeVisible();
  await writeUp(page).getByRole('button', { name: 'Edit' }).click();
  const second = writeUp(page).getByRole('group', { name: 'Section 2' });
  await expect(
    second.getByText('Check: ‘Reiner’ and ‘Knizia’ aren’t in the rulebook or the description.'),
  ).toBeVisible();
  await expect(writeUp(page).getByText(/\bAI\b|Claude/)).toHaveCount(0);
  await second.getByLabel('Text').fill('An expedition costs points before it pays them.');
  await writeUp(page).getByRole('group', { name: 'Section 1' }).getByLabel('Heading').fill('Five Expeditions');
  const publishing = nextOperation(page, 'PublishWriteUp');
  await writeUp(page).getByRole('button', { name: 'Publish' }).click();
  expect(await publishing).toMatchObject({
    id: ID,
    sections: [{ heading: 'Five Expeditions' }, { body: /pays them/ }],
  });
  expect(published).not.toBeNull();
  await expect(writeUp(page)).toBeHidden();
  // The sheet is still open, and the row says it is written.
  await expect(sheet(page).getByRole('status').filter({ hasText: 'Written' })).toBeVisible();
});

test('a draft waiting is reviewed, kept on Close, and discarded', async ({ page }) => {
  await stubOperation(page, 'DiscardWriteUp', () => ({ discardWriteUp: true }));
  await open(page, { draft: LOST_CITIES_DRAFT });
  await expect(sheet(page).getByText('Draft ready')).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Open the long description for Lost Cities' }).click();
  await writeUp(page).getByRole('button', { name: 'Edit' }).click();
  await expect(writeUp(page).getByRole('group', { name: 'Section 1' }).getByLabel('Heading')).toHaveValue(
    'The Expeditions',
  );
  await writeUp(page).getByRole('button', { name: 'Close' }).click();
  await expect(writeUp(page)).toBeHidden();
  await expect(sheet(page).getByText('Draft ready')).toBeVisible();

  await sheet(page).getByRole('button', { name: 'Open the long description for Lost Cities' }).click();
  const discarding = nextOperation(page, 'DiscardWriteUp');
  // Removing every section and publishing is how a draft is discarded.
  await writeUp(page).getByRole('button', { name: 'Edit' }).click();
  await writeUp(page).getByRole('button', { name: 'Remove section 1' }).click();
  await writeUp(page).getByRole('button', { name: 'Remove section 1' }).click();
  await expect(writeUp(page).getByRole('group', { name: 'Section 1' })).toBeHidden();
  await writeUp(page).getByRole('button', { name: 'Publish' }).click();
  expect(await discarding).toEqual({ id: ID });
  await expect(writeUp(page)).toBeHidden();
  await expect(sheet(page).getByRole('button', { name: 'Generate', exact: true })).toBeVisible();
});

for (const [code, message] of [
  ['SPEND_CAP', "Claude's spend cap is reached."],
  ['NO_RULEBOOK', 'Lost Cities has no rulebook to draft from.'],
] as const) {
  test(`a ${code} refusal shows in the sheet in its own words, with Generate to try again`, async ({ page }) => {
    await stubOperation(page, 'DraftWriteUp', () => refusal(409, code, message));
    await open(page);
    await sheet(page).getByRole('button', { name: 'Generate', exact: true }).click();
    await expect(sheet(page).getByRole('alert')).toHaveText(message);
    await expect(sheet(page).getByRole('button', { name: 'Generate', exact: true })).toBeEnabled();
  });
}

test('Find starts the search, and the row says it is searching', async ({ page }) => {
  await stubOperation(page, 'StartFillIn', () => ({ startFillIn: RUNNING }));
  await open(page);
  const starting = nextOperation(page, 'StartFillIn');
  await sheet(page).getByRole('button', { name: 'Find' }).click();
  expect(await starting).toEqual({ id: ID });
  await expect(sheet(page).getByText('Searching…')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Find' })).toHaveCount(0);
});

test('a refused start shows the API’s words, and Find stays to try again', async ({ page }) => {
  const message = "Couldn't start the run for Lost Cities. GitHub refused the site's token.";
  await stubOperation(page, 'StartFillIn', () => refusal(502, 'DISPATCH_FAILED', message));
  await open(page);
  await sheet(page).getByRole('button', { name: 'Find' }).click();
  await expect(sheet(page).getByRole('alert')).toHaveText(message);
  await expect(sheet(page).getByRole('button', { name: 'Find' })).toBeEnabled();
});

test('where GitHub is out of reach (a preview) the row says searching runs only on the live site', async ({ page }) => {
  await open(page, { run: { available: false, state: 'NONE', url: null, jobs: [] } });
  await expect(sheet(page).getByText('Searching runs only on the live site')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Find' })).toBeDisabled();
});

test('a found rulebook opens as a review with what was checked and pages to turn through', async ({ page }) => {
  await open(page, { run: PREVIEWED });
  await expect(sheet(page).getByText('Found one')).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Review', exact: true }).last().click();
  const panel = page.getByRole('group', { name: `Rulebook found for ${GAME}` });
  const checks = panel.getByRole('list', { name: 'What Claude checked' }).getByRole('listitem');
  await expect(checks).toHaveCount(5);
  await expect(checks.last()).toContainText('3 pages · 1.2 MB');
  await expect(panel.getByRole('link', { name: 'Open the PDF at www.example-publisher.test' })).toHaveAttribute(
    'href',
    LOST_CITIES_REVIEW.url,
  );
  await expect(panel).toContainText('1 / 3');
  await panel.getByRole('button', { name: 'Next page' }).click();
  await expect(panel).toContainText('2 / 3');
});

test('Approve publishes the rulebook, Turn down only closes the review', async ({ page }) => {
  await stubOperation(page, 'ApproveRulebook', () => ({ approveRulebook: RUNNING }));
  await stubOperation(page, 'TurnDownRulebook', () => ({
    turnDownRulebook: { available: true, state: 'NONE', url: null, jobs: [] },
  }));
  await open(page, { run: PREVIEWED });
  const panel = page.getByRole('group', { name: `Rulebook found for ${GAME}` });
  await sheet(page).getByRole('button', { name: 'Review', exact: true }).last().click();
  await allDrawn(panel);
  const turning = nextOperation(page, 'TurnDownRulebook');
  await panel.getByRole('button', { name: 'Turn down' }).click();
  expect(await turning).toEqual({ id: ID, hash: LOST_CITIES_REVIEW.hash });
  await expect(panel).toHaveCount(0);
});

test('a review that has gone is refused in words, with the review left to read', async ({ page }) => {
  const message = "Lost Cities's rulebook review isn't there any more: search again";
  await stubOperation(page, 'ApproveRulebook', () => refusal(409, 'REVIEW_GONE', message));
  await open(page, { run: PREVIEWED });
  await sheet(page).getByRole('button', { name: 'Review', exact: true }).last().click();
  const panel = page.getByRole('group', { name: `Rulebook found for ${GAME}` });
  await allDrawn(panel);
  await panel.getByRole('button', { name: 'Approve' }).click();
  await expect(sheet(page).getByRole('alert')).toHaveText(message);
});
