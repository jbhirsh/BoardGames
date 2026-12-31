import {
  test as base,
  expect,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type Request,
  type Route,
} from '@playwright/test';

/**
 * Shared spec setup: deterministic stubs, nothing leaves the machine. GraphQL stubs answer by
 * operation (stubOperation), auth by path (stubAuth, signed out). Unstubbed /api calls fail.
 * Import `test`/`expect` from here.
 */

/** A one-pixel WebP. */
const DOT = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=';

/** The anonymous voter id the page finds in localStorage, so vote bodies are exact. */
export const ANON_ID = 'e2e-anon-00000001';

import { recordCoverage } from './coverage/record.ts';
import { GAMES_WITH_CARDS } from './cards';
import { SUGGESTION } from './games';
import { pieceDiscs } from './fixtures/pieceDiscs';

export { SUGGESTION };

/**
 * Dominion's card pictures as plain colors, a hue each, with a whole card's name on it. The real ones
 * are only in the databases: this repository is public, and the art isn't ours to give out.
 */
const KINGDOM_NAMES = (
  'Copper,Curse,Duchy,Estate,Gold,Province,Silver,Artisan,Bandit,' +
  'Bureaucrat,Cellar,Chapel,Council Room,Festival,Gardens,Harbinger,Laboratory,Library,' +
  'Market,Merchant,Militia,Mine,Moat,Moneylender,Poacher,Remodel,Sentry,' +
  'Smithy,Throne Room,Vassal,Village,Witch,Workshop,Baron,Bridge,Conspirator,' +
  'Courtier,Courtyard,Diplomat,Duke,Harem (Farm),Ironworks,Lurker,Masquerade,Mill,' +
  'Mining Village,Minion,Nobles,Patrol,Pawn,Replace,Secret Passage,Shanty Town,Steward,' +
  'Swindler,Torturer,Trading Post,Upgrade,Wishing Well'
).split(',');
const kingdomPictures = (whole: boolean) =>
  KINGDOM_NAMES.map((name, i) => {
    const color = `hsl(${(i * 47) % 360} 40% 45%)`;
    const svg = whole
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 936"><rect width="600" height="936" rx="33" fill="${color}"/><text x="300" y="90" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="58" font-weight="700" fill="#fff">${name.replace(/ \(.*/, '')}</text></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 45"><path fill="${color}" d="M0 0h64v45H0z"/></svg>`;
    return { name, image: `data:image/svg+xml,${encodeURIComponent(svg)}` };
  });

/** Stored vote counts; wishlistVotes reports 0 for every other id it is asked about. */
const VOTE_COUNTS: Record<string, number> = { splendor: 3, [SUGGESTION.id]: 1 };

/** The entries this visitor has voted for, so a voted heart is in the default answer too (ci#362's fixture check). */
const MY_VOTES = new Set(['wingspan']);

/** The rules assistant's stubbed reply, in Markdown as the model writes it. */
export const CHAT_ANSWER = 'Yes. **Every player** answers each question, then you vote.';

interface ApiStubs {
  /** `/api/*` requests and GraphQL operations no stub claims; the test fails if any were made. */
  unexpected: string[];
}

/** An operation the page sent: its name and variables. */
export interface Operation {
  operationName: string;
  variables: Record<string, unknown>;
}

/** The GraphQL operation a request carries (POST body or GET query), or null. */
export function operationOf(request: Request): Operation | null {
  const url = new URL(request.url());
  if (url.pathname !== '/api/graphql') return null;
  if (request.method() === 'GET') {
    const name = url.searchParams.get('operationName');
    const vars: unknown = JSON.parse(url.searchParams.get('variables') ?? '{}');
    return name
      ? { operationName: name, variables: typeof vars === 'object' && vars !== null ? { ...vars } : {} }
      : null;
  }
  if (request.method() !== 'POST') return null;
  const body: unknown = request.postDataJSON();
  if (typeof body !== 'object' || body === null || !('operationName' in body)) return null;
  const { operationName, variables }: { operationName?: unknown; variables?: unknown } = body;
  if (typeof operationName !== 'string') return null;
  return {
    operationName,
    variables: typeof variables === 'object' && variables !== null ? { ...variables } : {},
  };
}

/** A whole reply rather than `data`: GraphQL errors, another status, or a body of the stub's own. */
class Reply {
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
  constructor(status: number, body: string, contentType = 'application/json') {
    this.status = status;
    this.body = body;
    this.contentType = contentType;
  }
}

const sse = (data: unknown) => `event: next\ndata: ${JSON.stringify(data)}\n\n`;
const COMPLETE = 'event: complete\ndata:\n\n';

/** A refused operation as the API answers it: its status, and one error carrying its code and message. */
export const refusal = (status: number, code: string, message: string) =>
  new Reply(status, JSON.stringify({ errors: [{ message, extensions: { code } }] }));

/** The rules assistant's answer as the API streams it: one server-sent event per chunk, then complete. */
export const answerStream = (...chunks: string[]) =>
  new Reply(200, chunks.map((text) => sse({ data: { askRules: text } })).join('') + COMPLETE, 'text/event-stream');

/** A refused question as the API streams it: its status and one event carrying the error. */
export const streamRefusal = (status: number, code: string, message: string) =>
  new Reply(status, sse({ errors: [{ message, extensions: { code } }] }) + COMPLETE, 'text/event-stream');

/** Answers with the operation's `data`, or with a whole Reply. */
async function answer(route: Route, out: unknown): Promise<void> {
  if (out instanceof Reply) return route.fulfill({ status: out.status, contentType: out.contentType, body: out.body });
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: out }) });
}

/** The stored cards' query out of a `Games` stub's answer, so that one stub holds a spec's whole database. */
function cardsOf(out: unknown): unknown {
  if (out instanceof Reply) return out;
  return { approvedCards: (out as { games: { cards?: unknown[] } }).games.cards ?? [] };
}

/** Answers one operation by name with `stub`; others pass on. Spec stubs are tried first. */
export async function stubOperation(
  page: Page,
  name: string,
  stub: (variables: Record<string, unknown>) => unknown,
): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) => {
      const op = operationOf(route.request());
      if (op?.operationName === name) return answer(route, stub(op.variables));
      if (name === 'Games' && op?.operationName === 'ApprovedCards') return answer(route, cardsOf(stub(op.variables)));
      return route.fallback();
    },
  );
}

/** Holds the games query until the returned function is called, like a slow first visit. */
export async function holdGames(page: Page): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname === '/api/graphql',
    async (route) => {
      if (operationOf(route.request())?.operationName === 'Games') await held;
      return route.fallback();
    },
  );
  return release;
}

/** A request to Better Auth: its method and its JSON body, if any. */
export interface AuthRequest {
  method: string;
  body: unknown;
}

/** Answers one Better Auth route with `stub`'s JSON or Reply; a 403 with a `code` refuses. */
export async function stubAuth(page: Page, path: string, stub: (request: AuthRequest) => unknown): Promise<void> {
  await page.route(
    (url) => url.pathname === `/api/auth${path}`,
    (route) => {
      const request = route.request();
      const text = request.postData();
      return answerAuth(route, stub({ method: request.method(), body: text ? (JSON.parse(text) as unknown) : null }));
    },
  );
}

/** Answers with `out` as JSON, or with a whole Reply. */
async function answerAuth(route: Route, out: unknown): Promise<void> {
  if (out instanceof Reply) return route.fulfill({ status: out.status, contentType: out.contentType, body: out.body });
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
}

/** Better Auth's refusal: its status and code. */
export const authRefusal = (status: number, code: string) => new Reply(status, JSON.stringify({ code, message: code }));

async function stubBackend(page: Page, baseURL: string, unexpected: string[]): Promise<void> {
  const origin = new URL(baseURL).origin;
  const isApi = (url: URL, path: string) => url.origin === origin && url.pathname === path;

  // Routes are tried newest first, so this catch-all goes first; anything off-origin is aborted.
  await page.route(
    (url) => url.origin !== origin,
    (route) => route.abort('blockedbyclient'),
  );

  // Unstubbed /api calls are answered but recorded, so the test fails.
  await page.route(
    (url) => url.origin === origin && url.pathname.startsWith('/api/'),
    (route) => {
      unexpected.push(`${route.request().method()} ${route.request().url()}`);
      return route.fulfill({ status: 501, body: 'not stubbed' });
    },
  );

  // Vercel Analytics loads its script from the deployment; preview has none.
  await page.route(
    (url) => url.origin === origin && url.pathname.startsWith('/_vercel/'),
    (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }),
  );

  // A GraphQL operation none of the stubs below answers: recorded by name.
  await page.route(
    (url) => isApi(url, '/api/graphql'),
    (route) => {
      const op = operationOf(route.request());
      unexpected.push(op ? `operation ${op.operationName}` : `${route.request().method()} ${route.request().url()}`);
      return route.fulfill({ status: 501, body: 'not stubbed' });
    },
  );

  await stubOperation(page, 'Session', () => ({ session: { admin: false } }));
  // Signed out: no Better Auth session either.
  await stubAuth(page, '/get-session', () => null);
  await stubOperation(page, 'Games', () => GAMES_WITH_CARDS);
  // One picture, so a campaign picker's scene script runs.
  await stubOperation(page, 'CampaignPictures', () => ({ campaignPictures: [{ name: 's1', image: DOT }] }));
  await stubOperation(page, 'KingdomPictures', ({ whole }) => ({ kingdomPictures: kingdomPictures(whole === true) }));
  await stubOperation(page, 'RulePictures', ({ names }) => ({ rulePictures: pieceDiscs(names) }));
  // A count for every id asked about, zeros included; a vote answers the
  // entry's new count.
  await stubOperation(page, 'WishlistVotes', ({ ids }) => ({
    wishlistVotes: {
      counts: (Array.isArray(ids) ? ids : []).map((id: unknown) => ({ id, count: VOTE_COUNTS[String(id)] ?? 0 })),
      myVotes: (Array.isArray(ids) ? ids : []).filter((id: unknown) => MY_VOTES.has(String(id))),
    },
  }));
  await stubOperation(page, 'Vote', ({ itemId, vote }) => ({
    vote: { count: (VOTE_COUNTS[String(itemId)] ?? 0) + Number(vote) },
  }));

  await stubOperation(page, 'AskRules', () => answerStream(CHAT_ANSWER));
  // The edit sheet asks for a waiting draft (#391): none unless a spec says so.
  await stubOperation(page, 'WriteUpDraft', () => ({ writeUpDraft: null }));
  // And its drafted setup, Scoring Rules and Score Calculator (#517): none.
  await stubOperation(page, 'GameCards', () => ({ gameCards: [] }));
  // And the tools suggested for a game, which its write-up sheet lists: none.
  await stubOperation(page, 'ToolIdeas', () => ({ toolIdeas: [] }));
  // And where its Fill in run stands: none, unless a spec says otherwise.
  await stubOperation(page, 'FillInRun', () => ({ fillInRun: NO_RUN }));
  // The owner's box art picker (#408) asks which covers a game's editions offer: none, unless a spec says otherwise.
  await stubOperation(page, 'BoxArtCovers', () => ({ boxArtCovers: { outcome: 'none', covers: [] } }));
}

/** A game with no fill-in run, as the owner's query answers it. */
const NO_RUN = { available: true, state: 'NONE', url: null, jobs: [] };

/**
 * WebKit's console errors that Playwright reports as page errors, split at their first colon. They
 * are failed loads and a cut-off Cache API call, logged even when caught. Real errors still count.
 */
const WEBKIT_LOG = /^(Fetch API cannot load http|Cannot load http|FetchEvent\.respondWith received an error)/;
const isWebKitLog = ({ name, message }: Error) =>
  WEBKIT_LOG.test(name) || (name === 'Cache API operation failed' && message === 'Context is stopped');

/**
 * Hides Linux WebKit's classic scrollbars, which take 6px; Safari's overlay ones don't, so the
 * layout would differ.
 */
function OVERLAY_SCROLLBARS() {
  const style = document.createElement('style');
  style.textContent = '::-webkit-scrollbar { display: none; }';
  const add = () => document.documentElement.append(style);
  if (document.documentElement) add();
  else
    new MutationObserver((_, observer) => {
      if (!document.documentElement) return;
      observer.disconnect();
      add();
    }).observe(document, { childList: true });
}

/** What a test holds its pages to, and the contexts of the further pages it made. */
interface Strays {
  unexpected: string[];
  pageErrors: string[];
  /** both lists in the order `strayed` first saw them, and how much of each it has taken */
  log: string[];
  seen: [number, number];
  baseURL: string;
  options: BrowserContextOptions;
  contexts: BrowserContext[];
}

const STRAYS = new WeakMap<Page, Strays>();

/** Stubs a page's backend and records what it strays into. */
async function stubPage(page: Page, { baseURL, unexpected, pageErrors }: Strays): Promise<void> {
  page.on('pageerror', (err) => {
    if (!isWebKitLog(err)) pageErrors.push(err.message);
  });
  await page.addInitScript((id) => {
    window.localStorage.setItem('wishlist:anonId', id);
  }, ANON_ID);
  await page.addInitScript(OVERLAY_SCROLLBARS);
  await stubBackend(page, baseURL, unexpected);
}

/**
 * One more page for a test's `page`, in a context of its own (storage is a context's) and stubbed
 * alike. What it strays into fails the same test.
 */
export async function anotherPage(first: Page): Promise<Page> {
  const strays = STRAYS.get(first)!;
  const context = await first.context().browser()!.newContext(strays.options);
  strays.contexts.push(context);
  const page = await context.newPage();
  await stubPage(page, strays);
  return page;
}

/**
 * What `page` and its further pages have strayed into so far: what fails the test as it ends. It only
 * grows at its end, as a generated shot reads what was added since it last looked (generate.ts).
 */
export function strayed(page: Page): string[] {
  const strays = STRAYS.get(page);
  if (!strays) return [];
  const { log, seen, unexpected, pageErrors } = strays;
  log.push(...unexpected.slice(seen[0]), ...pageErrors.slice(seen[1]));
  strays.seen = [unexpected.length, pageErrors.length];
  return log;
}

export const test = base.extend<{ api: ApiStubs; _coverage: undefined }>({
  // The coverage check's record of each shot (e2e/coverage/record.ts).
  _coverage: [
    async ({ page }, use, info) => {
      const start = Date.now();
      await use(undefined);
      await recordCoverage(page, info, start);
    },
    { auto: true },
  ],
  api: [
    async ({ page, baseURL }, use, info) => {
      const strays: Strays = {
        unexpected: [],
        pageErrors: [],
        log: [],
        seen: [0, 0],
        baseURL: baseURL!,
        options: info.project.use,
        contexts: [],
      };
      STRAYS.set(page, strays);
      await stubPage(page, strays);

      await use({ unexpected: strays.unexpected });

      await Promise.all(strays.contexts.map((c) => c.close()));
      expect(strays.unexpected, 'every /api call and operation is stubbed').toEqual([]);
      expect(strays.pageErrors, 'no uncaught errors in the page').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Resolves with the variables of the next `name` operation the page sends; start it before the click that sends it. */
export async function nextOperation(page: Page, name: string): Promise<Record<string, unknown>> {
  const request = await page.waitForRequest((req) => operationOf(req)?.operationName === name);
  return operationOf(request)?.variables ?? {};
}

/** Opens the Rule Helper's Setup tab (#624); `tap` for the phone project. */
export async function openSetup(page: Page, tap = false): Promise<void> {
  const press = (button: ReturnType<Page['getByRole']>) => (tap ? button.tap() : button.click());
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const tab = page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true });
  // The toggle says Rule Helper while the card is closed; a card that asks for a count opens by itself.
  await toggle.or(tab).waitFor();
  if (await toggle.isVisible()) await press(toggle);
  await press(tab);
}

/** Opens the Rule Helper's Game end tab, where padless games' Scoring Rules are (#624). */
export async function openGameEnd(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const tab = page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Game end', exact: true });
  await toggle.or(tab).waitFor();
  if (await toggle.isVisible()) await toggle.click();
  await tab.click();
}

/**
 * Opens the Rule Helper if it is closed (a card that asks for a count opens by itself). Beside the rulebook that is
 * its button; in the dock, whose tabs are always there, its handle.
 */
export async function openRuleHelper(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const group = page.getByRole('group', { name: 'Rule Helper' });
  await toggle.or(group).first().waitFor();
  if (await toggle.isVisible()) await toggle.click();
  const handle = page.getByRole('button', { name: 'Open the Rule Helper', exact: true });
  if (await handle.isVisible()) await handle.click();
}
