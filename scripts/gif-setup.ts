// What every PR GIF of this app needs around its scenario (the `gif.setup`
// setting in .github/ci.json; jbhirsh/ci's gif/cli.ts calls it): the page
// looks as it does on the site. The games are always the fixture's (test-fixtures/game-room.fixture.json,
// as the API answers it, wishlist included), so main's recording and the PR's show the same games whatever
// the live site has deployed. The wishlist's votes are the live site's (LIVE, read with GETs only), the
// BoardGameGeek art is loaded, and nothing is sent to it: any other API call is stubbed (not signed in; a
// POST is refused unless the scenario's setup routes it). --fixtures stubs the votes too (all 0), for a
// recording that can't change with the live data; the same stub stands in when the live site doesn't answer.
import type { Page, Request, Route } from '@playwright/test';
import seed from '../test-fixtures/game-room.fixture.json' with { type: 'json' };
import { GAMES_ANSWER } from '../e2e/games.ts';
import { rulebookFile } from '../e2e/fixtures/files.ts';
import { SCORE_PAD_CARDS } from '../test-fixtures/scorePadCards.ts';
import { SETUP_CARDS } from '../test-fixtures/setupCards.ts';
import type { Setup } from './gif-types.ts';

/** The live site, whose wishlist and votes the recordings show (smoke.yml's TARGET_URL). */
export const LIVE = 'https://board-games-silk.vercel.app';

/** The read a recording takes from the live site: the wishlist's vote counts. The games query is always the fixture's, so before and after show the same games. */
export const LIVE_READS = new Set(['WishlistVotes']);

/** The games query's stub answer: the seed's collection and wishlist, with the e2e stubs' made-up difficulty and honours. */
/** How the API names a wishlist game's source. */
const SOURCES = { curated: 'CURATED', friend: 'FRIEND', owner: 'OWNER' } as const;

/** Each game's rulebooks as the e2e stubs answer them: their address, size and hash. */
const RULEBOOKS = new Map(GAMES_ANSWER.games.collection.map((g) => [g.id, g.rulebooks]));

/** The Card Deck's games' own keywords, as the site holds them (the fixture's have none of their own). */
const CARD_KEYWORDS: Record<string, string[]> = {
  euchre: ['card-game', 'team', 'classic'],
  spades: ['card-game', 'team', 'strategy'],
  hearts: ['card-game', 'strategy', 'classic'],
  'crazy-eights': ['card-game', 'family', 'quick-play'],
  rummy: ['card-game', 'family', 'classic'],
  president: ['card-game', 'party'],
  spoons: ['card-game', 'party', 'active'],
  'egyptian-ratscrew': ['card-game', 'active', 'quick-play'],
  speed: ['card-game', 'active', 'quick-play'],
  golf: ['card-game', 'family'],
  'go-fish': ['card-game', 'family', 'classic'],
  klondike: ['card-game', 'classic'],
};

/** A colour from a game's id, as `#rrggbb`: hue by the id, lightness and saturation given. */
function tone(id: string, saturation: number, lightness: number): string {
  let hue = 0;
  for (const char of id) hue = (hue * 31 + char.charCodeAt(0)) % 360;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** A game's box art in the stub's answer: a stand-in picture (served by `stubApi`) and the colour at its edge. */
const standIn = (id: string) => ({ url: `/art/${id}.svg`, hash: id, edge: tone(id, 0.45, 0.28) });

/** The stand-in picture: a square in the game's colour, a lighter disc on it. */
const standInPicture = (id: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${tone(id, 0.45, 0.28)}"/><circle cx="100" cy="100" r="62" fill="${tone(id, 0.5, 0.5)}"/></svg>`;

const STUB_GAMES = {
  data: {
    games: {
      wishlist: seed.wishlist.map((w) => ({
        expands: null,
        year: null,
        suggestedBy: null,
        ...w,
        source: SOURCES[w.source as keyof typeof SOURCES],
        note: '',
        art: standIn(w.id),
      })),
      // Each game's difficulty and honours, the stubs' made-up ones (e2e/games.ts), so a card and a pop-up show them.
      bgg: GAMES_ANSWER.games.bgg,
      // A rulebook is at its address in the store: without it a game has no play page, nor a Play link to it.
      collection: seed.collection.map((g) => ({
        ...g,
        art: standIn(g.id),
        subgames: g.subgames.map((sub) => ({ ...sub, keywords: CARD_KEYWORDS[sub.slug] ?? [] })),
        rulebooks: RULEBOOKS.get(g.id)!,
      })),
      // The setup cards and the score cards of the pads once in code, as the live site's database holds them.
      cards: [...SETUP_CARDS, ...SCORE_PAD_CARDS],
    },
  },
};

function json(body: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(body) };
}

/** The GraphQL operation a request to /api/graphql names, POSTed or (the games query) sent by GET, and its variables. */
export function operation(request: Pick<Request, 'method' | 'postDataJSON' | 'url'>): {
  name: string;
  variables: Record<string, unknown>;
} | null {
  if (request.method() === 'GET') {
    const params = new URL(request.url()).searchParams;
    const name = params.get('operationName');
    const variables: unknown = JSON.parse(params.get('variables') ?? '{}');
    if (!name) return null;
    return { name, variables: typeof variables === 'object' && variables !== null ? { ...variables } : {} };
  }
  const body: unknown = request.method() === 'POST' ? request.postDataJSON() : null;
  if (typeof body !== 'object' || body === null || !('operationName' in body)) return null;
  const { operationName, variables }: { operationName?: unknown; variables?: unknown } = body;
  if (typeof operationName !== 'string') return null;
  return {
    name: operationName,
    variables: typeof variables === 'object' && variables !== null ? { ...variables } : {},
  };
}

type Routes = Pick<Page, 'route'>;

/** A scenario whose page is the games query's one answer `data`: any other call goes on to the shared stubs. */
export async function answerGames(page: Routes, data: unknown): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      operation(route.request())?.name === 'Games'
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) })
        : route.fallback(),
  );
}
type Handler = (route: Route) => Promise<void> | void;

/**
 * The app's API (GraphQL at /api/graphql, answered by operation name).
 * Playwright tries the newest route first, so these go in before the
 * scenario's setup, whose own routes then win.
 *   - Off this origin, only pictures load (the BoardGameGeek art), unless
 *     `fixtures`; anything else is aborted. They're fetched from Node rather
 *     than by the browser: BoardGameGeek's image server answers headless
 *     Chromium with a 400 (headless WebKit, which the GIFs are recorded in,
 *     is unchecked), where it serves Node the same request, and a blank box
 *     isn't what the page shows.
 *   - The wishlist and its vote counts are read from the live site, unless
 *     `fixtures` (or the live site can't be reached, which it warns of):
 *     then nothing is on the wishlist and every count is 0.
 *   - Not signed in. Any other operation (a vote, a suggestion) is refused.
 */
export async function stubApi(page: Routes, origin: string, fixtures: boolean, live = LIVE): Promise<void> {
  const api = (url: URL) => url.origin === origin && url.pathname === '/api/graphql';
  const route = (match: (url: URL) => boolean, handler: Handler) => page.route(match, handler);
  await route(
    (url) => url.origin !== origin,
    async (r) => {
      if (fixtures || r.request().resourceType() !== 'image') return r.abort('blockedbyclient');
      try {
        return await r.fulfill({ response: await r.fetch() });
      } catch {
        return r.abort('failed');
      }
    },
  );
  await route(
    (url) => url.origin === origin && url.pathname.startsWith('/api/'),
    (r) => r.fulfill({ status: 501 }),
  );
  await route(
    (url) => url.origin === origin && url.pathname.startsWith('/art/'),
    (r) =>
      r.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: standInPicture(new URL(r.request().url()).pathname.slice('/art/'.length).replace(/\.svg$/, '')),
      }),
  );
  // A rulebook is the e2e stand-in PDF (a few pages of made-up rules), so its page chips and the rules page have pages to draw.
  await route(
    (url) => url.origin === origin && /^\/rules\/[\w.-]+\.pdf$/.test(url.pathname),
    async (r) => {
      const { bytes, type } = await rulebookFile(
        /^\/rules\/([\w.-]+)\.pdf$/.exec(new URL(r.request().url()).pathname)![1]!,
      );
      await r.fulfill({ status: 200, contentType: type, body: Buffer.from(bytes) });
    },
  );
  await route(
    (url) => url.origin === origin && url.pathname.startsWith('/_vercel/'),
    (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }),
  );
  await route(api, (r) => {
    const op = operation(r.request());
    if (op?.name === 'Session') return r.fulfill(json({ data: { session: { admin: false } } }));
    if (op?.name === 'Games') return r.fulfill(json(STUB_GAMES));
    if (op?.name === 'WishlistVotes') {
      const ids = Array.isArray(op.variables.ids) ? op.variables.ids : [];
      return r.fulfill(
        json({ data: { wishlistVotes: { counts: ids.map((id: unknown) => ({ id, count: 0 })), myVotes: [] } } }),
      );
    }
    return r.fallback();
  });
  if (fixtures) return;
  let warned = false;
  await route(api, async (r) => {
    const op = operation(r.request());
    if (!op || !LIVE_READS.has(op.name)) return r.fallback();
    try {
      const response = await r.fetch({ url: `${live}/api/graphql${new URL(r.request().url()).search}` });
      if (response.ok()) return await r.fulfill({ response });
    } catch {
      // Out of reach: the stub's empty answer.
    }
    // Said once, so a recording that isn't of the live data is never taken for it.
    if (!warned) console.warn(`pr-gif: ${live} didn't answer ${op.name}, so this recording shows no votes`);
    warned = true;
    return r.fallback();
  });
}

export default {
  options: { fixtures: { type: 'boolean' } },
  async beforeSetup(page, { origin, options }) {
    await stubApi(page, origin, options.fixtures === true);
  },
} satisfies Setup;
