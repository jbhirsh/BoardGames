import type { Locator, Page } from '@playwright/test';
import {
  expect,
  CHAT_ANSWER,
  authRefusal,
  openGameEnd,
  openRuleHelper,
  openSetup,
  operationOf,
  refusal,
  stubAuth,
  stubOperation,
} from './fixtures';
import { artPath } from './fixtures/files';
import { coverUrl, serveCovers } from './covers';
import { GAMES, LOST_CITIES_DRAFT, LOST_CITIES_IDEAS, movedAnswer } from './games';
import {
  CUSTOM,
  GAMES_ACROSS,
  GAMES_ADJUSTED,
  GAMES_WHO_WON,
  HOWTO,
  HOWTO_LAID_OUT,
  NONE,
  QUEST,
  owned,
  SCOREBOARD,
  SCORING,
  LONG_MARK,
  SCORING_LONG,
  SCORING_QUOTES,
  SETUP,
  SHEET,
  SETUP_FACTS,
  TEAMS,
  allParts,
  withCards,
} from './cards';
import { saveAzul } from './azul';
import { saveTable } from './table';
import { fill, sheet, showResults, square, totals } from './scoreSheet';

/**
 * Visual regression's pages and states, in WebKit. Every scenario in a `group` is shot by
 * visual.spec.ts in both themes on desktop and iPhone. CI shoots into /visual-shots and visual
 * review compares with main's; merging accepts.
 */

/** Bananagrams' rules page with its word checker open. */
async function openWordChecker(page: Page): Promise<void> {
  await page.goto('/rules/bananagrams');
  await page.getByRole('button', { name: 'Word Checker', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Word Checker' })).toBeVisible();
}

/** The Kingdom cards a Dominion table picked, saved before the page opens. */
async function saveKingdom(page: Page, picks: string[]): Promise<void> {
  await page.addInitScript(
    (value) => localStorage.setItem('gameroom:score:dominion:deal', value),
    JSON.stringify(picks),
  );
}

/** How many are playing at a Card Deck table (the deck's, or `card-deck.<game>`), saved before the page opens. */
async function saveCount(page: Page, key: string, players: number): Promise<void> {
  await page.addInitScript(
    ([k, value]) => localStorage.setItem(k, value),
    [`gameroom:players:${key}`, JSON.stringify({ players, part: null })],
  );
}

/** The names this phone remembers (#626), saved before the page opens. */
async function saveNames(page: Page, names: string[]): Promise<void> {
  await page.addInitScript((list) => localStorage.setItem('gameroom:player-names', JSON.stringify(list)), names);
}

/** Catan's list of what differs from our box, opened from the Rule Helper row. */
async function openAdjustedList(page: Page): Promise<void> {
  await stubOperation(page, 'Games', () => GAMES_ADJUSTED);
  await page.goto('/rules/catan?p=4');
  await openRuleHelper(page);
  await firstPageDrawn(page);
  await page.getByRole('button', { name: 'Adjusted for our box' }).click();
  await expect(page.getByRole('dialog', { name: 'Our older box' })).toBeVisible();
}

/** Fixture Quest's setup card, its one step's quote running from page 5 to page 6. */
async function openAcross(page: Page): Promise<void> {
  await stubOperation(page, 'Games', () => GAMES_ACROSS);
  await page.goto(`/rules/${QUEST}`);
  await openSetup(page);
  await firstPageDrawn(page);
}

const KINGDOM = ['Cellar', 'Militia', 'Market', 'Gardens', 'Moat', 'Witch', 'Bandit', 'Mine', 'Village', 'Smithy'];
const INTRIGUE_KINGDOM = [...KINGDOM.filter((n) => !['Moat', 'Witch', 'Mine'].includes(n)), 'Mill', 'Nobles', 'Duke'];

/** Dominion's setup card, then Choose Kingdom cards with ten in the hand (on Intrigue, both sets'). */
async function openKingdom(page: Page, { intrigue = false, picked = true } = {}): Promise<Locator> {
  await saveKingdom(page, picked ? (intrigue ? INTRIGUE_KINGDOM : KINGDOM) : []);
  await page.goto(intrigue ? '/rules/dominion/intrigue?p=3' : '/rules/dominion?p=3');
  await openSetup(page);
  // Intrigue's own card has no new-player switch.
  if (!intrigue) await page.getByRole('button', { name: 'Experienced' }).click();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).click();
  const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
  // A card says its cost until its picture is in.
  await expect(panel.getByText(/^Costs \d$/)).toHaveCount(0);
  return panel;
}

/** Catan's three players started, the first one a city up. */
async function openCatan(page: Page): Promise<void> {
  await page.goto('/score/catan');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Add a city for Player 1' }).click();
}

/** Love Letter with four named players, saved, then the given taps. */
async function openLoveLetter(page: Page, taps: string[]): Promise<void> {
  await page.goto('/score/love-letter');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Add player' }).click();
  await page.getByRole('button', { name: 'Add player' }).click();
  for (const [i, name] of ['Ana', 'Ben', 'Cy', 'Di'].entries())
    await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  for (const tap of taps) await page.getByRole('button', { name: tap }).click();
}

/** Cards Against Humanity for four, a round in and the next winner picked, with End game under them. */
async function openWhoWon(page: Page): Promise<void> {
  await stubOperation(page, 'Games', () => GAMES_WHO_WON);
  await page.goto('/score/cards-against-humanity');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // No setup card, so it opens on two.
  await page.getByRole('button', { name: 'Add player' }).click();
  await page.getByRole('button', { name: 'Add player' }).click();
  for (const [i, name] of ['Ana', 'Ben', 'Cy', 'Di'].entries())
    await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  const won = page.getByRole('group', { name: 'Who won the black card?' });
  await won.getByRole('button', { name: 'Ben' }).click();
  await page.getByRole('button', { name: 'Add round 1' }).click();
  await won.getByRole('button', { name: 'Cy' }).click();
  await expect(page.getByRole('button', { name: 'End game' })).toBeVisible();
}

/** The owner on a score pad (#627): her browser and session, LogPlay answering `logged`, the clock held. */
async function ownerPad(page: Page, logged: unknown): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'LogPlay', () => logged);
  await page.clock.install({ time: TIMER_START });
}

/** A route still answers while the context is offline: this cuts the play's save off as the network would. */
async function cutOffSaves(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      (route.request().postDataJSON() as { operationName?: string } | null)?.operationName === 'LogPlay'
        ? route.abort('internetdisconnected')
        : route.fallback(),
  );
}

/**
 * Stops the saved line's fade (SAVED_LINE_MS) from starting. Otherwise the keyboard walk, run
 * after the shot, can lose Undo on a slow runner.
 */
async function keepSavedLine(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, ms?: number) => (ms === 3000 ? 0 : later(run, ms))) as typeof setTimeout;
  });
}

/** Ana's winning token, with the clock stopped first, so the saved line can't fade before its shot. */
async function winHeld(page: Page): Promise<void> {
  await page.clock.pauseAt(new Date(TIMER_START.getTime() + 3_600_000));
  await page.getByRole('button', { name: 'Set Ana to 4 tokens' }).click();
}

/** Analyze Me with Ana, Ben and Cy, saved, then the given taps. */
async function openAnalyzeMe(page: Page, taps: string[]): Promise<void> {
  await page.goto('/score/analyze-me');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const [i, name] of ['Ana', 'Ben', 'Cy'].entries()) await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  for (const tap of taps) await page.getByRole('button', { name: tap }).click();
}

/** Taboo for Owls and Team 2: a turn each, then (`won`) the game's last, ending 7 to 3. */
async function playTaboo(page: Page, won: boolean): Promise<void> {
  await page.goto('/score/taboo');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByLabel('Team 1 name').fill('Owls');
  if (won) for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Fewer turns' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const guess = async (n: number) => {
    for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'More Guessed' }).click();
  };
  await guess(won ? 7 : 5);
  await page.getByRole('button', { name: /^End turn/ }).click();
  await guess(won ? 3 : 4);
  if (won) await page.getByRole('button', { name: /^End turn/ }).click();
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

const registered = new Map<string, string>();

/**
 * Declares a group of scenarios, which visual.spec.ts shoots, on both viewports. A repeated name
 * throws, as its shots would overwrite.
 */
function group(label: string, scenarios: Scenario[]): Scenario[] {
  for (const { name } of scenarios) {
    const first = registered.get(name);
    if (first !== undefined)
      throw new Error(`Scenario "${name}" is in both ${first} and ${label}: names are shot file names.`);
    registered.set(name, label);
  }
  ALL.push(...scenarios);
  return scenarios;
}

const ALL: Scenario[] = [];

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
}

/** Waits until the rulebook's first page is drawn and its search is ready. */
async function firstPageDrawn(page: Page): Promise<void> {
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

/** Answers every dictionary lookup with one English noun sense. */
async function stubDefinition(page: Page, definition: string): Promise<void> {
  const body = JSON.stringify({ en: [{ partOfSpeech: 'Noun', language: 'English', definitions: [{ definition }] }] });
  await page.route('https://en.wiktionary.org/api/rest_v1/page/definition/*', (route) =>
    route.fulfill({ contentType: 'application/json', body }),
  );
}

/** The core pages. */
group('CORE', [
  {
    name: 'rules',
    open: async (page) => {
      await page.goto('/rules/catan');
      await firstPageDrawn(page);
    },
  },
  {
    // Where the owner's box differs from the rulebook: the Rule Helper's row.
    name: 'rules-adjusted',
    open: async (page) => {
      await stubOperation(page, 'Games', () => GAMES_ADJUSTED);
      await page.goto('/rules/catan?p=4');
      await openRuleHelper(page);
      await firstPageDrawn(page);
    },
  },
  { name: 'rules-adjusted-list', open: (page) => openAdjustedList(page) },
  {
    // A quote that a page break cuts (#594), in the reader where its two pages meet. Its chip on a setup step is
    // in the generated shots (e2e/cards.ts's SETUP_CUT).
    name: 'rules-quote-pages-reader',
    open: async (page) => {
      await openAcross(page);
      await page.getByRole('link', { name: /pages 5 to 6/ }).click();
      const second = page
        .getByRole('group', { name: 'Page 6 of 6' })
        .getByText('and repels barbarian attackers without moving.', { exact: true });
      await expect(second).toBeInViewport();
      await settle(page);
    },
  },
  {
    // The table saved on a version: title, line and rulebook are its, the picker gone.
    name: 'rules-version-saved',
    open: async (page) => {
      await saveTable(page, 'catan', 4);
      await page.goto('/rules/catan/cities-and-knights');
      await expect(page.getByRole('heading', { level: 1, name: 'Cities & Knights' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
]);

/** The collection's card grid and one award list, asked as a grid since phones open on lines. */
group('GRID', [
  {
    name: 'home-grid',
    open: async (page) => {
      await page.goto('/?v=grid');
      await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
      await collectionIn(page);
    },
  },
  {
    // A card's award pill, on its art, open to its list (#324). Popover
    // closes on scroll, so the card is scrolled to before the pill is pressed.
    name: 'card-awards-open',
    open: async (page) => {
      await page.goto('/?v=grid');
      const pill = page.getByRole('button', { name: /^Ticket to Ride: \d+ awards?, show which$/ });
      await pill.scrollIntoViewIfNeeded();
      await pill.click();
      await expect(page.getByRole('group', { name: /^Ticket to Ride: \d+ awards?$/ })).toBeVisible();
    },
  },
  {
    // A tap on a card opens its pop-up, and the cards behind it don't move.
    name: 'card-more-open',
    open: async (page) => {
      await page.goto('/?v=grid');
      const soon = page.getByRole('region', { name: 'Coming Soon' });
      await scrollToStart(soon);
      await soon.getByRole('heading', { level: 3, name: /Arkham Horror: Remastered/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  {
    // The right half of the cover pages the card to the game inside it.
    name: 'card-pager-addon',
    open: async (page) => {
      await page.goto('/?v=grid');
      const soon = page.getByRole('region', { name: 'Coming Soon' });
      await scrollToStart(soon);
      await soon
        .getByRole('button', { name: /^Next: / })
        .first()
        .click();
      await expect(soon.getByRole('heading', { level: 3, name: /Dunwich Horror/ })).toBeVisible();
    },
  },
]);

/** Answers every call of one operation with the same data. */
const answer = (page: Page, operation: string, data: unknown) => stubOperation(page, operation, () => data);

/** BGG's data for the links' game, art from the preview origin (fixtures/files.ts). */
const CASCADIA_PREVIEW = {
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

/** One of several BoardGameGeek games sharing a name, as the owner's match sheet lists them, art from the preview origin. */
const MATCH = (year: number) => ({
  ...CASCADIA_PREVIEW.details,
  bggId: year,
  year,
  weight: null,
  summary: `The ${year} edition: draft habitat tiles and wildlife tokens.`,
});

/** The owner's box art picker (#408): English editions of one game, drawn covers from the preview origin (covers.ts). */
const EDITIONS = {
  outcome: 'found',
  covers: [
    { imageId: 11, thumbnail: coverUrl('wide', 0), name: 'Faraway', year: 2021, main: true },
    { imageId: 12, thumbnail: coverUrl('tall', 1), name: 'Faraway, second printing', year: 2022, main: false },
    { imageId: 13, thumbnail: coverUrl('square', 2), name: 'Faraway, deluxe', year: 2023, main: false },
    { imageId: 14, thumbnail: coverUrl('tall', 3), name: 'Faraway, retail', year: 2024, main: false },
  ],
};

/** The add form, looked up, with the picker's answer to `covers` (stubbed, or never answered when null). */
async function openAddPicker(page: Page, covers: unknown): Promise<void> {
  await answer(page, 'Session', { session: { admin: true } });
  await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
  await answer(page, 'PreviewGame', {
    previewGame: { ...CASCADIA_PREVIEW, details: { ...CASCADIA_PREVIEW.details, name: 'Faraway', bggId: 385761 } },
  });
  if (covers === null) {
    await page.route(
      (url) => url.pathname === '/api/graphql',
      (route) =>
        operationOf(route.request())?.operationName === 'BoxArtCovers'
          ? new Promise(() => undefined)
          : route.fallback(),
    );
  } else await answer(page, 'BoxArtCovers', { boxArtCovers: covers });
  await serveCovers(page);
  await page.goto('/?c=want&v=grid');
  const form = page.getByRole('form', { name: 'Add a game' });
  await form.getByLabel('Game').fill('Faraway');
  await form.getByRole('button', { name: 'Look up' }).click();
}

/** Opens the Box art sheet from the match card's cover. */
const openArtSheet = async (page: Page, game = 'Faraway') => {
  await page.getByRole('button', { name: `Change box art for ${game}` }).click();
  await expect(page.getByRole('dialog', { name: 'Box art' })).toBeVisible();
};

/** Opens the Add picker on Faraway's editions, its Box art sheet, and the second printing; returns the framing preview. */
const openFarawayPreview = async (page: Page) => {
  await openAddPicker(page, EDITIONS);
  await openArtSheet(page);
  await page.getByRole('radio', { name: 'Faraway, second printing (2022)' }).check();
  const preview = page.getByRole('slider', { name: 'Frame the box art for Faraway' });
  await expect(preview.getByRole('presentation')).toBeVisible();
  return preview;
};

/** The owner's box art picker in every state. */
group('BOX_ART_PICKER', [
  {
    name: 'box-art-picker-loading',
    open: async (page) => {
      await openAddPicker(page, null);
      await openArtSheet(page);
      await expect(page.getByText('Looking up the covers…')).toBeVisible();
    },
  },
  {
    name: 'box-art-picker-covers',
    open: async (page) => {
      await openAddPicker(page, EDITIONS);
      await openArtSheet(page);
      const strip = page.getByRole('radiogroup', { name: 'Box art for Faraway' });
      await expect(strip.getByRole('radio')).toHaveCount(4);
      await strip.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'box-art-picker-framing',
    open: async (page) => {
      const preview = await openFarawayPreview(page);
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await preview.press('ArrowDown');
      await preview.scrollIntoViewIfNeeded();
    },
  },
  {
    // Zoomed out past filling: the whole cover inside the square, its border showing.
    name: 'box-art-picker-whole-cover',
    open: async (page) => {
      const preview = await openFarawayPreview(page);
      const out = page.getByRole('button', { name: 'Zoom out' });
      while (await out.isEnabled()) await out.click();
      await preview.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'box-art-picker-none',
    open: async (page) => {
      await openAddPicker(page, { outcome: 'none', covers: [] });
      await openArtSheet(page);
      await expect(page.getByRole('radiogroup', { name: 'Box art for Faraway' })).toHaveCount(0);
      await expect(page.getByText(/keeps its main image/)).toBeVisible();
    },
  },
  {
    name: 'box-art-picker-failed',
    open: async (page) => {
      await openAddPicker(page, { outcome: 'unavailable', covers: [] });
      await openArtSheet(page);
      const retry = page.getByRole('button', { name: 'Try again' });
      await expect(retry).toBeVisible();
      await retry.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'box-art-picker-edit',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await answer(page, 'BoxArtCovers', { boxArtCovers: EDITIONS });
      await serveCovers(page);
      await page.goto('/?c=want&v=grid');
      await page
        .getByRole('button', { name: /^Edit / })
        .first()
        .click();
      await page.getByRole('button', { name: /^Change box art for / }).click();
      const strip = page.getByRole('radiogroup', { name: /^Box art for / });
      await expect(strip.getByRole('radio')).toHaveCount(4);
    },
  },
]);

/** A poll of the shelf's first three games, closing on a fixed day so its date never moves. */
const pollOf = (over: Record<string, unknown> = {}) => ({
  id: '0123456789abcdef',
  title: 'Game night',
  games: GAMES.slice(0, 3).map((g) => g.slug),
  addedGames: [],
  closesAt: Date.UTC(2030, 0, 8, 12),
  ballots: [
    { name: 'Sam', picks: [GAMES[0].slug, GAMES[1].slug] },
    { name: 'Priya', picks: [GAMES[0].slug] },
    { name: 'Alex', picks: [GAMES[0].slug, GAMES[2].slug] },
  ],
  mine: null,
  ...over,
});
const WINGSPAN = {
  key: 'bgg:266192',
  name: 'Wingspan',
  players: '1–5',
  dur: '1 hr 10 min',
  img: null,
  addedBy: 'Dana',
  awards: [{ name: 'Kennerspiel des Jahres', year: 2019, result: 'Winner' }],
};

/** The poll's page, its Poll answered with `poll` (or with what the test says), signed out as a friend is. */
const pollPage = (poll: unknown, extra?: (page: Page) => Promise<void>) => async (page: Page) => {
  await stubOperation(page, 'Poll', () => poll);
  await extra?.(page);
  await page.goto('/poll/0123456789abcdef');
  // The loading header is a heading too (sr-only), so a heading alone says nothing about the poll having arrived.
  await expect(page.getByText('Loading…')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

/** The poll's writes failing, and its link closed, as a poll's states need them. */
const failBallots = (page: Page) =>
  stubOperation(page, 'SetBallot', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
const closedPoll = (page: Page) =>
  stubOperation(page, 'Poll', () => refusal(404, 'NOT_FOUND', 'This poll has closed, or the link is wrong'));
const wingspanSearch = (page: Page) =>
  answer(page, 'SearchPollGames', {
    searchPollGames: [
      {
        id: 266192,
        name: 'Wingspan',
        year: 2019,
        players: '1–5',
        dur: '1 hr 10 min',
        desc: 'Attract a beautiful and diverse collection of birds to your wildlife preserves.',
        img: null,
      },
      {
        id: 300000,
        name: 'Wingspan: Oceania Expansion',
        year: 2020,
        players: '1–5',
        dur: '1 hr',
        desc: 'Adds birds from Oceania, a new bonus card type and more.',
        img: null,
      },
    ],
  });

/** The table timer's start, which each of its states is shot a known time after (page.clock). */
const TIMER_START = new Date('2026-12-01T12:00:00Z');

/** Poetry's timer with the clock stopped before tapping, then exactly N seconds run. */
async function timerAt(page: Page, secondsIn: number | null): Promise<void> {
  await page.clock.install({ time: TIMER_START });
  await page.goto('/timer/poetry-for-neanderthals');
  await expect(page.getByRole('heading', { level: 1, name: 'Table Timer' })).toBeVisible();
  if (secondsIn !== null) {
    await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
    await page.getByRole('button', { name: 'Start' }).click();
    await page.clock.runFor(secondsIn * 1000);
  }
}

/** Opens Who goes first and picks a way from its first dropdown. */
async function pickerWay(page: Page, way?: string, path = '/first/poetry-for-neanderthals'): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('button', { name: /Way to pick/ })).toBeVisible();
  if (way) {
    await page.getByRole('button', { name: /Way to pick/ }).click();
    await page.getByRole('button', { name: way, exact: true }).click();
  }
}

/** The table timer's and the first-player picker's states (#422). */
group('TOOLS', [
  {
    name: 'timer-running',
    open: async (page) => {
      await timerAt(page, 48);
      await expect(page.getByRole('timer')).toHaveAccessibleName('0:42');
    },
  },
  {
    name: 'timer-time-up',
    open: async (page) => {
      await timerAt(page, 91);
      await expect(page.getByRole('alertdialog', { name: "Time's up" })).toBeVisible();
    },
  },
  {
    name: 'picker-wheel',
    open: async (page) => {
      await pickerWay(page);
      await expect(page.getByRole('button', { name: 'Spin', exact: true })).toBeVisible();
    },
  },
  {
    name: 'picker-wheel-result',
    open: async (page) => {
      await pickerWay(page);
      await page.getByRole('button', { name: 'Spin' }).click();
      await expect(page.getByRole('status')).toHaveText('Player 1 goes first');
    },
  },
  {
    name: 'picker-wheel-teams',
    open: async (page) => {
      await pickerWay(page, undefined, '/first');
      await page.getByRole('button', { name: /Who: Individual/ }).click();
      await page.getByRole('button', { name: 'Team', exact: true }).click();
      await expect(page.getByRole('button', { name: /2 teams/ })).toBeVisible();
    },
  },
  {
    name: 'picker-way-menu',
    open: async (page) => {
      await pickerWay(page);
      await page.getByRole('button', { name: /Way to pick/ }).click();
      await expect(page.getByRole('button', { name: 'Hot potato' })).toBeVisible();
    },
  },
  {
    name: 'picker-players-menu',
    open: async (page) => {
      await pickerWay(page);
      await page.getByRole('button', { name: /players.*Change/ }).click();
      await expect(page.getByRole('button', { name: 'Add player' })).toBeVisible();
    },
  },
  {
    // Remembered names (#626) under a half-width box: the list keeps 224px, so long names' × stays on screen.
    name: 'picker-players-remembered-names',
    open: async (page) => {
      await saveNames(page, ['Priya', 'Leo', 'Maya', 'Ben', 'Maximiliana Okonkwo-Reed']);
      await pickerWay(page, undefined, '/first');
      await page.getByRole('button', { name: /players.*Change/ }).click();
      await page.getByRole('combobox', { name: 'Player 1 name' }).fill('Sam');
      await page.getByRole('combobox', { name: 'Player 2 name' }).click();
      await expect(page.getByRole('group', { name: 'Recent players' })).toBeVisible();
    },
  },
  { name: 'picker-potato', open: (page) => pickerWay(page, 'Hot potato') },
  { name: 'picker-cards', open: (page) => pickerWay(page, 'Cards') },
  {
    name: 'picker-cards-flipped',
    open: async (page) => {
      await pickerWay(page, 'Cards');
      // Math.random is pinned to 0, so the first card is the 1st: the second turns to Pass it on first.
      await page.getByRole('button', { name: 'Card 2, face down' }).click();
      await page.getByRole('button', { name: 'Card 1, face down' }).click();
      await expect(page.getByRole('status')).toHaveText('Player 2 goes first');
    },
  },
  {
    name: 'picker-fingers',
    open: async (page) => {
      // Clock stopped, so the 3-second hold can't pick a winner mid keyboard walk.
      await page.clock.install({ time: TIMER_START });
      await pickerWay(page, 'Fingers');
      await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
      const pad = page.getByRole('group', { name: 'Touch area' });
      // Spread over the pad by its own size, so no two circles (80px) touch whatever the screen.
      const box = (await pad.boundingBox())!;
      const spots = [
        [0.25, 0.2],
        [0.75, 0.38],
        [0.28, 0.62],
        [0.72, 0.84],
      ] as const;
      for (const [i, [fx, fy]] of spots.entries()) {
        await pad.dispatchEvent('pointerdown', {
          pointerId: i + 1,
          clientX: box.x + box.width * fx,
          clientY: box.y + box.height * fy,
        });
      }
      await expect(page.getByRole('status')).toHaveText('Hold still…');
    },
  },
]);

/** The game night poll page's states (#291). */
group('POLL', [
  { name: 'poll-empty', open: pollPage({ poll: pollOf({ ballots: [] }) }) },
  { name: 'poll-votes', open: pollPage({ poll: pollOf() }) },
  {
    // Who voted, as a press and hold or a Tab shows it.
    name: 'poll-voters',
    open: async (page) => {
      await pollPage({ poll: pollOf() })(page);
      const tick = page.getByRole('button', { name: /^Vote for .*\(3 votes\)/ });
      await tick.focus();
      await tick.press('Shift');
      await tick.dispatchEvent('keyup', { key: 'Tab' });
      await expect(page.getByRole('tooltip')).toBeVisible();
    },
  },
  {
    name: 'poll-mine',
    open: pollPage({ poll: pollOf({ mine: { name: 'Jordan', picks: [GAMES[1].slug, GAMES[2].slug] } }) }),
  },
  {
    name: 'poll-name',
    open: async (page) => {
      await pollPage({ poll: pollOf() })(page);
      await page.getByRole('button', { name: new RegExp(`^Vote for ${GAMES[1].name} `) }).click();
      await expect(page.getByRole('dialog', { name: "Who's voting?" })).toBeVisible();
    },
  },
  {
    name: 'poll-failed',
    open: async (page) => {
      await failBallots(page);
      await pollPage({ poll: pollOf({ mine: { name: 'Jordan', picks: [GAMES[1].slug] } }) })(page);
      await page.getByRole('button', { name: new RegExp(`^Vote for ${GAMES[2].name} `) }).click();
      await expect(page.getByRole('alert')).toContainText("That tick didn't save");
    },
  },
  {
    name: 'poll-added',
    open: pollPage({
      poll: pollOf({
        addedGames: [WINGSPAN],
        ballots: [
          { name: 'Dana', picks: ['bgg:266192', GAMES[0].slug] },
          { name: 'Sam', picks: ['bgg:266192'] },
        ],
      }),
    }),
  },
  {
    name: 'poll-add',
    open: async (page) => {
      await pollPage({ poll: pollOf() }, wingspanSearch)(page);
      await page.getByRole('button', { name: 'Add a game' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add a game' });
      await sheet.getByLabel('Your first name').fill('Dana');
      await sheet.getByLabel('Search').fill('wingspan');
      await sheet.getByRole('button', { name: 'Search' }).click();
      await expect(sheet.getByRole('button', { name: 'Add Wingspan', exact: true })).toBeVisible();
    },
  },
  {
    name: 'poll-closed',
    open: async (page) => {
      await closedPoll(page);
      await page.goto('/poll/0123456789abcdef');
      await expect(page.getByRole('heading', { level: 1, name: /has closed/ })).toBeVisible();
    },
  },
]);

/** The pages the owner's emails open, each read stubbed. */
group('LINKS', [
  {
    name: 'approve-link',
    open: async (page) => {
      await answer(page, 'EmailedSuggestion', {
        emailedSuggestion: {
          suggestion: {
            game: 'Cascadia',
            name: 'Sam',
            note: 'Quick to teach, and we always want another round',
            status: 'PENDING',
          },
          preview: CASCADIA_PREVIEW,
        },
      });
      await answer(page, 'Session', { session: { admin: true } });
      await page.goto('/approve?id=sug-0e2eappr0001');
      await expect(page.getByRole('heading', { name: 'Approve Cascadia?' })).toBeVisible();
    },
  },
  {
    name: 'deny-link',
    open: async (page) => {
      await answer(page, 'EmailedSuggestion', {
        emailedSuggestion: {
          suggestion: { game: 'Cascadia', name: 'Sam', note: '', status: 'PENDING' },
          preview: CASCADIA_PREVIEW,
        },
      });
      await answer(page, 'Session', { session: { admin: true } });
      await page.goto('/deny?id=sug-0e2eappr0001');
      await expect(page.getByRole('heading', { name: 'Deny Cascadia?' })).toBeVisible();
    },
  },
  {
    name: 'approve-link-signed-out',
    open: async (page) => {
      await page.goto('/approve?id=sug-0e2eappr0001');
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    },
  },
]);

/** A passkey's registration options, as Better Auth's passkey plugin answers them. */
export const REGISTER_OPTIONS = {
  challenge: 'ZTJlLWNoYWxsZW5nZS0wMDAx',
  rp: { name: 'The Game Room', id: 'localhost' },
  user: { id: 'ZTJlLXVzZXItMDAwMQ', name: 'Jess', displayName: 'Jess' },
  pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
  timeout: 60000,
  attestation: 'none',
  excludeCredentials: [],
  authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
};

/**
 * The owner adding a passkey, WebAuthn answered at once (a shot-only stand-in; phone.spec.ts uses
 * the virtual authenticator). `refuse` says one is already held.
 */
async function addPasskeyAnswered(page: Page, refuse = false): Promise<void> {
  await page.addInitScript((refuse) => {
    const bytes = () => new Uint8Array([1, 2, 3, 4]).buffer;
    const credential = {
      id: 'AQIDBA',
      rawId: bytes(),
      type: 'public-key',
      authenticatorAttachment: 'platform',
      response: { clientDataJSON: bytes(), attestationObject: bytes(), getTransports: () => ['internal'] },
      getClientExtensionResults: () => ({}),
    };
    if (typeof window.PublicKeyCredential !== 'function') {
      const StandIn = class {
        static isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(true);
        static isConditionalMediationAvailable = () => Promise.resolve(false);
      };
      Object.defineProperty(window, 'PublicKeyCredential', { value: StandIn, configurable: true, writable: true });
    }
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: () =>
          refuse
            ? Promise.reject(new DOMException('The authenticator was previously registered', 'InvalidStateError'))
            : Promise.resolve(credential),
        get: () => Promise.resolve(null),
      },
    });
  }, refuse);
  await stubAuth(page, '/passkey/generate-register-options', () => REGISTER_OPTIONS);
  await stubAuth(page, '/passkey/verify-registration', () => ({ id: 'passkey-1' }));
}

/** What client/passkeyHere.ts stored on an earlier visit: this device has a passkey. */
async function passkeyRemembered(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('gameroom:passkey', '1');
  });
}

/** Better Auth's session for another Google account. */
const anotherAccount = () => ({ user: { email: 'sam.rivera@gmail.com' }, session: {} });
/** Better Auth's answer to adding a passkey on a session over a day old. */
const notFresh = () => authRefusal(403, 'SESSION_NOT_FRESH');

/** /sign-in's states (components/SignInPage.tsx). */
group('SIGN_IN', [
  {
    name: 'sign-in',
    open: async (page) => {
      await page.goto('/sign-in');
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    },
  },
  {
    name: 'sign-in-error',
    open: async (page) => {
      await page.goto('/sign-in?error=access_denied');
      await expect(page.getByRole('alert')).toHaveText('Signing in with Google was cancelled.');
      await expect(page).toHaveURL(/\/sign-in$/);
    },
  },
  {
    name: 'sign-in-other-account',
    open: async (page) => {
      await stubAuth(page, '/get-session', anotherAccount);
      await page.goto('/sign-in');
      await expect(page.getByText(/You're signed in as sam\.rivera@gmail\.com/)).toBeVisible();
    },
  },
  {
    name: 'sign-in-owner',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await page.goto('/sign-in');
      await expect(page.getByRole('button', { name: 'Add a passkey on this device' })).toBeVisible();
    },
  },
  {
    name: 'sign-in-passkey-added',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await addPasskeyAnswered(page);
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
      await expect(page.getByText('Passkey added. Next time, sign in with Face ID.')).toBeVisible();
    },
  },
  {
    name: 'sign-in-passkey-already-here',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await addPasskeyAnswered(page, true);
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
      await expect(page.getByText('This device already has a passkey. Next time, sign in with Face ID.')).toBeVisible();
    },
  },
  {
    name: 'sign-in-owner-passkey-known',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await passkeyRemembered(page);
      await page.goto('/sign-in');
      await expect(page.getByText('This device has a passkey. Next time, sign in with Face ID.')).toBeVisible();
    },
  },
  {
    name: 'sign-in-old-session',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await stubAuth(page, '/passkey/generate-register-options', notFresh);
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
      await expect(page.getByText(/Adding a passkey needs a sign-in from today/)).toBeVisible();
      // Move the pointer away: the notice moves the button, and WebKit un-hovers late, racing the shot.
      await page.mouse.move(0, 0);
    },
  },
]);

/** Holds the games query forever, showing grey placeholders. */
async function gamesNeverAnswer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      operationOf(route.request())?.operationName === 'Games' ? new Promise<void>(() => {}) : route.fallback(),
  );
}

/**
 * Fails the games and cards queries, as no network and nothing saved does: the pages say it didn't load.
 * The cards alone are enough to run a timer.
 */
async function gamesFail(page: Page): Promise<void> {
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
async function namesFitted(page: Page): Promise<void> {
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

/** The games query's states: a first visit still waiting for it, and the owner's tools on every entry it brings. */
group('GAMES_STATES', [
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
]);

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

/** The owner's edit sheet on Lost Cities with no write-up yet (#391, #456). */
async function fillingIn(page: Page) {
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

/** A game's setup card (#424): Catan at five (the longest), and every line ticked. */
group('SETUP', [
  { name: 'rules-setup-dominion-kingdom', open: async (page) => void (await openKingdom(page)) },
  // Nothing chosen yet, so no hand.
  {
    name: 'rules-setup-dominion-kingdom-empty',
    open: async (page) => void (await openKingdom(page, { picked: false })),
  },
  {
    name: 'rules-setup-dominion-intrigue-kingdom',
    open: async (page) => void (await openKingdom(page, { intrigue: true })),
  },
  {
    // An 11th card is refused, and the hand is in the list's order: by cost.
    name: 'rules-setup-dominion-kingdom-full',
    open: async (page) => {
      const panel = await openKingdom(page);
      await panel.getByRole('button', { name: 'Sort' }).click();
      await panel.getByRole('menuitemradio', { name: 'Cost, low to high' }).click();
      // The word goes after 4 s, so time stops first.
      await page.clock.install({ time: TIMER_START });
      await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
      await panel.getByRole('button', { name: /^Chapel/ }).click();
      await expect(panel.getByRole('alert')).toBeVisible();
    },
  },
  {
    // A card from the hand up close.
    name: 'rules-setup-dominion-kingdom-card',
    open: async (page) => {
      const panel = await openKingdom(page);
      await panel.getByRole('button', { name: 'Look at Witch' }).click();
      await expect(page.getByRole('dialog', { name: 'Witch, costs 5' })).toBeVisible();
    },
  },
  {
    name: 'rules-setup',
    open: async (page) => {
      await page.goto('/rules/catan?p=5');
      await openSetup(page);
      await expect(page.getByRole('region', { name: 'Setup for Catan' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'rules-setup-experienced',
    open: async (page) => {
      await page.goto('/rules/catan?p=5');
      await openSetup(page);
      await page.getByRole('region', { name: 'Setup for Catan' }).getByRole('button', { name: 'Experienced' }).click();
      await expect(page.getByRole('button', { name: 'Experienced' })).toHaveAttribute('aria-pressed', 'true');
      await firstPageDrawn(page);
    },
  },
]);

/** The rest of the app's states. */
group('MORE', [
  {
    name: 'wishlist',
    open: async (page) => {
      await page.goto('/?c=want');
      await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeVisible();
    },
  },
  {
    // A row with votes: its heart holds the count, as wide as the arrow below it.
    name: 'wishlist-votes',
    open: async (page) => {
      await page.goto('/?c=want');
      const heart = page.getByRole('button', { name: /Vote for Splendor.*3 votes/ });
      await expect(heart).toBeEnabled();
      await heart.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'wishlist-vote-failed',
    open: async (page) => {
      await stubOperation(page, 'Vote', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/?c=want');
      await page.getByRole('button', { name: /Vote for Splendor.*3 votes/ }).click();
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'wish-votes-failed',
    open: async (page) => {
      await stubOperation(page, 'WishlistVotes', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/wish/splendor');
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'wish-failed',
    open: async (page) => {
      await gamesFail(page);
      await page.goto('/wish/splendor');
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'wishlist-grid',
    open: async (page) => {
      await page.goto('/?c=want&v=grid');
      await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeVisible();
    },
  },
  {
    name: 'filter-open',
    open: async (page) => {
      await page.goto('/?d=60&k=strategy');
      await collectionIn(page);
      // The desktop's Keywords menu is the phone's Filters sheet.
      const phone = (page.viewportSize()?.width ?? 0) <= 520;
      if (phone) {
        await page.getByRole('button', { name: /^Filters/ }).click();
        await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
        return;
      }
      await page.getByRole('button', { name: /^Keywords/ }).click();
      await expect(
        page.getByRole('group', { name: 'Play style' }).getByRole('button', { name: 'Strategy', pressed: true }),
      ).toBeVisible();
    },
  },
  {
    // The phone has no number pad of ours (iOS's), so its shot is Filters with Players focused.
    name: 'players-pad',
    open: async (page) => {
      await page.goto('/');
      await collectionIn(page);
      const phone = (page.viewportSize()?.width ?? 0) <= 520;
      if (phone) {
        await page.getByRole('button', { name: /^Filters/ }).click();
        await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
        await page.getByRole('textbox', { name: 'Number of players' }).focus();
        return;
      }
      await page.getByRole('textbox', { name: 'Number of players' }).click();
      await expect(page.getByRole('group', { name: 'Number of players pad' })).toBeVisible();
    },
  },
  {
    name: 'no-results',
    open: async (page) => {
      await page.goto('/?q=zzzzzz');
      await expect(page.getByText('No games match your filters.')).toBeVisible();
    },
  },
  {
    name: 'random-pick',
    open: async (page) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Pick for us' }).click();
      await expect(page.getByRole('dialog', { name: /^Tonight, play/ })).toBeVisible();
    },
  },
  {
    name: 'rules-chat',
    open: async (page) => {
      await page.goto('/rules/catan');
      await page.getByRole('button', { name: 'Ask AI' }).click();
      await page.getByPlaceholder('Ask a question').fill('What happens when a 7 is rolled?');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText(CHAT_ANSWER.replace(/\*\*/g, ''), { exact: true })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'card-deck-players-popup',
    open: async (page) => {
      await page.goto('/rules/card-deck/hearts');
      await expect(page.getByRole('dialog', { name: 'How many are playing?' })).toBeVisible();
      // Wait for the rulebook behind the pop-up, hidden from the accessibility tree.
      await expect(
        page
          .getByRole('group', { name: /^Page 1 of \d+$/, includeHidden: true })
          .getByText(/\S/)
          .first(),
      ).toBeAttached({ timeout: 30_000 });
    },
  },
  {
    name: 'card-deck-overview',
    open: async (page) => {
      await page.goto('/rules/card-deck');
      await expect(page.getByRole('link', { name: /^Euchre/ })).toBeVisible();
    },
  },
  {
    name: 'card-deck-game',
    open: async (page) => {
      await saveCount(page, 'card-deck.hearts', 4);
      await page.goto('/rules/card-deck/hearts');
      await openSetup(page);
      await expect(
        page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true }),
      ).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'house-rules',
    open: async (page) => {
      await page.goto('/rules/hogwarts-battle');
      await page.getByText('House rules').click();
      await expect(page.getByRole('term').filter({ hasText: 'Altered villain setup' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'score-ticket-to-ride',
    open: async (page) => {
      await page.goto('/score/ticket-to-ride');
      await page.getByRole('button', { name: 'Start' }).click();
      await expect(square(page, '1-train routes')).toBeFocused();
    },
  },
  {
    // Europe's own rows, tickets made and one missed, their sum over the keys.
    name: 'score-ticket-to-ride-europe',
    open: async (page) => {
      await page.goto('/score/ticket-to-ride?map=europe');
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, '3-train routes', '1');
      await fill(page, '8-train routes', '1', 'Player 2');
      await fill(page, 'Destination tickets', '12+21-8');
      await expect(totals(page)).toHaveText(['41', '33']);
    },
  },
  {
    // The winner crowned, over the same sheet.
    name: 'score-ticket-to-ride-won',
    open: async (page) => {
      await page.goto('/score/ticket-to-ride?map=europe');
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, '3-train routes', '1');
      await fill(page, '8-train routes', '1', 'Player 2');
      await showResults(page);
      await expect(page.getByText('Player 2 wins.')).toBeVisible();
    },
  },
  {
    // More players than fit across a phone, on the last one's column.
    name: 'score-7-wonders-seven',
    open: async (page) => {
      await page.goto('/score/7-wonders');
      for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Add player' }).click();
      await page.getByRole('button', { name: 'Start' }).click();
      for (const symbol of ['Tablets', 'Compasses', 'Gears']) await fill(page, symbol, '2', 'Player 7');
      await expect(totals(page).last()).toHaveText('26');
    },
  },
  {
    // A row's name tapped, for how it scores.
    name: 'score-7-wonders-row-rules',
    open: async (page) => {
      await page.goto('/score/7-wonders');
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('button', { name: 'Military, how it scores' }).click();
      await expect(page.getByRole('dialog', { name: 'Military' })).toBeVisible();
    },
  },
  {
    // What one round scores, from its name.
    name: 'score-azul-row-rules',
    open: async (page) => {
      await saveAzul(page, 3);
      await page.goto('/score/azul');
      await page.getByRole('button', { name: 'Round 1, how it scores' }).click();
      await expect(page.getByRole('dialog', { name: 'Round 1' })).toBeVisible();
    },
  },
  {
    // Every scoring Kingdom card picked, so each row and the size of the deck shows.
    name: 'score-dominion-kingdom',
    open: async (page) => {
      await saveKingdom(page, ['Gardens', 'Duke', 'Harem (Farm)', 'Mill', 'Nobles']);
      await page.goto('/score/dominion');
      await page.getByRole('button', { name: 'Start' }).click();
      for (const row of ['Provinces', 'Gardens', 'Nobles']) await fill(page, row, '1');
      await fill(page, 'Cards in your deck', '35');
      await expect(totals(page)).toHaveText(['11', '0']);
    },
  },
  {
    name: 'score-catan-setup',
    open: async (page) => {
      await page.goto('/score/catan');
      await expect(page.getByRole('heading', { name: 'Who’s settling?' })).toBeVisible();
    },
  },
  {
    name: 'score-catan',
    open: async (page) => {
      await openCatan(page);
      await expect(page.getByRole('button', { name: 'Undo: Player 1 upgraded to a city' })).toBeVisible();
    },
  },
  {
    name: 'score-catan-dice',
    open: async (page) => {
      await openCatan(page);
      await page.getByRole('radio', { name: 'Dice log' }).click();
      for (const roll of [8, 6, 5, 9, 8, 10, 7, 7])
        await page.getByRole('button', { name: `Rolled ${roll}`, exact: true }).click();
      await expect(page.getByText('7 is on a streak: twice in a row')).toBeVisible();
    },
  },
  {
    name: 'score-catan-won',
    open: async (page) => {
      await openCatan(page);
      for (const award of [/^Longest Road/, /^Largest Army/]) await page.getByRole('button', { name: award }).click();
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Add a card for Player 1' }).click();
      await expect(page.getByRole('status')).toContainText('Player 1 rules the island');
    },
  },
  {
    // A player's round: the tiles they placed on their own wall, and their floor line.
    name: 'score-azul',
    open: async (page) => {
      await saveAzul(page, 3, { tapped: true });
      await page.goto('/score/azul');
      await page.getByRole('button', { name: 'Score round 4' }).click();
      await expect(page.getByRole('group', { name: 'Round 4, Ana' })).toBeVisible();
    },
  },
  {
    // Between rounds, each round's picture the highlighted player's wall after it.
    name: 'score-azul-sheet',
    open: async (page) => {
      await saveAzul(page, 3);
      await page.goto('/score/azul');
      await sheet(page).getByRole('button', { name: /^Cy/ }).click();
      await expect(page.getByRole('img', { name: 'Cy’s wall after round 3' })).toBeVisible();
    },
  },
  {
    // A full row ended the game: the bonuses filled in, and the winner.
    name: 'score-azul-won',
    open: async (page) => {
      await saveAzul(page, 5);
      await page.goto('/score/azul');
      await expect(page.getByRole('status')).toContainText('wins');
    },
  },
  {
    name: 'score-arkham',
    open: async (page) => {
      await page.goto('/score/arkham-horror-remastered');
      await fill(page, 'Doom value', '12', 'Team score');
      await fill(page, 'Terror value', '3', 'Team score');
      await page.keyboard.press('Escape');
      await expect(totals(page)).toHaveText('9');
    },
  },
  {
    name: 'score-love-letter-setup',
    open: async (page) => {
      await page.goto('/score/love-letter');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.getByRole('button', { name: 'Add player' }).click();
      await page.getByLabel('Player 1 name').fill('Ana');
    },
  },
  {
    name: 'score-love-letter',
    open: async (page) => {
      await openLoveLetter(page, ['Set Ana to 2 tokens', 'Set Ben to 1 token']);
      await expect(page.getByRole('group', { name: 'Ana has 2 of 4 tokens' })).toBeVisible();
    },
  },
  {
    name: 'score-love-letter-won',
    open: async (page) => {
      await openLoveLetter(page, ['Set Ana to 4 tokens']);
      await expect(page.getByRole('status')).toContainText('Ana wins.');
    },
  },
  {
    // The owner's pad saving its result to her play log (#627), the line held before it fades.
    name: 'score-play-saved',
    open: async (page) => {
      await ownerPad(page, { logPlay: { id: 'p' } });
      await keepSavedLine(page);
      await openLoveLetter(page, ['Set Ben to 1 token']);
      await winHeld(page);
      await expect(page.getByText('Saved to the log')).toBeVisible();
    },
  },
  {
    name: 'score-play-offline',
    open: async (page) => {
      await ownerPad(page, { logPlay: { id: 'p' } });
      await cutOffSaves(page);
      await openLoveLetter(page, ['Set Ben to 1 token']);
      await page.context().setOffline(true);
      await winHeld(page);
      await expect(page.getByText('Saved on this phone, sends when online')).toBeVisible();
    },
  },
  {
    name: 'score-play-failed',
    open: async (page) => {
      await ownerPad(page, refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await openLoveLetter(page, ['Set Ben to 1 token']);
      await winHeld(page);
      await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    },
  },
  {
    name: 'score-analyze-me',
    open: async (page) => {
      await openAnalyzeMe(page, ['Ana: Play', 'Ana: Work', 'Ben: Social', 'Cy: Play', 'Cy: Work', 'Cy: Private']);
      await expect(page.getByRole('group', { name: 'Ana has 2 of 4 categories' })).toBeVisible();
    },
  },
  {
    name: 'score-analyze-me-rules',
    open: async (page) => {
      await openAnalyzeMe(page, ['Ana: Play']);
      await page.getByRole('button', { name: 'Scoring Rules' }).click();
      await expect(page.getByRole('link', { name: 'Rulebook, p.4' }).first()).toBeVisible();
    },
  },
  {
    name: 'score-analyze-me-won',
    open: async (page) => {
      await openAnalyzeMe(page, ['Ana: Play', 'Ana: Work', 'Ana: Social', 'Ana: Private']);
      await expect(page.getByRole('status')).toContainText('Ana wins.');
    },
  },
  {
    name: 'score-campaign',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await expect(page.getByText('Floor 1 is next')).toBeVisible();
    },
  },
  {
    name: 'score-campaign-floor',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await page.getByRole('button', { name: /Floor 1\s*Record/ }).click();
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('button', { name: 'Yes' }).click();
      await sheet.getByRole('button', { name: 'HI ZEV!, 1 XP' }).click();
      await expect(sheet.getByRole('button', { name: 'Save floor' })).toBeVisible();
    },
  },
  {
    name: 'score-campaign-defeat',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await page.getByRole('button', { name: /Floor 1\s*Record/ }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'No' }).click();
      await expect(page.getByRole('button', { name: 'Repeat Floor 1' })).toBeVisible();
    },
  },
  {
    name: 'score-campaign-benefits',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await page.getByRole('button', { name: /^Benefits/ }).click();
      await expect(page.getByRole('dialog').getByText('Spendable XP')).toBeVisible();
    },
  },
  {
    name: 'score-taboo',
    open: async (page) => {
      await playTaboo(page, false);
    },
  },
  {
    name: 'score-taboo-won',
    open: async (page) => {
      await playTaboo(page, true);
      await expect(page.getByRole('status')).toContainText('Owls won.by 4 points');
    },
  },
  {
    name: 'score-poetry-two',
    open: async (page) => {
      await page.goto('/score/poetry-for-neanderthals');
      await page.getByRole('switch', { name: 'Two players' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'More 3-point phrase' }).click();
      await page.getByRole('button', { name: 'More Skipped' }).click();
      await page.getByRole('button', { name: /^End turn/ }).click();
      await expect(page.getByLabel('Player 1: 8')).toBeVisible();
    },
  },
  {
    name: 'score-poetry-two-won',
    open: async (page) => {
      await page.goto('/score/poetry-for-neanderthals');
      await page.getByRole('switch', { name: 'Two players' }).click();
      await page.getByRole('button', { name: 'Fewer turns' }).click();
      await page.getByRole('button', { name: 'Fewer turns' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'More 3-point phrase' }).click();
      await page.getByRole('button', { name: /^End turn/ }).click();
      await page.getByRole('button', { name: 'End the game' }).click();
      await expect(page.getByRole('status')).toContainText('Player 1 Is So-So At Make Words');
    },
  },
  { name: 'score-who-won', open: openWhoWon },
  {
    name: 'score-hearts',
    open: async (page) => {
      await page.goto('/score/card-deck/hearts');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      for (const [i, name] of ['Ana', 'Ben', 'Cy'].entries()) await page.getByLabel(`Player ${i + 1} name`).fill(name);
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('spinbutton', { name: 'Ana' }).fill('13');
      await page.getByRole('spinbutton', { name: 'Ben' }).fill('9');
      await page.getByRole('spinbutton', { name: 'Cy' }).fill('4');
      await page.getByRole('button', { name: /^Add hand/ }).click();
      await expect(page.getByRole('table', { name: 'Scores by hand' })).toBeVisible();
      // Scrolling into view depends on when fonts land; the shot is always the pad's foot.
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForFunction(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1);
    },
  },
  {
    name: 'word-checked',
    open: async (page) => {
      await stubDefinition(page, 'A curved fruit.');
      await openWordChecker(page);
      await page.getByPlaceholder('Enter a word...').fill('banana');
      await page.getByRole('button', { name: 'Check', exact: true }).click();
      await expect(page.getByText('A curved fruit.')).toBeVisible();
    },
  },
  {
    name: 'not-found',
    open: async (page) => {
      await page.goto('/no-such-page');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    },
  },
]);

/** The owner's edit sheet on Lost Cities with cards `parts` (#517), Setup and score row in view. */
async function cardsEdit(page: Page, parts: ReturnType<typeof allParts>) {
  await answer(page, 'GameCards', { gameCards: parts });
  const sheet = await fillingIn(page);
  await expect(sheet.getByText('Setup and score')).toBeVisible();
  await sheet.getByText('Setup and score').scrollIntoViewIfNeeded();
  return sheet;
}

/** The review sheet over it, with the part named `open` ('Setup', 'Scoring Rules', ...) opened. */
async function cardsReview(page: Page, calculator: unknown, open: string) {
  const sheet = await cardsEdit(page, allParts(calculator, 'draft'));
  await sheet.getByRole('button', { name: 'Review', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await expect(review).toBeVisible();
  // The part's own heading button: the first whose words begin with `open` (Approve and Discard begin otherwise).
  for (const button of await review.getByRole('button').all()) {
    if ((await button.innerText()).trim().startsWith(open)) {
      await button.click();
      break;
    }
  }
  await settle(page);
}

/** The review sheet's sample score sheet with its keys open, which sit under it in the pop-up. */
async function cardsReviewSheetPad(page: Page) {
  await cardsReview(page, SHEET, 'Score Calculator');
  const preview = page.getByRole('group', { name: 'Live preview' });
  await preview.getByRole('button', { name: 'Start' }).click();
  await preview.getByTestId('score-keys').scrollIntoViewIfNeeded();
  await settle(page);
}

/** The review sheet: a rule citing four quotes, two of them folded (#594), then one marked too long (#696). */
async function cardsReviewQuotes(page: Page) {
  const rules = [
    SCORING_QUOTES.rules[0]!,
    { ...SCORING_LONG.rules[0]!, id: 'r2' },
    { ...SCORING_QUOTES.rules[1]!, id: 'r3' },
  ];
  const scoring = { ...owned('scoring', { rules }, 'draft'), tooLong: [{ ...LONG_MARK[0]!, line: 'r2' }] };
  const parts = allParts(SCOREBOARD, 'draft').map((c) => (c.kind === 'scoring' ? scoring : c));
  const sheet = await cardsEdit(page, parts);
  await sheet.getByRole('button', { name: 'Review', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: /^Scoring Rules/ }).click();
  await expect(review.getByText('2 more quotes')).toBeVisible();
  await expect(review.getByText(LONG_MARK[0]!.note)).toBeVisible();
  await settle(page);
}

/** The review sheet's Setup with its facts about who starts and timing, read or `editing` (#575). */
async function cardsReviewSetup(page: Page, editing: boolean) {
  const parts = allParts(SHEET, 'draft').map((c) => (c.kind === 'setup' ? owned('setup', SETUP_FACTS, 'draft') : c));
  const sheet = await cardsEdit(page, parts);
  await sheet.getByRole('button', { name: 'Review', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await review.getByRole('button', { name: /^Setup/ }).click();
  const facts = review.getByRole('region', { name: 'Start and timer' });
  await expect(facts).toBeVisible();
  if (editing) await review.getByRole('button', { name: 'Edit setup' }).click();
  await facts.scrollIntoViewIfNeeded();
  await settle(page);
}

/** The shelf game only its approved cards draw (#517), its Score Calculator `calculator`. */
async function cardsScore(page: Page, calculator: unknown) {
  await answer(page, 'Games', withCards(['setup', SETUP], ['scoring', SCORING], ['calculator', calculator]));
  await page.goto(`/score/${QUEST}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true })).toBeVisible();
}

/** The game's rules page with its Rule Helper open, the cards `parts` drawn (#426). */
async function helperOpen(page: Page, ...parts: Parameters<typeof withCards>) {
  await answer(page, 'Games', withCards(...parts));
  await page.goto(`/rules/${QUEST}`);
  // A setup card that asks for a count opens the helper by itself: open it only when it is shut.
  await openRuleHelper(page);
  // Off the button that was just clicked, so the shot has no hover tint.
  await page.mouse.move(0, 0);
  await expect(page.getByRole('button', { name: 'Close Rule Helper' })).toBeVisible();
  // Wait for the rulebook's first page and font, or shots differ from main's.
  await firstPageDrawn(page);
}

/**
 * Cards (#517): the Setup and score row's four states and the review sheet with a part open.
 * Also each calculator type, and calculators from an approved card.
 */
group('CARDS', [
  {
    name: 'cards-rules-failed',
    open: async (page) => {
      await stubOperation(page, 'ApprovedCards', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/rules/catan');
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'cards-first-failed',
    open: async (page) => {
      await stubOperation(page, 'ApprovedCards', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/first/catan');
      await page.getByRole('alert').waitFor();
    },
  },
  { name: 'cards-row-none', open: async (page) => void (await cardsEdit(page, [])) },
  { name: 'cards-row-draft', open: async (page) => void (await cardsEdit(page, allParts(SHEET, 'draft'))) },
  { name: 'cards-row-approved', open: async (page) => void (await cardsEdit(page, allParts(SHEET, 'approved'))) },
  { name: 'cards-row-custom', open: async (page) => void (await cardsEdit(page, allParts(CUSTOM, 'approved'))) },
  { name: 'cards-review-scoreboard', open: (page) => cardsReview(page, SCOREBOARD, 'Score Calculator') },
  { name: 'cards-review-sheet-pad', open: cardsReviewSheetPad },
  { name: 'cards-review-quotes', open: (page) => cardsReviewQuotes(page) },
  { name: 'cards-review-setup', open: (page) => cardsReviewSetup(page, false) },
  { name: 'cards-review-setup-edit', open: (page) => cardsReviewSetup(page, true) },
  { name: 'cards-review-teams', open: (page) => cardsReview(page, TEAMS, 'Score Calculator') },
  { name: 'cards-review-none', open: (page) => cardsReview(page, NONE, 'Score Calculator') },
  { name: 'cards-review-custom', open: (page) => cardsReview(page, CUSTOM, 'Score Calculator') },
  {
    name: 'cards-rules-quotes',
    open: async (page) => {
      await answer(page, 'Games', withCards(['scoring', SCORING_QUOTES]));
      await page.goto(`/rules/${QUEST}`);
      await openGameEnd(page);
      await settle(page);
    },
  },
  {
    name: 'cards-scoreboard-setup',
    open: async (page) => {
      await cardsScore(page, SCOREBOARD);
      await page.getByRole('button', { name: 'Scoring Rules' }).click();
    },
  },
  {
    name: 'cards-scoreboard-play',
    open: async (page) => {
      await cardsScore(page, SCOREBOARD);
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('spinbutton', { name: 'Player 1' }).fill('30');
      await page.getByRole('spinbutton', { name: 'Player 2' }).fill('20');
      await page.getByRole('button', { name: 'Add round 1' }).click();
      await expect(page.getByRole('table')).toBeVisible();
    },
  },
  {
    name: 'cards-sheet-enter',
    open: async (page) => {
      await cardsScore(page, SHEET);
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, 'Eggs', '4');
      await fill(page, 'Unused food', '5');
      await expect(totals(page)).toHaveText(['6', '0']);
    },
  },
  {
    name: 'cards-sheet-results',
    open: async (page) => {
      await cardsScore(page, SHEET);
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, 'Eggs', '4');
      await showResults(page);
      await expect(page.getByText('Player 1 wins.')).toBeVisible();
    },
  },
  { name: 'cards-teams', open: (page) => cardsScore(page, TEAMS) },
  {
    // Every step ticked: the steps fold into Setup done, with a check on the tab.
    name: 'helper-setup-done',
    open: async (page) => {
      await helperOpen(page, ['setup', SETUP], ['howto', HOWTO]);
      await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '3', exact: true }).click();
      for (const box of await page
        .getByRole('region', { name: /^Setup for / })
        .getByRole('checkbox')
        .all())
        await box.click();
      await expect(page.getByRole('group', { name: 'Setup done' })).toBeVisible();
    },
  },
  {
    name: 'helper-howto-laid-out',
    open: (page) => helperOpen(page, ['setup', SETUP], ['howto', HOWTO_LAID_OUT]),
  },
]);

/** The log's plays at and before the held day (PLAY_DAY), as the mockups drew them. */
const PLAY_DAY = new Date('2026-12-21T20:00:00Z');
function loggedPlays() {
  const day = (ago: number) => new Date(PLAY_DAY.getTime() - ago * 86_400_000).toISOString().slice(0, 10);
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
    playedOn: day(ago),
    createdAt: 100 - i,
    players,
  }));
}

/** The owner's log page (#627), its plays answered by `plays`, the clock held at PLAY_DAY. */
async function ownerLog(page: Page, plays = loggedPlays(), path = '/plays', heading = 'Plays'): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'Plays', () => ({ plays }));
  await page.clock.install({ time: PLAY_DAY });
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

/** The owner's play log (#627): its page and its sheet. */
group('PLAY_LOG', [
  {
    name: 'plays-page',
    open: async (page) => {
      await ownerLog(page);
      await expect(page.getByRole('heading', { name: 'November' })).toBeVisible();
    },
  },
  {
    name: 'plays-game',
    open: async (page) => {
      await ownerLog(page, loggedPlays(), '/plays?game=7-wonders');
      await expect(page.getByText('2 plays')).toBeVisible();
    },
  },
  {
    name: 'plays-empty',
    open: async (page) => {
      await ownerLog(page, []);
      await expect(page.getByText('No plays yet')).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-coop',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: 'Log a play' }).click();
      await page
        .getByRole('dialog', { name: 'Log a play' })
        .getByRole('button', { name: 'Pandemic', exact: true })
        .click();
      await expect(page.getByRole('radio', { name: 'We lost' })).toBeAttached();
    },
  },
  {
    name: 'plays-sheet-players',
    open: async (page) => {
      await saveNames(page, ['Leo', 'Lena', 'Priya']);
      await ownerLog(page);
      await page.getByRole('button', { name: /^7 Wonders.*Today/ }).click();
      await page.getByRole('button', { name: /^Who played/ }).click();
      const players = page.getByRole('dialog', { name: 'Who played' });
      await players.getByRole('button', { name: 'Add player' }).click();
      await players.getByRole('combobox').nth(3).fill('L');
      // the centered sheet grew under the pointer, which would hover whatever slid beneath it
      await page.mouse.move(0, 0);
      await expect(page.getByRole('group', { name: 'Recent players' })).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-winner',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: /^Codenames/ }).click();
      await page.getByRole('button', { name: /^Who played/ }).click();
      await expect(page.getByRole('checkbox', { name: 'Ana' })).toBeChecked();
    },
  },
]);

/** A year of the log for its stats and shelf, with co-op wins and losses and long unplayed games. */
function yearOfPlays() {
  const [J, M, S, L] = ['Jess', 'Maya', 'Sam', 'Leo'];
  const rows: [string, number, string[], string[]][] = [
    ['pandemic', 3, [J, M, S], [J, M, S]],
    ['azul', 8, [J, M], [M]],
    ['uno', 40, [J, S, L], [S]],
    ['pandemic', 52, [J, M], []],
    ['azul', 60, [J, M, S], [M]],
    ['ticket-to-ride', 95, [J, L], [J]],
    ['azul', 120, [J, S], [J]],
    ['hogwarts-battle', 150, [J, M, S, L], [J, M, S, L]],
    ['dominion', 210, [J, M], [M]],
    ['risk', 300, [M, S, L], [L]],
    ['mysterium', 400, [J, M, S], [J, M, S]],
  ];
  const older = rows.map(([gameId, ago, players, won], i) => ({
    id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
    gameId,
    part: '',
    playedOn: new Date(PLAY_DAY.getTime() - ago * 86_400_000).toISOString().slice(0, 10),
    createdAt: 50 - i,
    players: players.map((name) => ({ name, score: null, won: won.includes(name) })),
  }));
  return [...loggedPlays(), ...older].sort((a, b) => b.playedOn.localeCompare(a.playedOn));
}

/** The owner's play stats (/stats), once the plays are in. */
async function ownerStats(page: Page, plays: ReturnType<typeof loggedPlays>): Promise<void> {
  await ownerLog(page, plays, '/stats', 'Play stats');
  await expect(page.getByText(/Only you see this\.$/)).toBeVisible();
}

/** The owner's dusty shelf (/shelf), once its boxes stand on it. */
async function ownerShelf(page: Page, plays: ReturnType<typeof loggedPlays> = yearOfPlays()): Promise<void> {
  await ownerLog(page, plays, '/shelf', 'The dusty shelf');
  await expect(page.getByText(/Only you can see this page\.$/)).toBeVisible();
}

/** Brings `name`'s panel to the top of the screen. */
async function toPanel(page: Page, name: string, role: 'region' | 'dialog' = 'region'): Promise<void> {
  await page
    .getByRole(role, { name })
    .evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 16, behavior: 'instant' }));
}

/** What the play log adds up to: stats, from the first plays to a year's, and the dusty shelf. */
group('PLAY_STATS', [
  { name: 'stats-most-played', open: (page) => ownerStats(page, yearOfPlays()) },
  {
    name: 'stats-list',
    open: async (page) => {
      await ownerStats(page, yearOfPlays());
      await page.getByRole('button', { name: /^See all \d+ games/ }).click();
      await toPanel(page, 'Every game played');
    },
  },
  {
    name: 'stats-podium',
    open: async (page) => {
      await ownerStats(page, yearOfPlays());
      await toPanel(page, 'Who wins');
    },
  },
  {
    name: 'stats-missing',
    open: async (page) => {
      await ownerStats(page, yearOfPlays());
      await toPanel(page, 'Not played lately');
    },
  },
  { name: 'stats-first-plays', open: (page) => ownerStats(page, loggedPlays().slice(0, 4)) },
  {
    name: 'stats-still-in-the-box',
    open: async (page) => {
      await ownerStats(page, loggedPlays().slice(0, 4));
      await toPanel(page, 'Most played');
    },
  },
  { name: 'stats-empty', open: (page) => ownerStats(page, []) },
  { name: 'shelf-dustiest', open: (page) => ownerShelf(page) },
  {
    name: 'shelf-just-played',
    open: async (page) => {
      await ownerShelf(page);
      await page.getByRole('button', { name: 'Just played' }).click();
    },
  },
  {
    name: 'shelf-card',
    open: async (page) => {
      await ownerShelf(page);
      await page.getByRole('button', { name: /^Mysterium\. / }).click();
      await page.getByRole('button', { name: 'Play it tonight' }).click();
      await expect(page.getByRole('dialog', { name: 'Mysterium' })).toBeVisible();
      await toPanel(page, 'Mysterium', 'dialog');
      await page.evaluate(() => window.scrollBy({ top: -260, behavior: 'instant' }));
    },
  },
  { name: 'shelf-empty-log', open: (page) => ownerShelf(page, []) },
]);

/** The foot of each long page, and Filters. Tops are in CORE and GRID; whole pages run 3800px (ci#247). */
group('PAGES', [
  ...(
    [
      ['home-list-foot', '/'],
      ['home-grid-foot', '/?v=grid'],
      ['wishlist-foot', '/?c=want'],
    ] as const
  ).map(([name, url]): Scenario => ({
    name,
    open: async (page) => {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await collectionIn(page);
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForFunction(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1);
      await namesFitted(page);
    },
  })),
]);

/** Every state to shoot, from every group above, in the order they were declared. */
/** Scrolls `target` to the top instantly, without waiting for stability. */
const scrollToStart = (target: Locator) =>
  target.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));

export const SCENARIOS: readonly Scenario[] = ALL;

/**
 * Screens whose long list another screen tabs through whole, so their keyboard walk takes only a
 * few items alike (keys-check.ts). Tabbing through every card was 6% of this run.
 */
const WALKED_IN: Readonly<Record<string, string>> = {
  'card-awards-open': 'home-grid',
  'card-pager-addon': 'home-grid',
  'coming-soon-moved': 'home-grid',
  'home-grid-foot': 'home-grid',
  'wishlist-foot': 'wishlist',
  'wishlist-votes': 'wishlist',
};

/** The screen that walks `name`'s list whole, if `name` is one of those above. */
export const walkedIn = (name: string): string | undefined => WALKED_IN[name];

// A renamed or removed screen must not leave a list that no walk covers.
for (const [name, whole] of Object.entries(WALKED_IN))
  if (!registered.has(name) || !registered.has(whole) || whole in WALKED_IN)
    throw new Error(`visual.ts: ${name} is walked in ${whole}, so both must exist and ${whole} must walk whole.`);
