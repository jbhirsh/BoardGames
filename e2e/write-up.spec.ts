import type { Page } from '@playwright/test';
import { test, expect, nextOperation, operationOf, refusal, stubOperation } from './fixtures';
import { LOST_CITIES_DRAFT, LOST_CITIES_IDEAS, movedAnswer, withWriteUp } from './games';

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

test('the sheet lists the tools Claude suggested, each opening a new issue in GitHub or dismissed, the site writing nothing to GitHub', async ({
  page,
}) => {
  await asOwner(page, LOST_CITIES_DRAFT);
  let ideas = LOST_CITIES_IDEAS;
  await stubOperation(page, 'ToolIdeas', () => ({ toolIdeas: ideas }));
  const writes: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname.includes('github')) writes.push(request.url());
  });
  await box(page).getByRole('button', { name: 'Review the draft' }).click();

  // Each idea: what it does, how it might be built, whether it is possible and why.
  const ideasList = sheet(page).getByRole('region', { name: 'Ideas for tools' });
  const [first, second] = [ideasList.getByRole('listitem').nth(0), ideasList.getByRole('listitem').nth(1)];
  await expect(first.getByRole('heading', { name: 'Expedition tracker' })).toBeVisible();
  await expect(first.getByText('Possible', { exact: true })).toBeVisible();
  await expect(second.getByText('Partly possible')).toBeVisible();
  await expect(first).toContainText('How it might be built: A page with five columns of counters');

  // Open in GitHub is a link to the new-issue page, title and body filled in, in a new tab.
  const open = first.getByRole('link', { name: 'Open in GitHub: Expedition tracker' });
  const href = new URL((await open.getAttribute('href'))!);
  expect(`${href.origin}${href.pathname}`).toBe('https://github.com/jbhirsh/BoardGames/issues/new');
  expect(href.searchParams.get('title')).toBe('Lost Cities: Expedition tracker');
  expect(href.searchParams.get('body')).toContain('## Acceptance criteria');
  expect(href.searchParams.get('body')).not.toContain('five columns');
  await expect(open).toHaveAttribute('target', '_blank');

  // Dismiss hides one for good, and the next read no longer has it.
  ideas = [LOST_CITIES_IDEAS[1]];
  await stubOperation(page, 'DismissToolIdea', () => ({ dismissToolIdea: true }));
  const dismissing = nextOperation(page, 'DismissToolIdea');
  await first.getByRole('button', { name: 'Dismiss: Expedition tracker' }).click();
  expect(await dismissing).toEqual({ id: ID, ideaId: 1 });
  await expect(ideasList.getByRole('listitem')).toHaveCount(1);
  await expect(ideasList.getByRole('heading', { name: 'Ideas for tools' })).toBeFocused();
  expect(writes).toEqual([]);
});

test('with no ideas, the sheet says why, in the words the run’s tools job left', async ({ page }) => {
  await asOwner(page, LOST_CITIES_DRAFT);
  await stubOperation(page, 'FillInRun', () => ({
    fillInRun: {
      available: true,
      state: 'SUCCEEDED',
      url: 'https://github.com/jbhirsh/BoardGames/actions/runs/101',
      jobs: [
        { name: 'write-up', state: 'SUCCEEDED', summary: 'Drafted: 2 sections, 1 to check' },
        { name: 'tools', state: 'SUCCEEDED', summary: 'No tools worth suggesting' },
      ],
    },
  }));
  await page.reload();
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
  await expect(box(page).getByText('Drafted: 2 sections, 1 to check · No tools worth suggesting')).toBeVisible();
  await box(page).getByRole('button', { name: 'Review the draft' }).click();
  await expect(
    sheet(page).getByRole('region', { name: 'Ideas for tools' }).getByText('No tools worth suggesting'),
  ).toBeVisible();
  await expect(sheet(page).getByRole('link', { name: /^Open in GitHub/ })).toHaveCount(0);
});

test('with no draft waiting, the tools line opens the ideas on their own, and closes them', async ({ page }) => {
  await asOwner(page);
  await stubOperation(page, 'ToolIdeas', () => ({ toolIdeas: LOST_CITIES_IDEAS }));
  await stubOperation(page, 'FillInRun', () => ({
    fillInRun: {
      available: true,
      state: 'SUCCEEDED',
      url: 'https://github.com/jbhirsh/BoardGames/actions/runs/101',
      jobs: [{ name: 'tools', state: 'SUCCEEDED', summary: 'Suggested: 2 tools' }],
    },
  }));
  await page.reload();
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
  await box(page).getByRole('button', { name: 'Suggested: 2 tools' }).click();
  const ideas = page.getByRole('dialog', { name: `Tool ideas: ${GAME}` });
  await expect(ideas.getByRole('link', { name: /^Open in GitHub/ }).first()).toBeVisible();
  await ideas.getByRole('button', { name: 'Close' }).click();
  await expect(ideas).toBeHidden();
});

test('Suggest more starts the tools job alone and says the ideas come when the game is opened again', async ({
  page,
}) => {
  await asOwner(page);
  await stubOperation(page, 'ToolIdeas', () => ({ toolIdeas: [] }));
  await stubOperation(page, 'FillInRun', () => ({
    fillInRun: {
      available: true,
      state: 'SUCCEEDED',
      url: 'https://github.com/jbhirsh/BoardGames/actions/runs/101',
      jobs: [{ name: 'tools', state: 'SUCCEEDED', summary: 'Suggested: 2 tools' }],
    },
  }));
  await stubOperation(page, 'StartFillIn', () => ({
    startFillIn: { available: true, state: 'RUNNING', url: null, jobs: [] },
  }));
  await page.reload();
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
  await box(page).getByRole('button', { name: 'Suggested: 2 tools' }).click();
  const ideas = page.getByRole('dialog', { name: `Tool ideas: ${GAME}` });
  const asking = nextOperation(page, 'StartFillIn');
  await ideas.getByRole('button', { name: 'Suggest more' }).click();
  expect(await asking).toEqual({ id: ID, toolsOnly: true });
  await expect(ideas.getByRole('status')).toContainText('Open this game again in a minute');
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
