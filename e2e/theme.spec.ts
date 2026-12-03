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

test("follows the system's dark setting with nothing picked", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.getByRole('radio', { name: 'Match system' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => background(page)).toBe(DARK);
});

test("a picked theme wins over the system's and is there from the first paint next time", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect.poll(() => background(page)).toBe(LIGHT);

  // Before any app code runs on the next load, the stored choice is on <html>.
  await page.reload({ waitUntil: 'commit' });
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await expect(page.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => background(page)).toBe(LIGHT);

  // And a page without the toggle keeps it.
  await page.goto('/score/7-wonders');
  await expect.poll(() => background(page)).toBe(LIGHT);
});

for (const width of [390, 700, 1280]) {
  test(`the theme toggle stays clear of the title at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const toggle = (await page.getByRole('radiogroup', { name: 'Colour theme' }).boundingBox())!;
    // The title's text, not its full-width block, is what the toggle must miss.
    const title = await page.getByRole('heading', { level: 1 }).evaluate((h1) => {
      const range = document.createRange();
      range.selectNodeContents(h1);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      return { left, right, top, bottom };
    });
    const apart =
      toggle.y + toggle.height <= title.top || toggle.x >= title.right || toggle.x + toggle.width <= title.left;
    expect(apart, JSON.stringify({ toggle, title })).toBe(true);
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`text keeps a readable contrast in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const url of [
      '/',
      '/?v=grid',
      '/?c=want',
      '/rules/hogwarts-battle',
      '/score/7-wonders',
      '/timer/poetry-for-neanderthals',
      '/first',
      '/word-checker',
    ]) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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
    }
  });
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
    await page.getByRole('button', { name: /^Show details for Lost Cities/ }).click();
    await page.getByRole('button', { name: 'Edit Lost Cities' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit Lost Cities' });
    const review = edit.getByRole('button', { name: 'Review' });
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
    await expect(sheet.getByRole('region', { name: 'Ideas for tools' }).getByRole('listitem')).toHaveCount(2);
    expect(await contrastResults(page, '[aria-label="Write-up: Lost Cities"]'), 'the sheet and its ideas').toEqual({
      failing: [],
      unmeasured: [],
    });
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
      await page.getByRole('button', { name: /^Show details for Lost Cities/ }).click();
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
