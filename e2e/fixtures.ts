import { test as base, expect, type Page, type Request, type Route } from '@playwright/test';

/**
 * Shared setup for every spec: the page runs against deterministic stubs for
 * the API, and nothing it requests leaves the machine. The API is GraphQL at
 * /api/graphql (api/graphql.ts), so its stubs answer by operation name
 * (stubOperation), and sign-in is Better Auth at /api/auth/* (api/_auth.ts),
 * whose stubs answer by path (stubAuth): by default signed out. An operation
 * or sign-in route nothing stubs fails the test, as does any other /api
 * call. Specs import `test` and `expect` from here, not from
 * '@playwright/test'.
 */

/** The anonymous voter id the page finds in localStorage, so vote bodies are exact. */
export const ANON_ID = 'e2e-anon-00000001';

import { recordCoverage } from './coverage/record.ts';
import { GAMES_WITH_CARDS } from './cards';
import { SUGGESTION } from './games';

export { SUGGESTION };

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

/** The GraphQL operation a request carries, a POST's body or a GET's query string (the games query), or null for anything else. */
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

/**
 * Answers one GraphQL operation, by name, with `stub` (given its variables);
 * every other request passes on to the routes registered before it. A spec's
 * stubs go in after the fixture's, so Playwright tries them first.
 */
export async function stubOperation(
  page: Page,
  name: string,
  stub: (variables: Record<string, unknown>) => unknown,
): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) => {
      const op = operationOf(route.request());
      return op?.operationName === name ? answer(route, stub(op.variables)) : route.fallback();
    },
  );
}

/**
 * Holds the games query's answer until the returned function is called, as
 * a first visit's slow network does; then the fixtures' stub answers it.
 */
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

/**
 * Answers one of Better Auth's routes (`path` under /api/auth, e.g.
 * '/get-session') with `stub`'s JSON, or a whole Reply; every other request
 * passes on, as stubOperation's do. A stub that returns a Reply of status
 * 403 with a `code` is how Better Auth refuses.
 */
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

  // Playwright tries routes newest first, so this catch-all goes in first and
  // every stub below takes precedence over it. Anything off this origin (a
  // missed stub, the dictionary when a spec doesn't stub it) is aborted
  // rather than reaching the network.
  await page.route(
    (url) => url.origin !== origin,
    (route) => route.abort('blockedbyclient'),
  );

  // An /api call none of the stubs below handles: answer it, but record it so
  // the test fails instead of silently passing on a 404.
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
  // The owner's edit sheet asks whether a game with no write-up has a
  // draft waiting (#391): none, unless a spec says otherwise.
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
 * WebKit's console lines for a load that failed (an aborted stub, a file
 * offline), which Playwright's WebKit reports as page errors, split at the
 * URL's colon ("Fetch API cannot load http" + "//…"): not uncaught errors,
 * which Chromium never reported them as. An uncaught error or rejection
 * still counts ("Unhandled Promise Rejection: …").
 */
const WEBKIT_LOAD_FAILURE = /^(Fetch API cannot load http|Cannot load http|FetchEvent\.respondWith received an error)/;

/**
 * Safari's scrollbars, on an iPhone and on a Mac's trackpad, lie over the
 * page and take no room from it; Linux's WebKit draws classic ones that take
 * 6px of every scrolling box, so a page there is narrower, and a bar fixed
 * to the bottom higher, than Safari shows it. This hides them, as Safari's
 * are while still, before the page's own styles load.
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

export const test = base.extend<{ api: ApiStubs; _coverage: void }>({
  // The coverage check's record of each shot (e2e/coverage/record.ts).
  _coverage: [
    async ({ page }, use, info) => {
      const start = Date.now();
      await use();
      await recordCoverage(page, info, start);
    },
    { auto: true },
  ],
  api: [
    async ({ page, baseURL }, use) => {
      const unexpected: string[] = [];
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => {
        if (!WEBKIT_LOAD_FAILURE.test(err.name)) pageErrors.push(err.message);
      });
      await page.addInitScript((id) => {
        window.localStorage.setItem('wishlist:anonId', id);
      }, ANON_ID);
      await page.addInitScript(OVERLAY_SCROLLBARS);
      await stubBackend(page, baseURL!, unexpected);

      await use({ unexpected });

      expect(unexpected, 'every /api call and operation is stubbed').toEqual([]);
      expect(pageErrors, 'no uncaught errors in the page').toEqual([]);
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

/**
 * Opens the Rule Helper card if it is closed, then its Setup tab: the way to a game's setup card (#624).
 * `tap` is for the phone project, where a click would not be a touch.
 */
export async function openSetup(page: Page, tap = false): Promise<void> {
  const press = (button: ReturnType<Page['getByRole']>) => (tap ? button.tap() : button.click());
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const tab = page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Setup', exact: true });
  // The toggle says Rule Helper while the card is closed; a card that asks for a count opens by itself.
  await toggle.or(tab).waitFor();
  if (await toggle.isVisible()) await press(toggle);
  await press(tab);
}

/** Opens the Rule Helper card if it is closed, then its Game end tab, where the Scoring Rules of a game with no pad are (#624). */
export async function openGameEnd(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const tab = page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Game end', exact: true });
  await toggle.or(tab).waitFor();
  if (await toggle.isVisible()) await toggle.click();
  await tab.click();
}

/** Opens the Rule Helper card if it is closed (a card that asks for a count opens by itself). */
export async function openRuleHelper(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const group = page.getByRole('group', { name: 'Rule Helper' });
  await toggle.or(group).waitFor();
  if (await toggle.isVisible()) await toggle.click();
}
