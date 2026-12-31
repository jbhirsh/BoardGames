// What every area of visual scenarios shares: the scenario type, the shots and helpers more than one uses.
import type { Page, Locator } from '@playwright/test';
import { expect, stubOperation, operationOf } from '../fixtures';
import { artPath } from '../fixtures/files';
import { movedAnswer } from '../games';

/** The Kingdom cards a Dominion table picked, saved before the page opens. */
export async function saveKingdom(page: Page, picks: string[]): Promise<void> {
  await page.addInitScript(
    (value) => localStorage.setItem('gameroom:score:dominion:deal', value),
    JSON.stringify(picks),
  );
}

/** The names this phone remembers (#626), saved before the page opens. */
export async function saveNames(page: Page, names: string[]): Promise<void> {
  await page.addInitScript((list) => localStorage.setItem('gameroom:player-names', JSON.stringify(list)), names);
}

export type Theme = 'light' | 'dark';

/** Why a handwritten scenario exists (ci#317): a state the crawl can't reach (loading, failed, empty) or needs taps. */
export function whyOf(name: string): 'error' | 'empty' | 'loading' | 'filled' {
  if (name.includes('loading')) return 'loading';
  if (/failed|error/.test(name)) return 'error';
  if (name.includes('empty')) return 'empty';
  return 'filled';
}

/** A state to shoot: `open` gets the page there and waits until it's up. */
export interface Scenario {
  name: string;
  open: (page: Page) => Promise<void>;
  /**
   * Only for one-viewport states (the phone's Filters button). No `desktop`: visual review refuses
   * an unpaired desktop shot.
   */
  only?: 'phone';
}

/** The system theme, and Math.random pinned, which picks the random pick and orders the hero. */
export async function prepare(page: Page, theme: Theme): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
}

/** Shoots once stable: hero warmed, images (lazy too) and fonts loaded. Reduced motion holds the reel. */
export async function shoot(page: Page, name: string, fullPage = false): Promise<void> {
  // No loading header in shots, unless the state is loading.
  if (!name.includes('-loading')) await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toHaveCount(0);
  await settle(page);
  // A click can leave a barely taller page a few px down, not every run (Golf pad, 3px). Shoot
  // from the top.
  await page.evaluate(() => {
    if (window.scrollY > 0 && window.scrollY < 8) window.scrollTo({ top: 0, behavior: 'instant' });
  });
  // Two shots must match; a slow engine needs more than 5 s.
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage, timeout: 15_000 });
}

/** Waits until the page has stopped changing on its own (see shoot), for any screenshot. */
export async function settle(page: Page): Promise<void> {
  // The hero marks its list `data-warm` once later covers are asked for; then nothing new starts.
  const reel = page.getByRole('list', { name: /^(Collection|Wishlist) covers$/ });
  if ((await reel.count()) > 0) await expect(reel).toHaveAttribute('data-warm', 'true');
  // A rulebook below the fold draws on its own schedule; wait for the note to go and first page's
  // text.
  await expect(page.getByText('Loading the rulebook…')).toHaveCount(0);
  const drawn = page.getByRole('group', { name: /^Page 1 of \d+$/ });
  if ((await drawn.count()) > 0) await expectFirstPageText(drawn);
  await page.evaluate(async () => {
    for (const img of document.querySelectorAll('img')) img.loading = 'eager';
    await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined)));
    await document.fonts.ready;
    // Let click or hover transitions end: `animations: 'disabled'` cancels them at start, shifting
    // pixels. Loops never end.
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    );
  });
  await repaintPickArt(page);
}

/**
 * WebKit draws the rounded corners of Pick for us's faded covers two ways, about 1 shot in 20
 * apart. Hiding and showing their boxes paints them one way, without moving the page.
 */
async function repaintPickArt(page: Page): Promise<void> {
  await page.getByRole('dialog', { name: 'Pick for us' }).evaluateAll((sheets) => {
    const covers = sheets.flatMap((sheet) => [...sheet.querySelectorAll('img')]);
    const boxes = [...new Set(covers.map((img) => img.parentElement))].filter((box) => box !== null);
    for (const box of boxes) box.style.display = 'none';
    // Laid out without them, so they are painted anew. No frame is waited for: some screens stop the clock.
    void document.body.offsetHeight;
    for (const box of boxes) box.style.removeProperty('display');
  });
}

/** Waits until the rulebook's first page is drawn and its search is ready. */
export async function firstPageDrawn(page: Page): Promise<void> {
  const first = page.getByRole('group', { name: /^Page 1 of \d+$/ });
  await expect(first).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  // Text overlays once drawn. WebKit draws Catan's page in about 3 s, over 15 s on a busy runner.
  await expectFirstPageText(first);
}

/** Waits for the first page's text if near enough to be drawn (within 1000px, PdfReader's `NEAR`). */
async function expectFirstPageText(first: Locator): Promise<void> {
  if (await first.evaluate((el) => el.getBoundingClientRect().top < window.innerHeight + 1000))
    await expect(first.getByText(/\S/).first()).toBeAttached({ timeout: 30_000 });
}

/** Answers every call of one operation with the same data. */
export const answer = (page: Page, operation: string, data: unknown) => stubOperation(page, operation, () => data);

/** BGG's data for the links' game, art from the preview origin (fixtures/files.ts). */
export const CASCADIA_PREVIEW = {
  outcome: 'FOUND',
  details: {
    bggId: 295947,
    name: 'Cascadia',
    year: 2021,
    min: 1,
    max: 4,
    mins: 45,
    desc: 'Draft habitat tiles and wildlife tokens to build the Pacific Northwest.',
    kw: ['family', 'strategy'],
    img: artPath('cascadia'),
    weight: 1.8,
    section: 'strategy',
    summary: 'Build the Pacific Northwest, one habitat at a time.',
    honours: [],
  },
};

/** The table timer's start, which each of its states is shot a known time after (page.clock). */
export const TIMER_START = new Date('2026-12-01T12:00:00Z');

/**
 * Fails the games and cards queries, as no network and nothing saved does: the pages say it didn't load.
 * The cards alone are enough to run a timer.
 */
export async function gamesFail(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      ['Games', 'ApprovedCards'].includes(operationOf(route.request())?.operationName ?? '')
        ? route.abort('failed')
        : route.fallback(),
  );
}

/**
 * Waits until the collection is in: its count, which is there only then. Not
 * visible: a page showing the wishlist keeps the collection mounted, hidden.
 */
export async function collectionIn(page: Page): Promise<void> {
  await expect(page.getByText(/^\d+ games?$/).first()).toBeAttached();
  await namesFitted(page);
}

/**
 * Waits until card names are fitted: fonts in, then two frames with equal size and box.
 * CollectionCard refits after changes and `loadingdone`. No timer.
 */
export async function namesFitted(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const look = () => {
      const names = [...document.querySelectorAll<HTMLElement>('.game-card h3')];
      const fits = names.every((h) => h.scrollHeight <= parseFloat(getComputedStyle(h).lineHeight) * 2.5);
      return { fits, seen: names.map((h) => `${h.className}|${h.clientWidth}|${h.scrollHeight}`).join(',') };
    };
    let before = look();
    for (;;) {
      await frame();
      const now = look();
      if (now.fits && before.fits && now.seen === before.seen) return;
      before = now;
    }
  });
}

/** The owner's edit sheet on Lost Cities with no write-up yet (#391, #456). */
export async function fillingIn(page: Page) {
  await answer(page, 'Session', { session: { admin: true } });
  await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
  await answer(page, 'Games', movedAnswer('lost-cities', { status: 'OWNED', group: 'strat' }));
  await page.goto('/?v=grid&q=lost%20cities');
  await page.getByRole('button', { name: 'Edit Lost Cities' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit Lost Cities' });
  await expect(sheet).toBeVisible();
  await settle(page);
  return sheet;
}

/** The log's plays at and before the held day (PLAY_DAY), as the mockups drew them. */
export const PLAY_DAY = new Date('2026-12-21T20:00:00Z');

/** The day `ago` days before it, as the log keeps it. */
export const playedOn = (ago: number) => new Date(PLAY_DAY.getTime() - ago * 86_400_000).toISOString().slice(0, 10);

export function loggedPlays() {
  const P = (name: string, score: number | null, won = false) => ({ name, score, won });
  const rows: [string, number, ReturnType<typeof P>[]][] = [
    ['7-wonders', 0, [P('Maya', 99, true), P('Jess', 97), P('Sam', 65)]],
    ['azul', 6, [P('Jess', 78, true), P('Sam', 64)]],
    ['bananagrams', 6, [P('Sam', null, true), P('Jess', null), P('Maya', null), P('Leo', null)]],
    ['catan', 14, [P('Leo', null, true), P('Jess', null), P('Sam', null), P('Priya', null)]],
    [
      'codenames',
      22,
      [P('Sam', null, true), P('Leo', null, true), P('Ana', null, true), P('Jess', null), P('Maya', null)],
    ],
    ['7-wonders', 29, [P('Jess', 71, true), P('Maya', 66), P('Sam', 58)]],
    ['azul', 35, [P('Maya', null, true), P('Jess', null)]],
  ];
  return rows.map(([gameId, ago, players], i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    gameId,
    part: '',
    playedOn: playedOn(ago),
    createdAt: 100 - i,
    houseRules: [],
    players,
  }));
}

/** The page as the owner's browser has it: signed in before, and still. */
export async function asOwner(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
}

/** The owner's log page (#627), its plays answered by `plays`, the clock held at PLAY_DAY. */
export async function ownerLog(
  page: Page,
  plays: unknown[] = loggedPlays(),
  path = '/plays',
  heading = 'History',
): Promise<void> {
  await asOwner(page);
  await stubOperation(page, 'Plays', () => ({ plays }));
  await page.clock.install({ time: PLAY_DAY });
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}
