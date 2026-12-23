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
import { GAMES, LOST_CITIES_DRAFT, LOST_CITIES_IDEAS, LOST_CITIES_REVIEW, movedAnswer } from './games';
import {
  CUSTOM,
  GAMES_ACROSS,
  GAMES_ADJUSTED,
  HOWTO,
  HOWTO_LAID_OUT,
  NONE,
  QUEST,
  owned,
  SCOREBOARD,
  SCORING,
  SCORING_QUOTES,
  SETUP,
  SHEET,
  TEAMS,
  allParts,
  withCards,
} from './cards';
import { saveTable } from './table';

/**
 * Visual regression's pages and states, and how each is shot, all in WebKit,
 * Safari's engine. Every scenario in a `group` below is shot by one spec,
 * visual.spec.ts, in both themes (dark first), in both visual-* projects of
 * playwright.config.ts: the desktop and the iPhone. So a new page or state
 * goes in a group here, and is on both viewports with nothing else to write.
 *
 * CI takes every shot fresh into /visual-shots, which git ignores
 * (playwright.config.ts), and visual review compares a PR's with main's
 * (visual-review.yml): nothing is committed, and merging accepts a change.
 */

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

/** Dominion's setup card, then its Choose cards pop-up with ten cards picked: the base game's, or on Intrigue's page both sets' (long descriptions, the way it opens, or short). */
async function openKingdom(page: Page, { short = false, intrigue = false } = {}): Promise<void> {
  await page.goto(intrigue ? '/rules/dominion/intrigue?p=3' : '/rules/dominion?p=3');
  await openSetup(page);
  // Intrigue's own card has no new-player switch.
  if (!intrigue) await page.getByRole('button', { name: 'Experienced' }).click();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).click();
  const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
  await expect(panel).toBeVisible();
  if (short) {
    await panel.getByRole('button', { name: 'View' }).click();
    await panel.getByRole('menuitemradio', { name: 'Icons', exact: true }).click();
  }
  const base = [
    'Cellar',
    'Militia',
    'Market',
    'Gardens',
    'Moat',
    'Witch',
    'Bandit',
    'Mine',
    'Village Costs 3 coins',
    'Smithy',
  ];
  const both = [
    'Cellar',
    'Militia',
    'Market',
    'Gardens',
    'Mill',
    'Nobles',
    'Bandit',
    'Duke',
    'Village Costs 3 coins',
    'Smithy',
  ];
  for (const name of intrigue ? both : base) await panel.getByRole('button', { name, exact: false }).click();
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

/**
 * The owner on a score pad (#627): a browser that was hers (useAuth's flag),
 * the session saying so, LogPlay answered with `logged`, and the clock under
 * the test's hand (winHeld).
 */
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
    for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'More Cards guessed' }).click();
  };
  await guess(won ? 7 : 5);
  await page.getByRole('button', { name: /^End turn/ }).click();
  await guess(won ? 3 : 4);
  if (won) await page.getByRole('button', { name: /^End turn/ }).click();
}

export type Theme = 'light' | 'dark';

/**
 * Why a handwritten scenario exists beside the generated shots (the visual
 * coverage check, ci#317): the crawl shoots every route and pop-up it can
 * open, so a scenario is here for a state it can't reach, which its name
 * says (loading, failed, empty), or else for one that needs data or a run of
 * taps first ("filled").
 */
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
   * Set only for a state that exists on one viewport alone (the Filters
   * sheet's button is a phone's). Every other scenario is shot on both, and
   * there is no `desktop` value: visual review refuses a new desktop shot
   * with no phone one beside it.
   */
  only?: 'phone';
}

const registered = new Map<string, string>();

/**
 * Declares a group of scenarios. Every one in the file goes through here,
 * and visual.spec.ts shoots all of them: a list that skipped `group` would
 * never be shot, and no screen is left to one viewport. A shot's file name
 * carries only the scenario's name and the project, so a name used twice
 * would have one shot overwrite the other: it throws instead.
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

/**
 * Shoots the window, or the whole page, once it has stopped changing: the
 * hero warmed up, every image loaded (lazy ones too, which a full-page shot
 * never scrolls to) and the fonts in. The projects' reduced motion holds the hero's row still.
 */
export async function shoot(page: Page, name: string, fullPage = false): Promise<void> {
  // A page still on its loading header (PageHeader's sr-only status) is no screen to shoot, unless the state is the loading one.
  if (!name.includes('-loading')) await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toHaveCount(0);
  await settle(page);
  // On a page barely taller than the window, the click that reached a state (a score pad's Start)
  // can leave it a few px down, and not every run does: the Golf pad was shot at 0 once and 3px
  // down the next, shifting the whole shot. Too small a scroll to be any state of its own, so
  // shoot from the top.
  await page.evaluate(() => {
    if (window.scrollY > 0 && window.scrollY < 8) window.scrollTo({ top: 0, behavior: 'instant' });
  });
  // Two shots in a row must match before one counts; a slow engine needs
  // longer than the default 5 s to get there.
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage, timeout: 15_000 });
}

/** Waits until the page has stopped changing on its own (see shoot), for any screenshot. */
export async function settle(page: Page): Promise<void> {
  // The hero asks for its later covers once the page has settled, and says
  // so on its list (data-warm, CoverCarousel); past that, nothing new
  // starts on its own. Pages without the hero have no such list.
  const reel = page.getByRole('list', { name: /^(Collection|Wishlist) covers$/ });
  if ((await reel.count()) > 0) await expect(reel).toHaveAttribute('data-warm', 'true');
  // A rulebook below the fold is fetched and drawn on its own schedule: a shot cut off at
  // the fold caught its first page half in (cards-rules-quotes), and a longer page caught its
  // note, so wait for the note to go and the first page's text to be laid over the drawing.
  await expect(page.getByText('Loading the rulebook…')).toHaveCount(0);
  const drawn = page.getByRole('group', { name: /^Page 1 of \d+$/ });
  if ((await drawn.count()) > 0) await expectFirstPageText(drawn);
  await page.evaluate(async () => {
    for (const img of document.querySelectorAll('img')) img.loading = 'eager';
    await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined)));
    await document.fonts.ready;
    // A transition a click or hover started (a button's colour) must reach its end: the
    // shot's `animations: 'disabled'` cancels a running one at its start, so a shot taken
    // mid-transition differed by a few pixels from main's (a pencil's edge). Looping
    // animations never finish, so they aren't waited for.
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
  // Its text is laid over the drawing once that is done (the canvas is
  // hidden from the accessibility tree, so the text is all the page holds).
  // WebKit draws Catan's first page in about 3 s, but past 15 s on a busy
  // runner (two workers shooting at once).
  await expectFirstPageText(first);
}

/**
 * Waits for the text of a rulebook's first page, if the page is near enough the screen to be
 * drawn: the reader draws no page further than 1000px off it (PdfReader's `NEAR`), as a long
 * setup card pushes the first one.
 */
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
  // A quote that a page break cuts (#594): its one chip on the setup step, then the reader at the seam.
  { name: 'rules-quote-pages', open: (page) => openAcross(page) },
  {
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
    // Its table saved on a version of its own: the title, line and rulebook are the version's, the picker gone for a Change line.
    name: 'rules-version-saved',
    open: async (page) => {
      await saveTable(page, 'catan', 4);
      await page.goto('/rules/catan/cities-and-knights');
      await expect(page.getByRole('heading', { level: 1, name: 'Cities & Knights' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    // Start locks the names in: the coloured score cards, and the first player's form.
    name: 'score-7-wonders-started',
    open: async (page) => {
      await page.goto('/score/7-wonders');
      await page.getByRole('button', { name: 'Start' }).click();
      await expect(page.getByRole('list', { name: 'Players' })).toBeVisible();
    },
  },
  {
    // The names this phone remembers (#626), in a list under the box tapped: a long name wraps.
    name: 'score-7-wonders-remembered-names',
    open: async (page) => {
      await saveNames(page, ['Priya', 'Leo', 'Maya', 'Ben', 'Maximiliana Okonkwo-Reed']);
      await page.goto('/score/7-wonders');
      await page.getByRole('combobox', { name: 'Player 1 name' }).fill('Sam');
      await page.getByRole('combobox', { name: 'Player 2 name' }).click();
      await expect(page.getByRole('group', { name: 'Recent players' })).toBeVisible();
    },
  },
  {
    name: 'word-checker',
    open: async (page) => {
      await page.goto('/word-checker');
      await expect(page.getByRole('heading', { level: 1, name: 'Word Checker' })).toBeVisible();
    },
  },
]);

/**
 * The collection's grid of cards, and one card's award list open, which a
 * desktop and a phone lay out their own way (a phone opens on its lines, so
 * these ask for the grid).
 */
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

/** What BoardGameGeek has for the links' game, with box art from the preview origin (off-site requests are aborted): the e2e art stand-in (fixtures/files.ts). */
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

/**
 * Opens the Poetry for Neanderthals timer with its clock stopped, and, for a
 * number of seconds, starts a turn and lets exactly that many pass. Stopped
 * before the tap, so how long the tap takes can't move the time shown.
 */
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

/** Opens Who goes first (Poetry's page, with its rule and the timer link), and chooses a way from its first dropdown. */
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
  { name: 'timer-idle', open: (page) => timerAt(page, null) },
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
    name: 'timer-settings',
    open: async (page) => {
      await timerAt(page, null);
      await page.getByRole('button', { name: /Turn length/ }).click();
      await expect(page.getByRole('dialog', { name: 'Timer settings' })).toBeVisible();
    },
  },
  {
    name: 'timer-turn-order',
    open: async (page) => {
      await timerAt(page, null);
      await page.getByRole('button', { name: /Team Glad's turn/ }).click();
      await expect(page.getByRole('dialog', { name: 'Turn order' })).toBeVisible();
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
    // The names this phone remembers (#626), under a half-width box in the players menu: the list keeps its 224px, so a long name's × stays on screen.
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
      // The clock stopped before the touches, so the 3-second hold can't end
      // and pick a winner while the keyboard walk reads the page.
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

/** The owner's Poll pill and Start a poll sheet, and the game night poll page's states (#291). */
group('POLL', [
  {
    name: 'poll-home-owner',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await page.goto('/?d=60&v=grid');
      await collectionIn(page);
      await expect(page.getByRole('button', { name: 'Poll', exact: true })).toBeVisible();
    },
  },
  {
    name: 'poll-start',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await answer(page, 'PendingSuggestions', { pendingSuggestions: [] });
      await page.goto('/?d=60&v=grid');
      await collectionIn(page);
      await page.getByRole('button', { name: 'Poll', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Start a poll' })).toBeVisible();
    },
  },
  { name: 'poll-empty', open: pollPage({ poll: pollOf({ ballots: [] }) }) },
  { name: 'poll-votes', open: pollPage({ poll: pollOf() }) },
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
 * The owner, signed in, adding a passkey on a device that makes one: the
 * WebAuthn prompt answered at once, in every engine (a stand-in for Face
 * ID that only these shots need; e2e/phone.spec.ts uses Playwright's virtual
 * authenticator). An engine that offers no WebAuthn to the page (a
 * headless one, or an address it won't trust) gets the PublicKeyCredential
 * and navigator.credentials the passkey client checks for and calls. With
 * `refuse`, the device says it already holds a passkey for the account, as
 * WebAuthn does for a credential the options exclude.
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
      // The click leaves the pointer where the button was; the notice then pushes the
      // button down, and WebKit un-hovers it only after a delay of its own, so the shot
      // raced it. Move the pointer clear of the page's content.
      await page.mouse.move(0, 0);
    },
  },
]);

/**
 * Holds the games query out for good, as a first visit's slow network does
 * before the service worker has an answer saved: the collection and the
 * wishlist show their grey cards or rows, the pages their grey headers.
 */
async function gamesNeverAnswer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      operationOf(route.request())?.operationName === 'Games' ? new Promise<void>(() => {}) : route.fallback(),
  );
}

/** Fails the games query, as no network and nothing saved does: the pages say it didn't load. */
async function gamesFail(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) => (operationOf(route.request())?.operationName === 'Games' ? route.abort('failed') : route.fallback()),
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
 * Waits until every card name has been fitted to two lines and nothing about the names moves any more:
 * the fonts are in, then two frames in a row show the same size and box for every name. CollectionCard
 * fits a name a frame after its box changes and again on the fonts' `loadingdone`, so a name that fits
 * for a moment is not yet a name that stays. Takes a frame to read, never a timer.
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
    name: 'word-checker-loading',
    open: async (page) => {
      await gamesNeverAnswer(page);
      await page.goto('/word-checker');
      await expect(page.getByTestId('page-header')).toHaveAttribute('aria-busy', 'true');
      await expect(page.getByPlaceholder('Enter a word...')).toBeVisible();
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
    // The one edit sheet (#456) on a wishlist game: the cover, name, players and minutes, Where, a short line, the rows.
    name: 'wishlist-owner-edit',
    open: async (page) => {
      await ownerEdit(page);
    },
  },
  {
    // The players stepper, its two columns.
    name: 'edit-players',
    open: async (page) => {
      const sheet = await ownerEdit(page);
      await sheet.getByRole('button', { name: /players$/ }).click();
      await expect(page.getByRole('dialog', { name: 'Players' })).toBeVisible();
    },
  },
  {
    // The minutes stepper, in steps of five.
    name: 'edit-minutes',
    open: async (page) => {
      const sheet = await ownerEdit(page);
      await sheet.getByRole('button', { name: /min$/ }).click();
      await expect(page.getByRole('dialog', { name: 'Minutes' })).toBeVisible();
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
      // The name's own search, which the sheet makes as it opens, lists the game; the id typed over it has none.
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
    // Its pencil open: the same sheet, Where on Coming soon with the date, the wishlist no longer there to go back to.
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
    // In the collection, signed in: the game's card has the pencil and bin and a Rules button that searches the web.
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
    // The sheet's Descriptions and Rulebook rows on a game with neither: a Generate and a Find pill.
    name: 'fill-in-owner',
    open: async (page) => {
      const sheet = await fillingIn(page);
      await expect(sheet.getByRole('button', { name: 'Generate', exact: true })).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Find' })).toBeVisible();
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
    // The tools Claude suggested, in their own sheet from the edit sheet's Ideas for tools row (#391): each with Open in GitHub and Dismiss.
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
]);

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

/** The owner, signed in, with the edit sheet open on Lost Cities on the shelf, with no write-up yet (#391, #456). */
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

/**
 * A game's setup card (#424): open for the
 * filter's count (Catan at five, the longest, with the extension's lines
 * and the tabs above the title), asking for the count, and every line
 * ticked, when the card has closed and the button says so.
 */
group('SETUP', [
  {
    name: 'rules-setup-dominion',
    open: async (page) => {
      await page.goto('/rules/dominion?p=3');
      await openSetup(page);
      await expect(page.getByRole('region', { name: 'Setup for Dominion' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  { name: 'rules-setup-dominion-kingdom', open: (page) => openKingdom(page) },
  { name: 'rules-setup-dominion-kingdom-short', open: (page) => openKingdom(page, { short: true }) },
  { name: 'rules-setup-dominion-intrigue-kingdom', open: (page) => openKingdom(page, { intrigue: true }) },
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
  {
    name: 'rules-setup-count',
    open: async (page) => {
      await page.goto('/rules/catan?p=4');
      await openSetup(page);
      await expect(page.getByRole('region', { name: 'Setup for Catan' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    // Catan opened with no count anywhere: the card asks by itself.
    name: 'rules-setup-asks',
    open: async (page) => {
      await page.goto('/rules/catan');
      await expect(page.getByRole('group', { name: 'Players' })).toBeVisible();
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
      // The desktop's Keywords menu is the phone's Filters sheet, which lists the
      // keywords itself, so each opens what its screen has.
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
    // The desktop's Players pill with its number pad open; the phone has no pad of ours (iOS's own keypad types the
    // count), so its shot is the Filters sheet with the Players box focused.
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
    name: 'details-open',
    open: async (page) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'More about Catan' }).click();
      const rules = page.getByRole('dialog').getByRole('link', { name: 'Play Catan' });
      await expect(rules).toBeVisible();
      await rules.scrollIntoViewIfNeeded();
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
      await expect(page.getByText(CHAT_ANSWER.replace(/\*\*/g, ''))).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'card-deck-players-popup',
    open: async (page) => {
      await page.goto('/rules/card-deck/hearts');
      await expect(page.getByRole('dialog', { name: 'How many are playing?' })).toBeVisible();
      // The rulebook behind the pop-up is part of the shot: wait for its first page, which the pop-up hides from the accessibility tree.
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
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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
    name: 'score-love-letter-rules',
    open: async (page) => {
      await openLoveLetter(page, ['Set Ana to 1 token']);
      await page.getByRole('button', { name: 'Scoring Rules' }).click();
      await expect(page.getByRole('link', { name: 'Rulebook, p.6' })).toBeVisible();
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
    name: 'score-analyze-me-setup',
    open: async (page) => {
      await page.goto('/score/analyze-me');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.getByLabel('Player 1 name').fill('Ana');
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
    name: 'score-taboo-setup',
    open: async (page) => {
      await page.goto('/score/taboo');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    },
  },
  {
    name: 'score-taboo',
    open: async (page) => {
      await playTaboo(page, false);
    },
  },
  {
    name: 'score-taboo-rules',
    open: async (page) => {
      await playTaboo(page, false);
      await page.getByRole('button', { name: 'Scoring Rules' }).click();
      await expect(page.getByRole('link', { name: 'Rulebook, p.2' }).first()).toBeVisible();
    },
  },
  {
    name: 'score-taboo-won',
    open: async (page) => {
      await playTaboo(page, true);
      await expect(page.getByRole('status')).toContainText('Owls won by 4 points.');
    },
  },
  {
    name: 'score-poetry-two',
    open: async (page) => {
      await page.goto('/score/poetry-for-neanderthals');
      await page.getByRole('switch', { name: 'Two players' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'More 3-point phrases' }).click();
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
      for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'More 3-point phrases' }).click();
      await page.getByRole('button', { name: /^End turn/ }).click();
      await page.getByRole('button', { name: 'End the game' }).click();
      await expect(page.getByRole('status')).toContainText('Player 1 Is So-So At Make Words');
    },
  },
  {
    name: 'score-caroling-won',
    open: async (page) => {
      await page.goto('/score/caroling-charades');
      await page.getByRole('button', { name: 'Fewer turns' }).click();
      await page.getByRole('button', { name: 'Fewer turns' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'More Carols guessed' }).click();
      await page.getByRole('button', { name: /^End turn/ }).click();
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'More Carols guessed' }).click();
      await page.getByRole('button', { name: /^End turn/ }).click();
      await expect(page.getByRole('status')).toContainText('Team 1 won by 2 cards.');
    },
  },
  {
    name: 'score-dominion',
    open: async (page) => {
      await page.goto('/score/dominion');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    },
  },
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
      // Playwright scrolls Add hand into view before the click only when it
      // is off-screen, which turns on when the fonts land, so the window
      // came to rest at either end. The shot is of the pad's foot, the sheet
      // and New game, every time.
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForFunction(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1);
    },
  },
  {
    name: 'word-checked',
    open: async (page) => {
      await stubDefinition(page, 'A curved fruit.');
      await page.goto('/word-checker');
      await expect(page.getByRole('heading', { level: 1, name: 'Word Checker' })).toBeVisible();
      await page.getByPlaceholder('Enter a word...').fill('banana');
      await page.getByRole('button', { name: 'Check' }).click();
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

/** The owner, signed in, with the edit sheet open on Lost Cities, whose cards are `parts` (#517), the Setup and score row in view. */
async function cardsEdit(page: Page, parts: ReturnType<typeof allParts>) {
  await answer(page, 'GameCards', { gameCards: parts });
  const sheet = await fillingIn(page);
  await expect(sheet.getByText('Setup and score')).toBeVisible();
  await sheet.getByText('Setup and score').scrollIntoViewIfNeeded();
  return sheet;
}

/** The review sheet over it, with the Score Calculator part open on `open` ('Setup', 'Scoring Rules', ...) or all folded. */
async function cardsReview(page: Page, calculator: unknown, open?: string) {
  const sheet = await cardsEdit(page, allParts(calculator, 'draft'));
  await sheet.getByRole('button', { name: 'Review', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await expect(review).toBeVisible();
  if (open) {
    // The part's own heading button: the first whose words begin with `open` (Approve and Discard begin otherwise).
    for (const button of await review.getByRole('button').all()) {
      if ((await button.innerText()).trim().startsWith(open)) {
        await button.click();
        break;
      }
    }
  }
  await settle(page);
}

/** The review sheet with a rule citing four quotes: the second beside it, the other two folded (#594). */
async function cardsReviewQuotes(page: Page) {
  const parts = allParts(SCOREBOARD, 'draft').map((c) =>
    c.kind === 'scoring' ? owned('scoring', SCORING_QUOTES, 'draft') : c,
  );
  const sheet = await cardsEdit(page, parts);
  await sheet.getByRole('button', { name: 'Review', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review cards for Lost Cities' });
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: /^Scoring Rules/ }).click();
  await expect(review.getByText('2 more quotes')).toBeVisible();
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
  // The rulebook under the helper draws its first page after the helper opens, and the page
  // font loads with it: a shot before that differed from main's (the pane blank, the text in
  // a fallback font), so wait for the page the way the rulebook shots do.
  await firstPageDrawn(page);
}

/**
 * A game's cards (#517): the edit sheet's Setup and score row in its four
 * states, the review sheet folded and open and previewing each calculator
 * type, and the Score Calculators drawn from an approved card.
 */
group('CARDS', [
  { name: 'cards-row-none', open: async (page) => void (await cardsEdit(page, [])) },
  { name: 'cards-row-draft', open: async (page) => void (await cardsEdit(page, allParts(SHEET, 'draft'))) },
  { name: 'cards-row-approved', open: async (page) => void (await cardsEdit(page, allParts(SHEET, 'approved'))) },
  { name: 'cards-row-custom', open: async (page) => void (await cardsEdit(page, allParts(CUSTOM, 'approved'))) },
  { name: 'cards-review-folded', open: (page) => cardsReview(page, SHEET) },
  { name: 'cards-review-rules', open: (page) => cardsReview(page, SHEET, 'Scoring Rules') },
  { name: 'cards-review-scoreboard', open: (page) => cardsReview(page, SCOREBOARD, 'Score Calculator') },
  { name: 'cards-review-quotes', open: (page) => cardsReviewQuotes(page) },
  { name: 'cards-review-sheet', open: (page) => cardsReview(page, SHEET, 'Score Calculator') },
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
    name: 'cards-sheet-setup',
    open: async (page) => {
      await cardsScore(page, SHEET);
      await page.getByRole('button', { name: 'Scoring Rules' }).click();
    },
  },
  {
    name: 'cards-sheet-enter',
    open: async (page) => {
      await cardsScore(page, SHEET);
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('spinbutton', { name: 'Eggs' }).fill('4');
      await page.getByRole('spinbutton', { name: /^Unused food/ }).fill('5');
      await expect(page.getByRole('img', { name: /^Unused food points/ })).toBeVisible();
    },
  },
  {
    name: 'cards-sheet-results',
    open: async (page) => {
      await cardsScore(page, SHEET);
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('spinbutton', { name: 'Eggs' }).fill('4');
      await page.getByRole('list', { name: 'Players' }).getByRole('button').last().click();
      await page.getByRole('button', { name: 'See results' }).click();
      await expect(page.getByRole('table', { name: 'Scores by category' })).toBeVisible();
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

/** The log's plays, the day the clock is held at (PLAY_DAY) and before it: as the review page's mockups drew them. */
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
async function ownerLog(page: Page, plays = loggedPlays(), path = '/plays'): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'Plays', () => ({ plays }));
  await page.clock.install({ time: PLAY_DAY });
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: 'Plays' })).toBeVisible();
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
    name: 'plays-pick-game',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: 'Log a play' }).click();
      await expect(page.getByRole('searchbox', { name: 'Search games' })).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-new',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: 'Log a play' }).click();
      await page
        .getByRole('dialog', { name: 'Log a play' })
        .getByRole('button', { name: '7 Wonders', exact: true })
        .click();
      await expect(page.getByRole('dialog', { name: 'Log a play of 7 Wonders' })).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-edit',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: /^7 Wonders.*Today/ }).click();
      await expect(page.getByRole('button', { name: 'Delete play' })).toBeVisible();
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

/**
 * The foot of each long page, one screen like every other shot (the top of
 * each is in CORE and GRID; a whole-page capture runs 3800px tall, ci#247),
 * and the phone's Filters sheet.
 */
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
/** Scrolls `target` to the top of the window at once, without waiting for it to hold still (a smooth scroll is still moving when it is judged). */
const scrollToStart = (target: Locator) =>
  target.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));

export const SCENARIOS: readonly Scenario[] = ALL;
