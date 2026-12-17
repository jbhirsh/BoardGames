import axe from 'axe-core';
import { test, expect, refusal, stubOperation } from './fixtures';
import type { Page } from '@playwright/test';
import { GAMES, LOST_CITIES_DRAFT, LOST_CITIES_IDEAS, movedAnswer } from './games';

/** axe-core's API, as its script, added to the page, defines `window.axe`. */
type Axe = typeof axe;

/** The page's background colour, as the browser paints it. */
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const LIGHT = 'rgb(251, 251, 253)';
const DARK = 'rgb(17, 17, 19)';

// The body's colour waits on the page's first paint and its theme script; a loaded runner took over the default 5 s once, so the limit that only ends a hang is longer.
const PAINTED = { timeout: 15_000 };

test("follows the system's dark setting", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect.poll(() => background(page), PAINTED).toBe(DARK);
});

test("follows the system's light setting", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect.poll(() => background(page), PAINTED).toBe(LIGHT);
});

// One test for each page, so a slow runner never runs a page's check out of the test's time.
const PAGES = [
  '/',
  '/?v=grid',
  '/?c=want',
  '/rules/hogwarts-battle',
  '/score/7-wonders',
  '/timer/poetry-for-neanderthals',
  '/first',
  '/word-checker',
];

for (const scheme of ['light', 'dark'] as const) {
  for (const url of PAGES) {
    test(`text keeps a readable contrast in the ${scheme} theme: ${url}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // The loading header has its own (screen-reader-only) h1: wait for the page itself.
      await expect(page.getByText('Loading…')).toHaveCount(0);
      await page.addScriptTag({ content: axe.source });
      const failures = await page.evaluate(async () => {
        const { axe: injected } = window as unknown as { axe: Axe };
        // Measured at rest: the heading shows before the collection arrives, and
        // a control fading in from its loading state would read mid-fade. Looping
        // animations (a loading pulse) never finish, so they aren't waited for.
        await Promise.allSettled(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished),
        );
        const result = await injected.run(document, { runOnly: ['color-contrast'] });
        return result.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')));
      });
      expect(failures, url).toEqual([]);
    });
  }
}

/**
 * axe's colour-contrast results inside `selector`, measured at rest as above:
 * the text that fails, and the text it couldn't measure (on a gradient or an
 * image, say), which would otherwise pass unchecked.
 */
async function contrastResults(page: Page, selector: string): Promise<{ failing: string[]; unmeasured: string[] }> {
  await page.addScriptTag({ content: axe.source });
  return page.evaluate(async (include) => {
    const { axe: injected } = window as unknown as { axe: Axe };
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    );
    const result = await injected.run({ include: [include] }, { runOnly: ['color-contrast'] });
    const targets = (found: typeof result.violations) => found.flatMap((v) => v.nodes.map((n) => n.target.join(' ')));
    return { failing: targets(result.violations), unmeasured: targets(result.incomplete) };
  }, selector);
}

// The table timer (#422): the time's-up screen, white on red, and the picker's
// four ways, in both themes (the pages above are measured at rest).
for (const scheme of ['light', 'dark'] as const) {
  test(`the table timer's Time's up and the picker's panels keep a readable contrast in the ${scheme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const start = new Date('2026-12-01T12:00:00Z');
    await page.clock.install({ time: start });
    await page.goto('/timer/poetry-for-neanderthals');
    await page.clock.pauseAt(new Date(start.getTime() + 60_000));
    await page.getByRole('button', { name: 'Start' }).click();
    await page.clock.runFor(91_000);
    await expect(page.getByRole('alertdialog', { name: "Time's up" })).toBeVisible();
    // axe runs on timers of its own, which a stopped clock would hold for ever.
    await page.clock.resume();
    // The pulse never ends; axe reads the screen at its resting colour (reduced motion holds it).
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const up = await contrastResults(page, '[role="alertdialog"]');
    expect(up.failing, 'Time’s up').toEqual([]);
    // axe can't read the big digits and the "Time's up" line, which sit over
    // the dial's ring: they are --color-on-fill on --color-danger-fill (5.6:1,
    // and more as the pulse darkens).
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reset' }).click();

    await page.goto('/first/poetry-for-neanderthals');
    for (const way of ['Wheel', 'Hot potato', 'Cards']) {
      await page.getByRole('button', { name: /Way to pick/ }).click();
      await page.getByRole('button', { name: way, exact: true }).click();
      const result = await contrastResults(page, 'main, #root');
      expect(result.failing, way).toEqual([]);
    }
  });
}

// The owner's edit sheet (#456), whose rows hold the write-up sheet (#405) and
// the rulebook review: the sheet with a draft waiting, the draft's check and a
// refused Publish, then the sheet with a found rulebook and its review.
for (const scheme of ['light', 'dark'] as const) {
  test(`the edit sheet and the write-up sheet keep a readable contrast in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
    await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
    await stubOperation(page, 'Games', () => movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }));
    await stubOperation(page, 'WriteUpDraft', () => ({ writeUpDraft: { sections: LOST_CITIES_DRAFT } }));
    await stubOperation(page, 'ToolIdeas', () => ({ toolIdeas: LOST_CITIES_IDEAS }));
    await stubOperation(page, 'PublishWriteUp', () =>
      refusal(400, 'INVALID_WRITE_UP', "The write-up can't be published: section 2's body holds a link."),
    );
    // Tall, so the whole text is in view: axe can't measure what a scrolling sheet clips.
    await page.setViewportSize({ width: 1280, height: 1400 });
    await page.goto('/?q=lost%20cities');
    await page.getByRole('button', { name: 'Edit Lost Cities' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit Lost Cities' });
    const review = edit.getByRole('button', { name: 'Open the long description for Lost Cities' });
    await expect(review).toBeVisible();
    expect(await contrastResults(page, '[role="dialog"]'), 'the edit sheet').toEqual({
      failing: [],
      unmeasured: [],
    });

    await review.click();
    const sheet = page.getByRole('dialog', { name: 'Write-up: Lost Cities' });
    // A paragraph (or the banner's line) holding a marked word has two backgrounds, which axe leaves unmeasured; the mark itself is measured.
    const text = await contrastResults(page, '[aria-label="Write-up: Lost Cities"]');
    expect(text.failing, 'the text view').toEqual([]);
    expect(
      text.unmeasured.every((target) => target.includes('.leading-normal') || target === '.p-3 > span'),
      'only paragraphs and the banner line',
    ).toBe(true);
    await sheet.getByRole('button', { name: 'Edit' }).click();
    await sheet.getByRole('button', { name: 'Publish' }).click();
    await expect(sheet.getByRole('alert')).toBeVisible();
    await expect(sheet.getByText(/^Check:/)).toBeVisible();
    // The fields' own text and colours are measured; axe leaves the intro line, each section's name and its
    // counts unmeasured, as the Remove button's 44px tap area lies over their row.
    const fields = await contrastResults(page, '[aria-label="Write-up: Lost Cities"]');
    expect(fields.failing, 'the write-up sheet').toEqual([]);
    expect(
      fields.unmeasured.every(
        (t) => t.includes('.leading-normal') || t.includes('.leading-6') || t.includes('.tabular-nums'),
      ),
      'only the intro line, the section names and the counts',
    ).toBe(true);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await edit.getByRole('button', { name: 'Open the tool ideas for Lost Cities' }).click();
    const ideas = page.getByRole('dialog', { name: 'Ideas for tools' });
    await expect(ideas.getByRole('region', { name: 'Ideas for tools' }).getByRole('listitem')).toHaveCount(2);
    const tools = await contrastResults(page, '[aria-label="Ideas for tools"]');
    expect(tools.failing, 'the ideas sheet').toEqual([]);
    expect(
      tools.unmeasured.every((t) => t.includes('.leading-normal')),
      'only the ideas’ paragraphs',
    ).toBe(true);
  });
}

// The rows' run states (#391): the outlined Find, a failed search's Notice, and
// the line saying searching is only on the live site.
for (const scheme of ['light', 'dark'] as const) {
  for (const [name, run] of [
    ['no run', { available: true, state: 'NONE', url: null, jobs: [] }],
    [
      'a failed run',
      {
        available: true,
        state: 'FAILED',
        url: 'https://github.com/jbhirsh/BoardGames/actions/runs/101',
        jobs: [{ name: 'find', state: 'FAILED', summary: 'The search failed.' }],
      },
    ],
    ['a preview', { available: false, state: 'NONE', url: null, jobs: [] }],
  ] as const) {
    test(`the edit sheet keeps a readable contrast with ${name} in the ${scheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
      await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
      await stubOperation(page, 'Games', () => movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }));
      await stubOperation(page, 'FillInRun', () => ({ fillInRun: run }));
      await page.goto('/?q=lost%20cities');
      await page.getByRole('button', { name: 'Edit Lost Cities' }).click();
      await expect(page.getByRole('button', { name: 'Find' })).toBeVisible();
      // axe compares the whole stack of elements under each part of a word, the page behind the
      // sheet's opaque panel included, so a card or the hero reel that ends under a word leaves it
      // "partially obscured" (axe's `elmPartiallyObscuring`). Nothing shows through: the panel is
      // opaque (opacity 1, a solid background in both themes), and a screenshot of the sheet with the
      // page behind visible and hidden is pixel-identical inside it (only the transparent rounded
      // corners differ). So the page is hidden here, and the sheet's own colours are measured.
      await page.evaluate(() => {
        document.getElementById('root')!.style.visibility = 'hidden';
      });
      expect(await contrastResults(page, '[role="dialog"]')).toEqual({ failing: [], unmeasured: [] });
    });
  }
}

// The game night poll page and the sheets over it, in both themes (#291).
for (const scheme of ['light', 'dark'] as const) {
  test(`a poll keeps a readable contrast in the ${scheme} theme, its sheets too`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await stubOperation(page, 'Poll', () => ({
      poll: {
        id: '0123456789abcdef',
        title: 'Game night',
        games: GAMES.slice(0, 3).map((g) => g.slug),
        addedGames: [
          {
            key: 'bgg:266192',
            name: 'Wingspan',
            players: '1–5',
            dur: '1 hr 10 min',
            img: null,
            addedBy: 'Dana',
            awards: [],
          },
        ],
        closesAt: 1_900_000_000_000,
        ballots: [{ name: 'Sam', picks: [GAMES[0].slug, 'bgg:266192'] }],
        mine: { name: 'Jordan', picks: [GAMES[0].slug] },
      },
    }));
    await page.goto('/poll/0123456789abcdef');
    await expect(page.getByRole('heading', { level: 1, name: 'Game night' })).toBeVisible();
    await page.addScriptTag({ content: axe.source });
    const contrast = () =>
      page.evaluate(async () => {
        const { axe: injected } = window as unknown as { axe: Axe };
        await Promise.allSettled(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished),
        );
        const result = await injected.run(document, { runOnly: ['color-contrast'] });
        return result.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')));
      });
    expect(await contrast(), 'the page').toEqual([]);
    await page.getByRole('button', { name: 'Change' }).click();
    await expect(page.getByRole('dialog', { name: "Who's voting?" })).toBeVisible();
    expect(await contrast(), 'the name sheet').toEqual([]);
  });
}
