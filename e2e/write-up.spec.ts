import type { Page } from '@playwright/test';
import { test, expect, nextOperation, operationOf, refusal, stubOperation } from './fixtures';
import { LOST_CITIES_DRAFT, movedAnswer, withWriteUp } from './games';

// The owner's Fill in box and write-up sheet (#391), on a game moved from the
// wishlist, with no write-up: drafting, editing, publishing, discarding, and
// each refusal in the API's words. The API is stubbed by operation; a phone's
// flow is in phone.spec.ts.

const GAME = 'Lost Cities';
const ID = 'lost-cities';
const SHELF = movedAnswer(ID, { status: 'OWNED', group: 'strat' });

/** Signed in as the owner, Lost Cities on the shelf with no write-up, `draft` waiting (or none); the games answer follows a publish. */
async function asOwner(page: Page, draft: typeof LOST_CITIES_DRAFT | null = null) {
  let published: Array<{ heading: string; body: string }> | null = null;
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'Games', () => (published ? withWriteUp(SHELF, ID, published) : SHELF));
  await stubOperation(page, 'WriteUpDraft', () => ({ writeUpDraft: draft && { sections: draft } }));
  await stubOperation(page, 'DraftWriteUp', () => ({ draftWriteUp: { sections: LOST_CITIES_DRAFT } }));
  await stubOperation(page, 'PublishWriteUp', ({ sections }) => {
    published = sections as Array<{ heading: string; body: string }>;
    return { publishWriteUp: published };
  });
  await stubOperation(page, 'DiscardWriteUp', () => ({ discardWriteUp: true }));
  await page.goto('/?v=grid&q=lost%20cities');
  // A closed card shows no box and asks for no draft: the box appears once the card is open.
  await expect(page.getByRole('button', { name: `More about ${GAME}` })).toBeVisible();
  await expect(box(page)).toHaveCount(0);
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
}

const box = (page: Page) => page.getByRole('region', { name: 'Fill in this game' });
const sheet = (page: Page) => page.getByRole('dialog', { name: `Write-up: ${GAME}` });

test('the owner drafts a write-up, edits it and publishes it, and the card shows it', async ({ page }) => {
  await asOwner(page);
  await expect(box(page).getByText('None yet')).toBeVisible();
  const drafting = nextOperation(page, 'DraftWriteUp');
  await box(page).getByRole('button', { name: 'Draft now' }).click();
  expect(await drafting).toEqual({ id: ID });

  // The draft, its check under the section it is about, and nothing saying who wrote it.
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toBeFocused();
  const second = sheet(page).getByRole('group', { name: 'Section 2' });
  await expect(
    second.getByText('Check: ‘Reiner’ and ‘Knizia’ aren’t in the rulebook or the description.'),
  ).toBeVisible();
  await expect(sheet(page).getByText(/\bAI\b|Claude/)).toHaveCount(0);

  await second.getByLabel('Text').fill('An expedition costs points before it pays them. Tense to the last card.');
  await sheet(page).getByRole('group', { name: 'Section 1' }).getByLabel('Heading').fill('Five Expeditions');
  await expect(sheet(page).getByText('16/60')).toBeVisible();
  const publishing = nextOperation(page, 'PublishWriteUp');
  await sheet(page).getByRole('button', { name: 'Publish' }).click();
  expect(await publishing).toEqual({
    id: ID,
    sections: [
      { heading: 'Five Expeditions', body: LOST_CITIES_DRAFT[0].body },
      {
        heading: 'Commit or Hold Back',
        body: 'An expedition costs points before it pays them. Tense to the last card.',
      },
    ],
  });
  await expect(sheet(page)).toBeHidden();

  // The box folds to one line and has focus; the card, open, shows the write-up.
  await expect(box(page).getByText('Filled in: write-up published.')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Five Expeditions' })).toBeVisible();
});

test('a draft waiting is reviewed, kept on Close, and discarded', async ({ page }) => {
  await asOwner(page, LOST_CITIES_DRAFT);
  const review = box(page).getByRole('button', { name: 'Review the draft' });
  await review.click();
  await expect(sheet(page).getByRole('group', { name: 'Section 1' }).getByLabel('Heading')).toHaveValue(
    'The Expeditions',
  );
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(review).toBeFocused();

  await review.click();
  const discarding = nextOperation(page, 'DiscardWriteUp');
  await sheet(page).getByRole('button', { name: 'Discard' }).click();
  expect(await discarding).toEqual({ id: ID });
  await expect(sheet(page)).toBeHidden();
  await expect(box(page).getByRole('button', { name: 'Draft now' })).toBeVisible();
  await expect(box(page).getByRole('heading', { name: 'Write-up' })).toBeFocused();
});

test('a write-up the API would refuse is held back, saying why, and a refusal keeps the sheet open', async ({
  page,
}) => {
  await asOwner(page, LOST_CITIES_DRAFT);
  await stubOperation(page, 'PublishWriteUp', () =>
    refusal(400, 'INVALID_WRITE_UP', "The write-up can't be published: section 2's body holds a link."),
  );
  await box(page).getByRole('button', { name: 'Review the draft' }).click();
  await sheet(page).getByRole('group', { name: 'Section 2' }).getByLabel('Heading').fill('The Expeditions');
  await sheet(page).getByRole('button', { name: 'Publish' }).click();
  await expect(sheet(page).getByRole('alert')).toHaveText(
    'Two sections are headed “The Expeditions”: give each its own heading.',
  );
  await sheet(page).getByRole('group', { name: 'Section 2' }).getByLabel('Heading').fill('The Gamble');
  await sheet(page).getByRole('button', { name: 'Publish' }).click();
  await expect(sheet(page).getByRole('alert')).toHaveText(
    "The write-up can't be published: section 2's body holds a link.",
  );
  await expect(sheet(page)).toBeVisible();
});

for (const [code, status, message] of [
  ['NO_SOURCES', 409, 'Lost Cities has neither a rulebook nor a description to draft from.'],
  ['SPEND_LIMIT', 429, "Claude's spend cap is reached, so there are no drafts until it resets."],
  ['MODEL_REFUSED', 502, 'Claude declined to draft a write-up for Lost Cities. Write one yourself, or try again.'],
  ['MODEL_TIMEOUT', 504, 'Claude took too long to draft the write-up. Try again.'],
] as const) {
  test(`a ${code} refusal shows in the box in its own words, with Draft now to try again`, async ({ page }) => {
    await asOwner(page);
    await stubOperation(page, 'DraftWriteUp', () => refusal(status, code, message));
    await box(page).getByRole('button', { name: 'Draft now' }).click();
    await expect(box(page).getByRole('alert')).toHaveText(message);
    await expect(box(page).getByRole('button', { name: 'Draft now' })).toBeEnabled();
    await expect(sheet(page)).toHaveCount(0);
  });
}

test('a visitor sees no box, and the page asks for no draft, the card open', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.postData()?.includes('WriteUpDraft')) asked.push(request.url());
  });
  const session = page.waitForResponse((response) => operationOf(response.request())?.operationName === 'Session');
  await stubOperation(page, 'Games', () => SHELF);
  await page.goto('/?v=grid&q=lost%20cities');
  // Settled as a visitor: the session answered, and the card open, where the owner's box would ask.
  await session;
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
  await expect(page.getByRole('button', { name: `Less about ${GAME}` })).toHaveAttribute('aria-expanded', 'true');
  await expect(box(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});
