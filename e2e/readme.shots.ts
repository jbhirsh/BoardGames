import type { Page } from '@playwright/test';
import { test, expect, stubOperation, answerStream } from './fixtures';
import { fill } from './scoreSheet';
import { collectionIn, settle } from './visual';
import { saveTable } from './table';

/**
 * README screenshots (docs/screenshots/), in the "readme" project (only with README_SHOTS),
 * replaced by jbhirsh/ci's actions when changed. API and dictionary stubbed; real build.
 */

const OUT = 'readme-shots';

// Retina-sized, 1280 wide, as the README's images have always been.
test.use({
  viewport: { width: 1280, height: 832 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
  reducedMotion: 'reduce',
});

async function shot(page: Page, name: string): Promise<void> {
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled', caret: 'hide' });
}

test('collection grid', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?v=grid');
  await expect(page.getByRole('heading', { level: 1, name: 'Our Game Room' })).toBeVisible();
  await collectionIn(page);
  await shot(page, 'collection-grid');
});

test('list view', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
  await collectionIn(page);
  await shot(page, 'home');
});

test('rules assistant', async ({ page }) => {
  await stubOperation(page, 'AskRules', () =>
    answerStream(
      [
        'When a **7** is rolled, three things happen:',
        '',
        '1. Every player holding **more than 7 resource cards** must discard half (rounded down).',
        '2. The active player moves the **robber** onto any land hex, blocking it from producing.',
        '3. That player then **steals one random card** from an opponent with a settlement or city touching that hex.',
        '',
        'The robber stays put until the next 7 is rolled or a Knight card moves it.',
      ].join('\n'),
    ),
  );
  // Wide enough for the Rule Helper's column beside the rulebook.
  await page.setViewportSize({ width: 1470, height: 956 });
  await saveTable(page, 'catan', 4);
  await page.goto('/rules/catan');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('What happens when a 7 is rolled?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('The robber stays put until the next 7 is rolled')).toBeVisible();
  // The reader below, loaded rather than "Loading the rulebook...".
  await expect(page.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  await shot(page, 'rules-assistant');
});

test('word checker', async ({ page }) => {
  await page.route('https://en.wiktionary.org/api/rest_v1/page/definition/*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        en: [
          {
            partOfSpeech: 'Adjective',
            language: 'English',
            definitions: [
              {
                definition: 'Exceedingly idealistic; unrealistic and impractical.',
                parsedExamples: [{ example: 'a quixotic attempt to save the game night single-handedly' }],
              },
              { definition: 'Impulsive and often rashly unpredictable.' },
            ],
          },
        ],
      }),
    }),
  );
  await page.goto('/rules/bananagrams');
  await page.getByRole('button', { name: 'Word Checker', exact: true }).click();
  await page.getByPlaceholder('Enter a word...').fill('quixotic');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.getByText('Impulsive and often rashly unpredictable.')).toBeVisible();
  await shot(page, 'word-checker');
});

test('7 Wonders score calculator', async ({ page }) => {
  await page.goto('/score/7-wonders');
  await page.getByRole('button', { name: 'Start' }).click();
  await fill(page, 'Military', '5');
  await fill(page, 'Treasury', '7');
  await fill(page, 'Wonder', '10');
  // 7 coins count 2 points.
  await expect(page.getByRole('button', { name: /Treasury, Player 1/ })).toHaveText('2');
  await shot(page, 'score-calculator');
});
