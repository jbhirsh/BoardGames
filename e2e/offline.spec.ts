import type { BrowserContext, Locator, Page } from '@playwright/test';
import { test, expect, operationOf } from './fixtures';
import { GAMES, GAMES_ANSWER, movedAnswer, wishEntries } from './games';
import { saveTable } from './table';

/** Where each game's box art is served, by the game's id: every one the games answer names. */
const ART_URLS = Object.fromEntries(
  [...GAMES_ANSWER.games.collection, ...GAMES_ANSWER.games.wishlist].flatMap((g) => (g.art ? [[g.id, g.art.url]] : [])),
);
const COLLECTION_ART = { catan: ART_URLS.catan };

// The service worker (src/sw/sw.ts) is blocked for every other spec.
test.use({ serviceWorkers: 'allow' });

/**
 * Run in the service worker before its own code: its fetch of the games
 * query gets the API's answer (`answer`, the fixtures' stub) whenever the
 * network carries the request, and fails as any fetch does offline. WebKit's
 * worker fetches skip Playwright's routes, where the fixtures' stub sits, so
 * the stub has to be in the worker itself.
 */
function GAMES_FROM_API(answer: string) {
  const network = self.fetch.bind(self);
  self.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const response = await network(input, init);
    return url.pathname === '/api/graphql' && url.searchParams.get('operationName') === 'Games'
      ? new Response(answer, { headers: { 'Content-Type': 'application/json' } })
      : response;
  };
}

/** Serves the service worker's script with `preludes` run before its own code, and the games query's stub (`answer`) always first. */
async function workerAnswering(context: BrowserContext, answer: unknown, ...preludes: string[]) {
  await context.route('**/sw.js', async (route) => {
    const response = await route.fetch();
    const games = `(${GAMES_FROM_API})(${JSON.stringify(JSON.stringify({ data: answer }))});`;
    return route.fulfill({ response, body: [games, ...preludes, await response.text()].join('\n') });
  });
}

const workerWith = (context: BrowserContext, ...preludes: string[]) =>
  workerAnswering(context, GAMES_ANSWER, ...preludes);

test.beforeEach(({ context }) => workerWith(context));

/**
 * Waits until the service worker has installed and controls the page, and
 * has the games query's answer saved. A page's first ask goes past a worker
 * that doesn't control it yet, so the saved answer is the one the page asks
 * for again when the worker takes control: going offline before that leaves
 * the collection with no copy to come from.
 */
async function controlled(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await answerSaved(page);
}

/**
 * Waits until the service worker has the games query's answer saved (under
 * GAMES_KEY, src/utils/offline.ts), which the collection offline comes from.
 */
async function answerSaved(page: Page) {
  await expect
    .poll(() => page.evaluate(async () => (await caches.match('/api/graphql?operationName=Games')) !== undefined))
    .toBe(true);
}

/** A rulebook no test here saves, so only the network could give it. */
const UNSAVED = '/rules/bananagrams.pdf';

/**
 * Takes the network away, and checks it's gone for the service worker too:
 * asked to save a rulebook it hasn't, as Save for offline asks
 * (src/sw/shell.ts's SAVE_MESSAGE), its own fetch must fail, or a test of
 * what works offline could pass on files fetched live. Asked by message,
 * so the failed fetch is the worker's alone, not a page error.
 */
async function goOffline(context: BrowserContext) {
  await context.setOffline(true);
  const [page] = context.pages();
  // The switch reaches the worker's network a moment after setOffline returns:
  // wait until a fetch of anything the worker doesn't answer fails, so the
  // save below can't ride the old connection and store the file.
  await expect
    .poll(() =>
      page.evaluate(() =>
        fetch('/offline-probe', { cache: 'no-store' }).then(
          () => 'online',
          () => 'offline',
        ),
      ),
    )
    .toBe('offline');
  const outcome = await page.evaluate(
    (path) =>
      navigator.serviceWorker.ready.then(
        (registration) =>
          new Promise<string>((resolve) => {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = ({ data }: MessageEvent<{ state: string }>) => {
              if (data.state !== 'saving') resolve(data.state);
            };
            registration.active!.postMessage({ type: 'gameroom-rulebook', path, save: true }, [port2]);
          }),
      ),
    UNSAVED,
  );
  expect(outcome, `the service worker saved ${UNSAVED} offline: it still reaches the network`).toBe('failed');
}

async function goOnline(context: BrowserContext) {
  await context.setOffline(false);
}

/** The rules page's status for a rulebook saved on this device (not the live region's "…device."). */
const savedStatus = (page: Page) => page.getByText('Saved on this device', { exact: true });

/** Whether the service worker has a rulebook saved. */
const inCache = (page: Page, pdf: string) =>
  page.evaluate(async (path) => (await caches.match(path)) !== undefined, pdf);

/** Waits until a rulebook opened while online is saved for offline. */
async function saved(page: Page, pdf: string) {
  await expect.poll(() => inCache(page, pdf), { timeout: 15_000 }).toBe(true);
}

/**
 * Saves the rulebook on screen with its Save for offline button, as a
 * large one (3 MB or more) needs: opening it saves only a small one.
 */
async function saveForOffline(page: Page) {
  await page.getByRole('button', { name: 'Save for offline' }).click();
  await expect(savedStatus(page)).toBeVisible({ timeout: 15_000 });
}

/**
 * Waits until the rulebook reader's own files are saved, which the service
 * worker does once a rulebook is: the JPEG 2000 decoder stands for them.
 */
async function readerSaved(page: Page) {
  await expect
    .poll(() => page.evaluate(async () => (await caches.match('/pdfjs/wasm/openjpeg.wasm')) !== undefined), {
      timeout: 15_000,
    })
    .toBe(true);
}

/**
 * Run in the service worker before its own code: its cache refuses a
 * rulebook with the quota error a full device gives.
 */
function FULL_FOR_RULEBOOKS() {
  const put = Cache.prototype.put;
  Cache.prototype.put = function (request, response) {
    const url = request instanceof Request ? request.url : String(request);
    return /\/rules\/[^/]+\.pdf$/.test(new URL(url, location.href).pathname)
      ? Promise.reject(new DOMException('No room', 'QuotaExceededError'))
      : put.call(this, request, response);
  };
}

/** A hash of a rulebook page's drawing, once it is drawn (its text is laid over it after). */
async function drawing(group: Locator): Promise<string> {
  await group.scrollIntoViewIfNeeded();
  await expect
    .poll(() => group.evaluate((el) => el.querySelector('.textLayer')?.childElementCount ?? 0), { timeout: 15_000 })
    .toBeGreaterThan(0);
  return group.evaluate(async (el) => {
    const canvas = el.querySelector('canvas')!;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels));
    return `${canvas.width}x${canvas.height} ${[...hash].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  });
}

/**
 * Opens a rulebook while online after a first visit (at p. 1), saving it
 * with Save for offline if `tap` (a large one), then scrolls to page `n`
 * with no network, then online again: the page's drawing both ways. A page
 * whose images need a decoder the reader never fetched online would be
 * missing them offline.
 */
async function offlineAndOnline(
  page: Page,
  context: BrowserContext,
  slug: string,
  name: string,
  n: number,
  tap = false,
) {
  await page.goto('/');
  await controlled(page);
  await page.goto(`/rules/${slug}`);
  const reader = page.getByRole('region', { name: `${name} rules` });
  await expect(reader.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  if (tap) await saveForOffline(page);
  await saved(page, `/rules/${slug}.pdf`);
  await readerSaved(page);

  await goOffline(context);
  await page.reload();
  const shown = reader.getByRole('group', { name: `Page ${n} of ` });
  const offline = await drawing(shown);

  await goOnline(context);
  await page.reload();
  return { offline, online: await drawing(shown) };
}

test('after a first visit, the installed site lists the collection, checks words and keeps score with no network', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await controlled(page);
  await answerSaved(page);
  // Box art opened in its own tab is a page too, and must not stand in for
  // the app.
  await page.goto(COLLECTION_ART.catan);
  await goOffline(context);

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
  await expect(page.getByText(`${GAMES.length} games`, { exact: true })).toBeVisible();
  // Box art, saved with the games answer: the hero's Catan box drew.
  const box = page.getByRole('button', { name: 'Show Catan in the list' });
  await expect.poll(() => box.evaluate((cover) => cover.querySelector('img')?.naturalWidth ?? 0)).toBeGreaterThan(0);

  // A page not opened yet still loads: every page is the same saved app.
  await page.goto('/rules/bananagrams');
  await page.getByRole('button', { name: 'Word Checker', exact: true }).click();
  await page.getByPlaceholder('Enter a word...').fill('banana');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  // The dictionary is out of reach; the saved word list answers.
  await expect(page.getByText('Valid word', { exact: true })).toBeVisible();

  // So does the saved list of newer words ENABLE predates.
  await page.getByPlaceholder('Enter a word...').fill('qi');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.getByText('qi', { exact: true })).toBeVisible();
  await expect(page.getByText('Valid word', { exact: true })).toBeVisible();

  // The score calculator, whose code (like every page's but the home
  // page's) loads when it is opened, saved at install all the same.
  await page.goto('/score/7-wonders');
  await expect(page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('spinbutton', { name: /Military/ }).fill('5');
  await page.getByRole('spinbutton', { name: /Civilian/ }).fill('10');
  await expect(page.getByText('15 VP', { exact: true })).toBeVisible();

  // The table timer and who goes first (#422), their code saved at install
  // too, and their sounds and clock needing no network.
  await page.goto('/timer/poetry-for-neanderthals');
  await expect(page.getByRole('heading', { level: 1, name: 'Table Timer', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.goto('/first');
  await expect(page.getByRole('heading', { level: 1, name: 'Who goes first', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Spin' }).click();
  await expect(page.getByRole('status')).toContainText('goes first', { timeout: 10_000 });
});

test('a first visit has the collection saved once the service worker takes control, and lists it offline', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await expect(page.getByText(`${GAMES.length} games`, { exact: true })).toBeVisible();
  // That first ask went past a worker not yet in charge. Taking control, it
  // has the page ask once more, and keeps that answer: no reload needed.
  await controlled(page);
  await answerSaved(page);
  await goOffline(context);

  await page.reload();
  await expect(page.getByText(`${GAMES.length} games`, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `More about ${GAMES[0].name}` })).toBeVisible();
  await expect(page.getByText("The collection didn't load", { exact: false })).toHaveCount(0);
  await goOnline(context);
});

test("the wishlist, seen once online, lists its games offline from the games query's saved answer", async ({
  page,
  context,
}) => {
  await page.goto('/?c=want');
  await controlled(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeVisible();
  await expect(page.getByText(`${wishEntries(GAMES_ANSWER.games.wishlist)} games`, { exact: true })).toBeVisible();
  await goOffline(context);

  await page.reload();
  await expect(page.getByText(`${wishEntries(GAMES_ANSWER.games.wishlist)} games`, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `More about ${GAMES_ANSWER.games.wishlist[0].name}` })).toBeVisible();
  await goOnline(context);
});

test("the wishlist's box art, seen once online, shows on its cards with no network", async ({ page, context }) => {
  await page.goto('/');
  await controlled(page);
  await page.goto('/?c=want&v=grid');
  // The art in storage the cards near the screen drew (the rest loads
  // lazily, and a friend's suggestion shows BoardGameGeek's, which the
  // worker leaves alone), once the worker has saved it from the games
  // answer: every picture the answer names, not just the ones drawn.
  const art = page.getByRole('img', { name: / box art$/ });
  const drawn = () =>
    art.evaluateAll((imgs) =>
      (imgs as HTMLImageElement[])
        .filter((img) => img.getAttribute('src')!.startsWith('/art/') && img.complete && img.naturalWidth > 0)
        .map((img) => ({ name: img.alt, src: img.getAttribute('src')! })),
    );
  await expect.poll(async () => (await drawn()).length).toBeGreaterThanOrEqual(3);
  const seen = await drawn();
  await expect
    .poll(
      () =>
        page.evaluate(async (paths) => {
          for (const path of paths) if (!(await caches.match(path))) return false;
          return true;
        }, Object.values(ART_URLS)),
      { timeout: 15_000 },
    )
    .toBe(true);

  await goOffline(context);
  await page.reload();
  for (const { name } of seen) {
    const img = page.getByRole('img', { name, exact: true });
    // The hero's covers load the same files, so a card far down the list
    // can draw online from the memory cache without coming near the
    // screen; offline it waits, lazily, until it does.
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth), { message: name })
      .toBeGreaterThan(0);
  }
});

test('a large rulebook saved with Save for offline draws offline, its JPEG 2000 pages included', async ({
  page,
  context,
}) => {
  // Catan's p. 5 is drawn over a JPEG 2000 image; at 3.7 MB, opening it
  // doesn't save it.
  const { offline, online } = await offlineAndOnline(page, context, 'catan', 'Catan', 5, true);
  expect(offline).toBe(online);
});

test('a saved rulebook draws offline a page with images never opened online', async ({ page, context }) => {
  // Azul's only JPEG 2000 image is on p. 6, which opening the rulebook at
  // p. 1 never draws: its decoder comes with the saved rulebook.
  const { offline, online } = await offlineAndOnline(page, context, 'azul', 'Azul', 6);
  expect(offline).toBe(online);
});

test('a small rulebook saves itself on its first open, says so, and reads offline', async ({ page, context }) => {
  await page.goto('/');
  await controlled(page);
  // Azul's rulebook is 1.5 MB, under the 3 MB a first open saves.
  await page.goto('/rules/azul');
  const reader = page.getByRole('region', { name: 'Azul rules' });
  await expect(reader.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  const savedHere = savedStatus(page);
  await expect(savedHere).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save for offline' })).toHaveCount(0);
  await readerSaved(page);

  await goOffline(context);
  await page.reload();
  await expect(reader.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  await expect(savedHere).toBeVisible();
  await expect(page.getByText(/Not saved on this device/)).toHaveCount(0);
});

test("a large rulebook isn't saved by opening it, and offline says to tap Save for offline next time", async ({
  page,
  context,
}) => {
  await page.goto('/');
  await controlled(page);
  // Ticket to Ride's rulebook is 3.6 MB.
  await page.goto('/rules/ticket-to-ride');
  await expect(
    page.getByRole('region', { name: 'Ticket to Ride rules' }).getByRole('button', { name: 'Search the rulebook' }),
  ).toBeEnabled();
  // Described by the Download link's size, the third item in its row.
  const save = page.getByRole('button', { name: 'Save for offline' });
  await expect(save).toHaveAccessibleDescription('3.6 MB');
  expect(await inCache(page, '/rules/ticket-to-ride.pdf')).toBe(false);
  const download = page.getByRole('link', { name: 'Download PDF' });
  const open = page.getByRole('link', { name: 'Open PDF' });
  // The save control sits in the reader's toolbar, left of Download and
  // Open (icons); on a phone it is named for its fewer words ("Save
  // offline": a name holds the words it shows).
  const widths = [
    [1280, 'Save for offline'],
    [414, 'Save offline'],
    [375, 'Save offline'],
    [320, 'Save offline'],
  ] as const;
  for (const [width, name] of widths) {
    await page.setViewportSize({ width, height: 812 });
    const item = page.getByRole('button', { name, exact: true });
    await expect(item).toBeVisible();
    await expect(download).toBeVisible();
    await expect(open).toBeVisible();
    // The toolbar reflows after the viewport change, so the three boxes are read until they agree on the end state
    // (a single read caught Open and Download 18px apart mid-reflow at 375px).
    await expect
      .poll(
        async () => {
          const [d, o, s] = await Promise.all([download.boundingBox(), open.boundingBox(), item.boundingBox()]);
          return {
            sameRow: o!.y === d!.y,
            openRightOfDownload: o!.x > d!.x,
            saveLeftOfDownload: s!.x < d!.x,
            openOnScreen: o!.x + o!.width <= width,
          };
        },
        { message: `at ${width}px` },
      )
      .toEqual({ sameRow: true, openRightOfDownload: true, saveLeftOfDownload: true, openOnScreen: true });
  }

  await goOffline(context);
  await page.reload();
  // The notice names the button as it reads: "Save offline" on a phone.
  const notice = page.getByText(/^Not saved on this device yet\. Tap Save/);
  await expect(notice).toBeVisible();
  expect(await notice.evaluate((el) => (el as HTMLElement).innerText)).toBe(
    'Not saved on this device yet. Tap Save offline next time you have signal.',
  );
  await page.setViewportSize({ width: 1280, height: 812 });
  expect(await notice.evaluate((el) => (el as HTMLElement).innerText)).toBe(
    'Not saved on this device yet. Tap Save for offline next time you have signal.',
  );
  await expect(page.getByRole('button', { name: /^Save (for )?offline/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveCount(0);
});

test('a large rulebook saved with Save for offline reads offline, and says it is saved', async ({ page, context }) => {
  await page.goto('/');
  await controlled(page);
  await page.goto('/rules/ticket-to-ride');
  const reader = page.getByRole('region', { name: 'Ticket to Ride rules' });
  await expect(reader.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  await saveForOffline(page);
  await readerSaved(page);

  await goOffline(context);
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  await reader.getByRole('button', { name: 'Search the rulebook' }).click();
  await reader.getByRole('searchbox', { name: 'Search the rulebook' }).fill('destination tickets');
  await reader.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(reader.getByRole('status')).toHaveText(/^1 of \d+ · page \d+$/);
});

test('a rulebook the device has no room for says so, with nothing to try again', async ({ page, context }) => {
  // No room for a rulebook: the service worker's script, as this test
  // fetches it, first makes its cache refuse one as a full device does.
  await workerWith(context, `(${FULL_FOR_RULEBOOKS})();`);
  await page.goto('/');
  await controlled(page);
  await page.goto('/rules/ticket-to-ride');
  await expect(
    page.getByRole('region', { name: 'Ticket to Ride rules' }).getByRole('button', { name: 'Search the rulebook' }),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Save for offline' }).click();
  await expect(page.getByText('Not enough space on this device', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: /Try again/ })).toHaveCount(0);
  expect(await inCache(page, '/rules/ticket-to-ride.pdf')).toBe(false);
});

test('a rulebook opened once reads on a phone with no network', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/rules/azul');
  await controlled(page);
  // The first open came before the worker was in charge; open it again so
  // the worker sees it and saves the whole file.
  await page.reload();
  const reader = page.getByRole('region', { name: 'Azul rules' });
  await expect(reader.getByRole('button', { name: 'Search the rulebook' })).toBeEnabled();
  await saved(page, '/rules/azul.pdf');

  await goOffline(context);
  await page.reload();
  await reader.getByRole('button', { name: 'Search the rulebook' }).click();
  await reader.getByRole('searchbox', { name: 'Search the rulebook' }).fill('factory display');
  await reader.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(reader.getByRole('status')).toHaveText(/^1 of \d+ · page \d+$/);
});

test('offline on a rules page, the chat says the assistant needs a connection and waits for one', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await controlled(page);
  await saveTable(page, 'catan', 4);
  await page.goto('/rules/catan');
  // The rulebook drawn and saved first, so it still works offline, as the
  // chat says (one not saved couldn't draw the pages it hasn't fetched).
  await expect(
    page.getByRole('region', { name: 'Catan rules' }).getByRole('button', { name: 'Search the rulebook' }),
  ).toBeEnabled();
  await saveForOffline(page);
  await saved(page, '/rules/catan.pdf');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  const send = page.getByRole('button', { name: 'Send' });
  const starter = page.getByRole('group', { name: 'Try asking' }).getByRole('button').first();
  await expect(starter).toBeEnabled();

  await goOffline(context);
  const reason = "You're offline — the assistant needs a connection. The rulebook below still works.";
  await expect(page.getByText(reason)).toBeVisible();
  await page.getByPlaceholder('Ask a question').fill('Can I build on the coast?');
  await expect(send).toBeDisabled();
  await expect(send).toHaveAccessibleDescription(reason);
  await expect(starter).toBeDisabled();

  await goOnline(context);
  await expect(page.getByText(reason)).toHaveCount(0);
  await expect(send).toBeEnabled();
  await expect(starter).toBeEnabled();
});

test("a rulebook never opened says offline that it isn't saved, with no dead links to it", async ({
  page,
  context,
}) => {
  await page.goto('/');
  await controlled(page);
  await goOffline(context);

  await page.goto('/rules/azul');
  await expect(page.getByRole('heading', { level: 1, name: 'Azul' })).toBeVisible();
  await expect(page.getByText('Not saved on this device yet. Open it once with signal.')).toBeVisible();
  await expect(page.getByText(/couldn’t be shown here/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open PDF' })).toHaveCount(0);
  // Nothing to search either.
  await expect(page.getByRole('search')).toHaveCount(0);
});

test('a rulebook that failed offline loads by itself when the network comes back', async ({ page, context }) => {
  await page.goto('/');
  await controlled(page);
  await goOffline(context);
  await page.goto('/rules/azul');
  const notSaved = page.getByText('Not saved on this device yet. Open it once with signal.');
  await expect(notSaved).toBeVisible();

  await goOnline(context);
  await expect(
    page.getByRole('region', { name: 'Azul rules' }).getByRole('button', { name: 'Search the rulebook' }),
  ).toBeEnabled();
  await expect(notSaved).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Download PDF' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open PDF' })).toBeVisible();
});

test('the saved rulebook answers byte ranges the way the server does', async ({ page }) => {
  await page.goto('/rules/azul');
  await controlled(page);
  await page.reload();
  await saved(page, '/rules/azul.pdf');

  const answer = await page.evaluate(async () => {
    const part = await fetch('/rules/azul.pdf', { headers: { Range: 'bytes=0-4' } });
    const head = await fetch('/rules/azul.pdf', { method: 'HEAD' });
    const past = await fetch('/rules/azul.pdf', { headers: { Range: 'bytes=999999999-' } });
    return {
      status: part.status,
      range: part.headers.get('Content-Range'),
      text: await part.text(),
      size: head.headers.get('Content-Length'),
      past: past.status,
    };
  });
  expect(answer.status).toBe(206);
  expect(answer.text).toBe('%PDF-');
  expect(answer.range).toBe(`bytes 0-4/${answer.size}`);
  expect(answer.past).toBe(416);
});

test('the API goes to the network, never the service worker', async ({ page }) => {
  await page.goto('/?c=want');
  await controlled(page);
  // Once the worker is in charge, the app's code comes from it and the
  // votes (stubbed by the fixtures, so offline can't show it) still don't.
  const [votes, code] = await Promise.all([
    page.waitForResponse((response) => operationOf(response.request())?.operationName === 'WishlistVotes'),
    page.waitForResponse((response) => /\/assets\/index-[^/]+\.js$/.test(response.url())),
    page.reload(),
  ]);
  expect(votes.fromServiceWorker()).toBe(false);
  expect(code.fromServiceWorker()).toBe(true);
});

test('games the owner moved, one on its way and one on the shelf, come back from the saved answer with no network', async ({
  page,
  context,
}) => {
  // Lost Cities bought and on its way, Nemesis bought and here: both in the answer the worker saves.
  const soon = movedAnswer('lost-cities', { status: 'ARRIVING', group: 'strat', arriving: 'December 2' }).games;
  const here = movedAnswer('nemesis', { status: 'OWNED', group: 'coop' }).games;
  await workerAnswering(context, {
    games: {
      ...soon,
      wishlist: soon.wishlist.filter((w) => w.id !== 'nemesis'),
      collection: [...soon.collection, here.collection.at(-1)],
    },
  });
  await page.goto('/');
  await controlled(page);
  await goOffline(context);

  await page.goto('/?v=grid');
  await expect(page.getByText(`${GAMES.length + 1} games`, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Nemesis' })).toBeVisible();
  const comingSoon = page.getByRole('region', { name: 'Coming Soon' });
  await expect(comingSoon.getByRole('heading', { level: 3, name: 'Lost Cities' })).toBeVisible();
  // Filtered to the game: other games on their way carry the same sort of pill.
  await page.goto('/?v=grid&q=lost%20cities');
  await expect(comingSoon.getByRole('button', { name: 'Lost Cities: arriving December 2' })).toBeVisible();
  // Neither is on the wishlist any more.
  await page.goto('/?c=want&v=grid&q=lost%20cities');
  await expect(page.getByRole('heading', { name: 'Lost Cities' })).toHaveCount(0);
});
