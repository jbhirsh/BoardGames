// The games query’s states, and the owner’s tools on what it brings.
import { CASCADIA_PREVIEW, gamesFail, answer, fillingIn, type Scenario } from './kit';
import type { Page } from '@playwright/test';
import { operationOf, expect, refusal } from '../fixtures';
import { movedAnswer, LOST_CITIES_DRAFT, LOST_CITIES_IDEAS, LOST_CITIES_REVIEW } from '../games';

/** One of several BoardGameGeek games sharing a name, as the owner's match sheet lists them, art from the preview origin. */
const MATCH = (year: number) => ({
  ...CASCADIA_PREVIEW.details,
  bggId: year,
  year,
  weight: null,
  summary: `The ${year} edition: draft habitat tiles and wildlife tokens.`,
});

/** Holds the games query forever, showing grey placeholders. */
async function gamesNeverAnswer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      operationOf(route.request())?.operationName === 'Games' ? new Promise<void>(() => {}) : route.fallback(),
  );
}

/** The games query's states: a first visit still waiting for it, and the owner's tools on every entry it brings. */
export const GAMES_STATES: Scenario[] = [
  {
    name: 'collection-loading',
    open: async (page) => {
      await gamesNeverAnswer(page);
      await page.goto('/');
      await expect(page.getByLabel('Loading the collection')).toBeVisible();
    },
  },
  {
    name: 'collection-loading-grid',
    open: async (page) => {
      await gamesNeverAnswer(page);
      await page.goto('/?v=grid');
      await expect(page.getByLabel('Loading the collection')).toBeVisible();
    },
  },
  {
    name: 'collection-failed',
    open: async (page) => {
      await gamesFail(page);
      await page.goto('/');
      await expect(page.getByText("The collection didn't load.", { exact: false })).toBeVisible();
    },
  },
  {
    name: 'rules-loading',
    open: async (page) => {
      await gamesNeverAnswer(page);
      await page.goto('/rules/catan');
      await expect(page.getByTestId('page-header')).toHaveAttribute('aria-busy', 'true');
    },
  },
  {
    name: 'rules-failed',
    open: async (page) => {
      await gamesFail(page);
      await page.goto('/rules/catan');
      await expect(page.getByText("The rules didn't load.", { exact: false })).toBeVisible();
    },
  },
  {
    name: 'timer-failed',
    open: async (page) => {
      await gamesFail(page);
      await page.goto('/timer/poetry-for-neanderthals');
      await expect(page.getByText("The timer didn't load.", { exact: false })).toBeVisible();
    },
  },
  {
    // The pad works from code; only its header waits.
    name: 'score-loading',
    open: async (page) => {
      await gamesNeverAnswer(page);
      await page.goto('/score/7-wonders');
      await expect(page.getByTestId('page-header')).toHaveAttribute('aria-busy', 'true');
      await expect(page.getByRole('textbox').first()).toBeVisible();
    },
  },
  {
    name: 'wishlist-loading',
    open: async (page) => {
      await gamesNeverAnswer(page);
      await page.goto('/?c=want');
      await expect(page.getByLabel('Loading the wishlist')).toBeVisible();
    },
  },
  {
    name: 'wishlist-owner',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await page.goto('/?c=want&v=grid');
      // The first entry's pencil and bin, past the owner's tools.
      const edit = page.getByRole('button', { name: /^Edit / }).first();
      await expect(edit).toBeVisible();
      await edit.scrollIntoViewIfNeeded();
    },
  },
  {
    // The edit sheet (#456) on a wishlist game.
    name: 'wishlist-owner-edit',
    open: async (page) => {
      await ownerEdit(page);
    },
  },
  {
    // The BoardGameGeek sheet with every game the name matches.
    name: 'wishlist-owner-edit-picker',
    open: async (page) => {
      await openBggSheet(page);
    },
  },
  {
    // A link or id BoardGameGeek has no game for, in a Notice.
    name: 'wishlist-owner-edit-link-error',
    open: async (page) => {
      // The name's search lists the game; the id typed over it finds none.
      await answer(page, 'PreviewBggId', {
        previewBggId: { outcome: 'NO_MATCH', details: null, matches: null },
      });
      const link = await openBggSheet(page);
      await link.getByRole('searchbox').or(link.getByRole('textbox')).first().fill('999999999');
      await link.getByRole('searchbox').press('Enter');
      await expect(page.getByRole('alert')).toBeVisible();
    },
  },
  {
    // Where moved to Coming soon: the Arrives date appears.
    name: 'wishlist-owner-buy',
    open: async (page) => {
      const sheet = await ownerEdit(page);
      await sheet.getByRole('radio', { name: 'Coming soon' }).click();
      await sheet.getByLabel('Arrives').fill('2030-01-08');
    },
  },
  {
    // A move the API refuses: the edit is saved, the reason in a Notice in the sheet.
    name: 'wishlist-owner-buy-refused',
    open: async (page) => {
      await answer(page, 'EditGame', { editGame: { id: 'seti', name: 'SETI' } });
      await answer(
        page,
        'MoveGame',
        refusal(409, 'CONFLICT', 'Lost Cities needs its box art before it can move: edit it on the wishlist first'),
      );
      const sheet = await ownerEdit(page);
      await sheet.getByRole('radio', { name: 'Coming soon' }).click();
      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
    },
  },
  {
    // A game the owner moved, on Coming Soon, to a visitor: its pill with the date, no owner buttons.
    name: 'coming-soon-moved',
    open: async (page) => {
      await answer(
        page,
        'Games',
        movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat', arriving: 'December 2' }),
      );
      await page.goto('/?v=grid');
      await expect(page.getByRole('heading', { level: 3, name: 'Lost Cities' })).toBeVisible();
      await page.getByRole('heading', { level: 2, name: 'Coming Soon' }).scrollIntoViewIfNeeded();
    },
  },
  {
    // The same, signed in: the owner's pencil and bin.
    name: 'coming-soon-moved-owner',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await answer(page, 'Games', movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat' }));
      await page.goto('/?v=grid');
      await expect(page.getByRole('button', { name: 'Edit Lost Cities' })).toBeVisible();
      await page.getByRole('heading', { level: 2, name: 'Coming Soon' }).scrollIntoViewIfNeeded();
    },
  },
  {
    // Pencil open: Where on Coming soon with a date, no way back to the wishlist.
    name: 'coming-soon-details-owner',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await answer(page, 'Games', movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat' }));
      await page.goto('/?v=grid&q=lost%20cities');
      await page.getByRole('button', { name: 'Edit Lost Cities' }).click();
      await expect(page.getByRole('dialog', { name: 'Edit Lost Cities' }).getByLabel('Arrives')).toBeVisible();
    },
  },
  {
    // Signed in, the collection card has pencil, bin and a web-searching Rules button.
    name: 'collection-moved-owner',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await answer(page, 'Games', movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }));
      await page.goto('/?v=grid&q=lost%20cities');
      const change = page.getByRole('button', { name: 'Edit Lost Cities' });
      await expect(change).toBeVisible();
      await change.scrollIntoViewIfNeeded();
    },
  },
  {
    // The draft in its sheet, the draft's check under the section it is about.
    name: 'write-up-sheet',
    open: async (page) => {
      await answer(page, 'DraftWriteUp', { draftWriteUp: { sections: LOST_CITIES_DRAFT } });
      const sheet = await fillingIn(page);
      await sheet.getByRole('button', { name: 'Generate', exact: true }).click();
      const check = page.getByRole('dialog', { name: 'Write-up: Lost Cities' }).getByText(/^Check:/);
      await page.getByRole('dialog', { name: 'Write-up: Lost Cities' }).getByRole('button', { name: 'Edit' }).click();
      await expect(check).toBeVisible();
      await check.scrollIntoViewIfNeeded();
    },
  },
  {
    // The tool ideas sheet (#391), each with Open in GitHub and Dismiss.
    name: 'write-up-ideas',
    open: async (page) => {
      await answer(page, 'DraftWriteUp', { draftWriteUp: { sections: LOST_CITIES_DRAFT } });
      await answer(page, 'ToolIdeas', { toolIdeas: LOST_CITIES_IDEAS });
      const sheet = await fillingIn(page);
      await sheet.getByRole('button', { name: 'Open the tool ideas for Lost Cities' }).click();
      const ideas = page
        .getByRole('dialog', { name: 'Ideas for tools' })
        .getByRole('region', { name: 'Ideas for tools' });
      await expect(ideas.getByRole('listitem')).toHaveCount(2);
      await page.mouse.move(0, 0);
    },
  },
  {
    // A refused draft (the spend cap reached), in the sheet in the API's words.
    name: 'write-up-refused',
    open: async (page) => {
      await answer(
        page,
        'DraftWriteUp',
        refusal(429, 'SPEND_LIMIT', "Claude's spend cap is reached, so there are no drafts until it resets."),
      );
      const sheet = await fillingIn(page);
      await sheet.getByRole('button', { name: 'Generate', exact: true }).click();
      await expect(sheet.getByRole('alert')).toBeVisible();
    },
  },
  {
    // The draft as the text will show it: rendered, a flagged word marked, with Publish.
    name: 'write-up-read',
    open: async (page) => {
      await answer(page, 'DraftWriteUp', { draftWriteUp: { sections: LOST_CITIES_DRAFT } });
      const sheet = await fillingIn(page);
      await sheet.getByRole('button', { name: 'Generate', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Publish' })).toBeVisible();
    },
  },
  {
    // The search the Find pill started, going.
    name: 'fill-in-running',
    open: async (page) => {
      await answer(page, 'FillInRun', { fillInRun: FILL_IN_RUN });
      const sheet = await fillingIn(page);
      await expect(sheet.getByText('Searching…')).toBeVisible();
    },
  },
  {
    // A rulebook found and previewed, waiting for the owner to approve it (#391).
    name: 'fill-in-review',
    open: async (page) => {
      await answer(page, 'FillInRun', { fillInRun: FILL_IN_PREVIEWED });
      await answer(page, 'RulebookReview', { rulebookReview: LOST_CITIES_REVIEW });
      const sheet = await fillingIn(page);
      await sheet.getByRole('button', { name: 'Review', exact: true }).click();
      const panel = page.getByRole('group', { name: 'Rulebook found for Lost Cities' });
      await expect(panel.getByRole('button', { name: 'Approve' })).toBeVisible();
      await expect(panel.getByRole('img')).toBeVisible();
      await panel.scrollIntoViewIfNeeded();
    },
  },
  {
    // A search that found nothing right: the row says so, with Find to search again.
    name: 'fill-in-not-found',
    open: async (page) => {
      await answer(page, 'FillInRun', {
        fillInRun: {
          ...FILL_IN_RUN,
          state: 'SUCCEEDED',
          jobs: [{ name: 'find', state: 'SUCCEEDED', summary: 'Nothing right found: no copy passed its checks.' }],
        },
      });
      const sheet = await fillingIn(page);
      await expect(sheet.getByText('Nothing found')).toBeVisible();
    },
  },
];

/** A run whose search found a rulebook and previewed it, as the owner's query answers it. */
const FILL_IN_PREVIEWED = {
  available: true,
  state: 'SUCCEEDED',
  url: 'https://github.com/jbhirsh/BoardGames/actions/runs/101',
  jobs: [
    { name: 'find', state: 'SUCCEEDED', summary: "Found: www.example-publisher.test, the publisher's own site" },
    { name: 'preview', state: 'SUCCEEDED', summary: 'Ready to review: www.example-publisher.test' },
  ],
};

/** A fill-in run going, as the owner's query answers it. */
const FILL_IN_RUN = {
  available: true,
  state: 'RUNNING',
  url: 'https://github.com/jbhirsh/BoardGames/actions/runs/101',
  jobs: [],
};

/** The owner's edit sheet's BoardGameGeek sheet, its name search listing two games; returns the sheet. */
async function openBggSheet(page: Page) {
  await answer(page, 'PreviewGame', {
    previewGame: { outcome: 'AMBIGUOUS', details: null, matches: [MATCH(2007), MATCH(2026)] },
  });
  const sheet = await ownerEdit(page);
  await sheet.getByRole('button', { name: /^BoardGameGeek/ }).click();
  // The sheet searches the name as it opens.
  const link = page.getByRole('dialog', { name: 'BoardGameGeek' });
  await expect(link.getByRole('button', { name: /^Use / })).toHaveCount(2);
  return link;
}

/** The owner, signed in, with the edit sheet open on the first wishlist game (#456). */
async function ownerEdit(page: Page) {
  await answer(page, 'Session', { session: { admin: true } });
  await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
  await page.goto('/?c=want&v=grid');
  await page
    .getByRole('button', { name: /^Edit / })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: /^Edit / });
  await expect(sheet).toBeVisible();
  return sheet;
}
