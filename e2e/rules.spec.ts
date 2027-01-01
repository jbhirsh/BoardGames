import type { Page } from '@playwright/test';
import { GAMES } from './games';
import type { Locator } from '@playwright/test';
import {
  test,
  expect,
  holdGames,
  nextOperation,
  stubOperation,
  answerStream,
  streamRefusal,
  CHAT_ANSWER,
  openRuleHelper,
  openSetup,
  openGameEnd,
} from './fixtures';
import { saveTable } from './table';
import { GAMES_ADJUSTED } from './cards';

// A jump to a cited page scrolls smoothly, and is followed until it lands.
test.use({ reducedMotion: 'no-preference' });

const GAME = 'Far-Out Questions';
const SLUG = 'far-out-questions';

test('a rules page shows the rulebook and the assistant answers a question', async ({ page, request }) => {
  await page.goto('/');
  await page.getByPlaceholder('Search games...').fill(GAME);
  await page.getByRole('button', { name: `More about ${GAME}` }).click();
  await page
    .getByRole('dialog', { name: `About ${GAME}` })
    .getByRole('link', { name: `Play ${GAME}` })
    .click();

  await expect(page).toHaveURL(new RegExp(`/rules/${SLUG}$`));
  await expect(page.getByRole('heading', { level: 1, name: GAME })).toBeVisible();

  // A desktop gets the page's own reader too, not the browser's PDF viewer.
  const reader = page.getByRole('region', { name: `${GAME} rules` });
  await expect(reader.getByRole('group', { name: /^Page 1 of \d+$/ })).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  // The reader's file is served, as the store does.
  const pdf = await request.get(`/rules/${SLUG}.pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', `/rules/${SLUG}.pdf`);

  await page.getByRole('button', { name: 'Ask AI' }).click();
  await expect(page.getByText(`Hi! Ask me anything about the rules for ${GAME}.`)).toBeVisible();

  const question = 'Does everyone answer each question?';
  await page.getByPlaceholder('Ask a question').fill(question);
  const sent = nextOperation(page, 'AskRules');
  await page.getByRole('button', { name: 'Send' }).click();

  expect(await sent).toEqual({ slug: SLUG, message: question, history: [] });
  await expect(page.getByText(question)).toBeVisible();
  // The reply's Markdown is rendered, not shown raw.
  await expect(
    page.getByText('Yes. Every player answers each question, then you vote.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Every player', { exact: true })).toHaveRole('strong');
  await expect(page.getByText(CHAT_ANSWER)).toHaveCount(0);
  await expect(page.getByPlaceholder('Ask a question')).toHaveValue('');
});

test('a rules page opened before the games query answers waits behind its grey header, then opens the book', async ({
  page,
}) => {
  const release = await holdGames(page);
  await page.goto('/rules/catan');
  await expect(page.getByText('Loading…')).toBeAttached();
  await expect(page.getByTestId('page-header')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('heading', { name: 'Game not found' })).toHaveCount(0);
  release();
  await expect(page.getByRole('heading', { level: 1, name: 'Catan' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Catan rules' }).getByRole('button', { name: 'Search the rulebook' }),
  ).toBeEnabled();
});

test('the Rule Helper opens on its count picker when the games arrive after the page does', async ({ page }) => {
  // Beside the rulebook it opens by itself; a dock stays down.
  await page.setViewportSize({ width: 1470, height: 956 });
  const release = await holdGames(page);
  let load!: () => void;
  const held = new Promise<void>((resolve) => (load = resolve));
  await page.route('**/assets/RulesPage-*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/rules/catan');
  // The code's grey header first; the page's own replaces it, still waiting for the games.
  const header = await page.getByTestId('page-header').elementHandle();
  load();
  await expect.poll(() => header.evaluate((node) => node.isConnected)).toBe(false);
  release();
  // Catan's setup card needs a count, so the Rule Helper opens on its picker.
  await expect(page.getByRole('button', { name: 'Close Rule Helper' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Players' })).toBeVisible();
});

test("a game's house rules head How to play, on every one of its rulebooks", async ({ page }) => {
  const rules = GAMES.find((g) => g.slug === 'hogwarts-battle')!.houseRules!;
  await page.goto('/rules/hogwarts-battle');
  await openRuleHelper(page);
  await page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'How to play' }).click();

  // No card here, so the rules are the whole tab and start open.
  const row = page.getByRole('button', { name: /^House rules/ });
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  for (const r of rules) await expect(page.getByText(r.name)).toBeVisible();
  await row.click();
  await expect(page.getByText(rules[0].name)).toBeHidden();

  // The series' next box is a turn of the header's pager (its tabs show only the current box's books).
  await page.getByRole('button', { name: /^Next: The Monster Box/ }).click();
  await expect(page).toHaveURL(/\/rules\/hogwarts-battle\/monster-box-of-monsters$/);
  await expect(page.getByRole('button', { name: /^House rules/ })).toBeVisible();
});

test('a rate-limited question comes back to the box and Retry asks it again', async ({ page }) => {
  // The first ask is rate limited; the retry falls through to the fixture's answer.
  let asked = 0;
  await stubOperation(page, 'AskRules', () =>
    asked++ === 0 ? streamRefusal(429, 'RATE_LIMITED', 'Too many requests.') : answerStream(CHAT_ANSWER),
  );
  await page.goto(`/rules/${SLUG}`);
  await page.getByRole('button', { name: 'Ask AI' }).click();

  const box = page.getByPlaceholder('Ask a question');
  const question = 'Does everyone answer each question?';
  await box.fill(question);
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByRole('alert')).toHaveText(/Too many questions just now/);
  await expect(box).toHaveValue(question);

  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(
    page.getByText('Yes. Every player answers each question, then you vote.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText(question)).toHaveCount(1);
});

test('the daily cap says the assistant is resting for today, by the box, not to wait a minute', async ({ page }) => {
  await stubOperation(page, 'AskRules', () =>
    streamRefusal(429, 'DAILY_LIMIT', 'The rules assistant has reached its limit for today.'),
  );
  await page.goto(`/rules/${SLUG}`);
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('Does everyone answer each question?');
  await page.getByRole('button', { name: 'Send' }).click();

  // Said by the chat's live region by the box, its notice no live region of its own.
  await expect(
    page.getByText('The assistant is resting for today. The rulebook still works.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await expect(page.getByPlaceholder('Ask a question')).toHaveValue('Does everyone answer each question?');
});

test('under a players filter, Rules opens the rulebook the game fits through', async ({ page }) => {
  // Catan's box seats 3–4; at five it fits through its 5–6 Player Extension.
  await page.goto('/?q=catan&p=5&v=grid');
  await page.getByRole('link', { name: 'Play Catan' }).click();
  await expect(page).toHaveURL(/\/rules\/catan\/5-6-player-extension$/);
});

test('an answer that names another rulebook links to its tab', async ({ page }) => {
  await stubOperation(page, 'AskRules', () => answerStream("That's in the 5 6 Player Extension."));
  await saveTable(page, 'catan', 4);
  await page.goto('/rules/catan');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('How do we play with five?');
  await page.getByRole('button', { name: 'Send' }).click();

  await page.getByRole('link', { name: 'Open 5–6 Player Extension' }).click();
  await expect(page).toHaveURL(/\/rules\/catan\/5-6-player-extension$/);
});

test('a starter question asks itself, and a game with a calculator links to it', async ({ page }) => {
  await page.goto('/rules/7-wonders');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  const starters = page.getByRole('group', { name: 'Try asking' });
  const sent = nextOperation(page, 'AskRules');
  await starters.getByRole('button', { name: 'How does a turn go?' }).click();

  expect(await sent).toEqual({ slug: '7-wonders', message: 'How does a turn go?', history: [] });
  await expect(
    page.getByText('Yes. Every player answers each question, then you vote.', { exact: true }),
  ).toBeVisible();
  await expect(starters).toHaveCount(0);

  await openGameEnd(page);

  await page.getByRole('link', { name: 'Open the full score page' }).click();
  await expect(page).toHaveURL(/\/score\/7-wonders$/);
});

test('on a phone the page draws the rulebook, searchable, under a download link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Azul's pages carry JPEG 2000 images, which pdf.js decodes with the
  // WebAssembly the build copies to /pdfjs/.
  await page.goto('/rules/azul');

  const download = page.getByRole('link', { name: 'Download PDF' });
  await expect(download).toHaveAttribute('href', '/rules/azul.pdf');
  await expect(download).toHaveAccessibleName(/^Download PDF \d+(\.\d)? (MB|KB)$/);

  const reader = page.getByRole('region', { name: 'Azul rules' });
  // WebKit takes a few seconds to draw a page and lay its text.
  await expect(reader.getByText('Factory').first()).toBeAttached({ timeout: 15_000 });
  await reader.getByRole('button', { name: 'Search the rulebook' }).click();
  await reader.getByRole('searchbox', { name: 'Search the rulebook' }).fill('factory display');
  await reader.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(reader.getByRole('status')).toHaveText(/^1 of \d+ · page \d+$/);
  await reader.getByRole('button', { name: 'Next match' }).click();
  await expect(reader.getByRole('status')).toHaveText(/^2 of \d+ · page \d+$/);
});

test('the rulebook’s pages scroll in their own box, and the page stays put', async ({ page }) => {
  await page.goto('/rules/azul');
  const first = page.getByRole('group', { name: /^Page 1 of/ });
  await expect(first).toBeVisible();
  const screen = page.viewportSize()!.height;
  expect(await first.evaluate((el) => el.parentElement!.clientHeight)).toBeLessThanOrEqual(screen * 0.7 + 1);
  await first.evaluate((el) =>
    el.parentElement!.scrollTo({ top: el.parentElement!.scrollHeight, behavior: 'instant' }),
  );
  await expect(page.getByRole('group', { name: /^Page \d+ of/ }).last()).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a scanned rulebook can be searched on a phone too', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // One Night's rulebook is a scan; its words are an OCR text layer.
  await page.goto('/rules/one-night-werewolf');
  const reader = page.getByRole('region', { name: 'One Night Werewolf rules' });
  await reader.getByRole('button', { name: 'Search the rulebook' }).click();
  await reader.getByRole('searchbox', { name: 'Search the rulebook' }).fill('seer');
  await reader.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(reader.getByRole('status')).toHaveText(/^1 of \d+ · page 1$/);
});

test('on a phone saving a version opens its own book in the reader', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/rules/catan');
  await expect(
    page.getByRole('region', { name: 'Catan rules' }).getByRole('button', { name: 'Search the rulebook' }),
  ).toBeEnabled();

  // The next reader reuses the worker and reads its own book: barbarians are only in Cities & Knights.
  await page.getByRole('group', { name: 'Version' }).getByRole('button', { name: 'Cities & Knights' }).click();
  const next = page.getByRole('region', { name: /Cities & Knights rules/ });
  await next.getByRole('button', { name: 'Search the rulebook' }).click();
  await next.getByRole('searchbox', { name: 'Search the rulebook' }).fill('barbarian');
  await next.getByRole('button', { name: 'Search', exact: true }).click();
  // A search reads every page, each its own byte-range download.
  await expect(next.getByRole('status')).toHaveText(/^1 of \d+ · page \d+$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Cities & Knights' })).toBeVisible();
});

test('Hogwarts Battle has no tab strip: its game is picked in the Setup card', async ({ page }) => {
  await page.goto('/rules/hogwarts-battle/game-6');
  await expect(page.getByRole('heading', { level: 1, name: 'Hogwarts Battle' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Rulebooks' })).toHaveCount(0);
});

test("an answer's page citations open their rulebook at that page", async ({ page, request }) => {
  await stubOperation(page, 'AskRules', () =>
    answerStream(
      'Three stations at most (Europe p. 4), built instead of claiming a route (Ticket To Ride p. 3), as before (p. 5).',
    ),
  );
  await saveTable(page, 'ticket-to-ride', 4, 'europe');
  await page.goto('/rules/ticket-to-ride/europe');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('How many stations can I build?');
  await page.getByRole('button', { name: 'Send' }).click();

  // Each named page opens its own rulebook there, shown by its tab label.
  const europe = page.getByRole('link', { name: 'Europe p. 4', exact: true });
  await expect(europe).toHaveAttribute('href', '/rules/ticket-to-ride.europe.pdf#page=4');
  await expect(europe).toHaveAttribute('target', '_blank');
  await expect(page.getByRole('link', { name: 'Base game p. 3', exact: true })).toHaveAttribute(
    'href',
    '/rules/ticket-to-ride.pdf#page=3',
  );
  // With two rulebooks read, a bare page could be either: it stays text.
  await expect(page.getByRole('paragraph').filter({ hasText: 'as before (p. 5).' })).toBeVisible();
  await expect(page.getByRole('link', { name: /p\. 5/ })).toHaveCount(0);
  expect((await request.get('/rules/ticket-to-ride.europe.pdf')).status()).toBe(200);
});

/** How far a page's top is, in whole pixels, from its scroll box's top, where a jump puts it. */
const offTarget = (box: Locator) =>
  box.evaluate((el) =>
    Math.round(Math.abs(el.getBoundingClientRect().top - el.parentElement!.getBoundingClientRect().top)),
  );

test("on a phone a citation of another tab's rulebook opens that tab at the page, under the answer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const answer =
    'Knights hold off the barbarians (Cities And Knights p. 4), and a 7 still moves the robber (Catan p. 5).';
  await stubOperation(page, 'AskRules', () => answerStream(answer));
  await saveTable(page, 'catan', 4, 'cities-and-knights');
  await page.goto('/rules/catan/cities-and-knights');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('What happens on a 7?');
  await page.getByRole('button', { name: 'Send' }).click();

  // On Cities & Knights the assistant reads Catan too, so it cites it.
  await page.getByRole('link', { name: 'Base game p. 5', exact: true }).click();

  await expect(page).toHaveURL(/\/rules\/catan\?page=5$/);
  await expect(page.getByRole('region', { name: 'Catan rules' })).toBeVisible();
  // The reader scrolls the cited page to the top and focuses it, so screen readers announce it.
  const cited = page.getByRole('region', { name: 'Catan rules' }).getByRole('group', { name: /^Page 5 of \d+$/ });
  await expect(cited).toBeFocused();
  await expect(cited).toBeInViewport();
  // Within a pixel: the scroll position is a whole number, and the layout above the reader has half-pixel heights.
  await expect.poll(() => offTarget(cited)).toBeLessThanOrEqual(1);
  // Reopened, the sheet shows the conversation as was, links to the tab asked on, and this tab's reading.
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await expect(page.getByRole('paragraph').filter({ hasText: 'a 7 still moves the robber' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cities & Knights p. 4', exact: true })).toHaveAttribute(
    'href',
    '/rules/catan.cities-and-knights.pdf#page=4',
  );
  await expect(page.getByText(/^Read(ing)? Base game/)).toBeAttached();
});

test('on a phone a jump lands on its page in a rulebook of mixed page sizes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Cranium's pages vary in height; sized like the first until drawn, page 7 would move mid-scroll.
  await stubOperation(page, 'AskRules', () => answerStream('Roll the die to move (p. 7).'));
  await page.goto('/rules/cranium');
  await expect(
    page.getByRole('region', { name: 'Cranium rules' }).getByRole('button', { name: 'Search the rulebook' }),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('How do we move?');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('link', { name: 'p. 7, Cranium rulebook', exact: true }).click();

  await expect(page).toHaveURL(/\/rules\/cranium\?page=7$/);
  const cited = page.getByRole('group', { name: /^Page 7 of \d+$/ });
  await expect(cited).toBeFocused();
  await expect.poll(() => offTarget(cited)).toBe(0);
});

/** The text of the marks on a page: the passage a citation points to, and any search matches. */
const marked = (box: Locator) =>
  box.evaluate((el) => [...el.querySelectorAll('mark')].map((m) => m.textContent).join(' '));

/** Whether a page's first mark is on screen, inside the box the pages scroll in. */
const markOnScreen = (box: Locator) =>
  box.evaluate((el) => {
    const mark = el.querySelector('mark');
    if (!mark) return false;
    const { top, bottom } = mark.getBoundingClientRect();
    const view = el.parentElement!.getBoundingClientRect();
    return top >= view.top && bottom <= Math.min(view.bottom, window.innerHeight);
  });

const ROBBER_ANSWER =
  'If you roll a 7, nobody gets resources and anyone holding more than 7 cards returns half of them (p. 5).';

test('on a desktop a citation opens its page in place and marks the passage it points to', async ({ page }) => {
  await stubOperation(page, 'AskRules', () => answerStream(ROBBER_ANSWER));
  await saveTable(page, 'catan', 4);
  await page.goto('/rules/catan');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('What happens on a 7?');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('link', { name: 'p. 5, Base game', exact: true }).click();

  // In place, not a new tab: the reader scrolls to the page and focuses it.
  await expect(page).toHaveURL(/\/rules\/catan\?page=5$/);
  expect(page.context().pages()).toHaveLength(1);
  const reader = page.getByRole('region', { name: 'Catan rules' });
  const cited = reader.getByRole('group', { name: /^Page 5 of \d+$/ });
  await expect(cited).toBeFocused();
  // The answer's words are found, marked, announced and scrolled into view. A passage found after the
  // page was said follows on its own.
  await expect(reader.getByText(/^(Base game, page 5\. )?Highlighted: If you roll a .7,. no…$/)).toBeAttached({
    timeout: 15_000,
  });
  // Whole sentences, from the one the answer's words start in.
  await expect
    .poll(() => marked(cited))
    .toMatch(
      /^If you roll a .7,. no one receives any resources\. Instead, every player who has more than 7 resource cards .* return them to the bank\.$/,
    );
  await expect.poll(() => markOnScreen(cited)).toBe(true);

  // A search of the reader's own takes the mark's place. The cited page was
  // scrolled to, which hid the toolbar; a step back up brings it back.
  await page.mouse.wheel(0, -40);
  await reader.getByRole('button', { name: 'Search the rulebook' }).click();
  await reader.getByRole('searchbox', { name: 'Search the rulebook' }).fill('largest army');
  await reader.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(reader.getByRole('status')).toHaveText(/^1 of \d+ · page \d+$/);
  await expect.poll(() => marked(cited)).not.toContain('resource cards');
});

test("on a phone a citation marks the passage it points to, on another tab's rulebook", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubOperation(page, 'AskRules', () => answerStream(ROBBER_ANSWER.replace('(p. 5)', '(Catan p. 5)')));
  await saveTable(page, 'catan', 4, 'cities-and-knights');
  await page.goto('/rules/catan/cities-and-knights');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('What happens on a 7?');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('link', { name: 'Base game p. 5', exact: true }).click();

  await expect(page).toHaveURL(/\/rules\/catan\?page=5$/);
  const reader = page.getByRole('region', { name: 'Catan rules' });
  const cited = reader.getByRole('group', { name: /^Page 5 of \d+$/ });
  await expect(cited).toBeFocused();
  await expect.poll(() => marked(cited)).toContain('more than 7 resource cards');
  await expect.poll(() => markOnScreen(cited)).toBe(true);
  await expect(reader.getByText(/^(Base game, page 5\. )?Highlighted: /)).toBeAttached();
});

test('the cited mark covers the words it marks on the page image', async ({ page }) => {
  await stubOperation(page, 'AskRules', () => answerStream(ROBBER_ANSWER));
  await saveTable(page, 'catan', 4);
  await page.goto('/rules/catan');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await page.getByPlaceholder('Ask a question').fill('What happens on a 7?');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('link', { name: 'p. 5, Base game', exact: true }).click();
  const cited = page.getByRole('region', { name: 'Catan rules' }).getByRole('group', { name: /^Page 5 of \d+$/ });
  await expect.poll(() => marked(cited), { timeout: 15_000 }).toContain('return them to the bank.');
  // Where the PDF draws "If" (44.44pt) and "bank." (132.48pt) on catan.pdf p. 5 (594pt wide, from
  // `pdftotext -bbox`). pdf.js uses a stand-in font, so mid-line marks could miss; sentence marks
  // follow text items.
  const edges = await cited.evaluate((el) => {
    const page = el.getBoundingClientRect();
    const k = page.width / 594;
    const marks = [...el.querySelectorAll('mark')];
    return {
      start: marks[0].getBoundingClientRect().left - (page.left + 44.44 * k),
      end: marks.at(-1)!.getBoundingClientRect().right - (page.left + 132.48 * k),
    };
  });
  expect(Math.abs(edges.start)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(edges.end)).toBeLessThanOrEqual(0.5);
});

test("a game's setup card follows the player filter, ticks off, and a chip opens its page", async ({ page }) => {
  await saveTable(page, 'catan', 4);
  await page.goto('/rules/catan?p=4');
  await openSetup(page);
  const card = page.getByRole('region', { name: 'Setup for Catan' });
  // Four players: the saved table's count, with no extension's lines.
  await expect(card.getByRole('checkbox')).toHaveCount(9);
  await expect(card.getByRole('checkbox', { name: /small frame pieces/ })).toHaveCount(0);

  // Experienced players: the board laid out at random, in place of the beginners' map.
  await card.getByRole('button', { name: 'Experienced' }).click();
  await expect(card.getByRole('checkbox')).toHaveCount(10);
  await expect(card.getByRole('checkbox', { name: /up at random/ })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Experienced' })).toHaveAttribute('aria-pressed', 'true');

  // A chip opens the line's rulebook at its page.
  await card.getByRole('link', { name: 'Base game, p.11' }).first().click();
  await expect(page).toHaveURL(/\/rules\/catan\?p=4&page=11$|\/rules\/catan\?page=11$/);
  // The page jumps there once the rulebook has loaded: a tick before that lands on whatever moved under it.
  const cited = page.getByRole('region', { name: 'Catan rules' }).getByRole('group', { name: /^Page 11 of \d+$/ });
  await expect(cited).toBeFocused();

  // Following the chip dropped the dock.
  await openRuleHelper(page);
  await expect(card.getByRole('checkbox')).toHaveCount(10);
  // Every line ticked: the steps fold into Setup done, and Show steps brings them back, all read as done.
  for (const box of await card.getByRole('checkbox').all()) await box.click();
  await expect(card.getByRole('group', { name: 'Setup done' })).toBeVisible();
  await card.getByRole('button', { name: 'Show steps' }).click();
  await expect(card.getByRole('checkbox', { checked: true })).toHaveCount(10);

  // Back on the folded card, Set up again unticks it for the next game night.
  await page.reload();
  await openRuleHelper(page);
  await card.getByRole('button', { name: 'Set up again' }).click();
  await expect(card.getByRole('checkbox', { checked: false })).toHaveCount(10);
  await expect(card.getByRole('checkbox').first()).toBeFocused();
});

// Love Letter has all header buttons. At the narrowest desktop width they must wrap, not squeeze
// the title to nothing (hidden to a test).
test("a rules page's title keeps its room beside a full row of buttons", async ({ page }) => {
  for (const width of [1280, 900]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/rules/love-letter');
    const title = page.getByRole('heading', { level: 1, name: 'Love Letter' });
    await expect(title).toBeVisible();
    expect((await title.boundingBox())!.width).toBeGreaterThan(200);
  }
});

test('a rulebook that differs from our box says so, and lists what we use instead', async ({ page }) => {
  await stubOperation(page, 'Games', () => GAMES_ADJUSTED);
  await page.goto('/rules/catan');
  await openRuleHelper(page);
  await page.getByRole('button', { name: 'Adjusted for our box' }).click();
  const list = page.getByRole('dialog', { name: 'Our older box' });
  await expect(list.getByRole('row', { name: 'Player aid Building costs card' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
});

/** Azul's rulebook searched for "factory": returns the results' next arrow. */
async function searchAzul(page: Page) {
  await page.goto('/rules/azul');
  const reader = page.getByRole('region', { name: 'Azul rules' });
  await expect(reader.getByText('Factory').first()).toBeAttached({ timeout: 15_000 });
  await reader.getByRole('button', { name: 'Search the rulebook' }).click();
  await reader.getByRole('searchbox', { name: 'Search the rulebook' }).fill('factory');
  await reader.getByRole('button', { name: 'Search', exact: true }).click();
  const next = reader.getByRole('button', { name: 'Next match' });
  await expect(next).toBeVisible();
  return next;
}

// Where the dock shows, the search results sit above it.
for (const [width, height] of [
  [402, 874],
  [769, 900],
] as const) {
  test(`the search arrows sit above the dock at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const next = await searchAzul(page);
    const dock = page.getByRole('region', { name: 'Rule Helper' });
    await expect
      .poll(
        async () => (await dock.boundingBox())!.y - (await next.boundingBox())!.y - (await next.boundingBox())!.height,
      )
      .toBeGreaterThanOrEqual(0);
  });
}

// Beside the rulebook, the arrows leave Ask AI its corner.
test('Ask AI leaves the search arrows free at 1470px', async ({ page }) => {
  await page.setViewportSize({ width: 1470, height: 956 });
  const next = await searchAzul(page);
  const ask = page.getByRole('button', { name: 'Ask AI' });
  // The arrows' 44px tap areas reach 6px past what is drawn.
  await expect.poll(async () => (await ask.boundingBox())!.x - (await next.boundingBox())!.x).toBeGreaterThan(32 + 6);
});
