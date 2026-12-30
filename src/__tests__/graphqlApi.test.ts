// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createApi } from '../../api/_resolvers/index';
import { limits } from '../../api/_resolvers/limits';
import { buildContext, limit, requireAdmin, requireJson } from '../../api/_resolvers/context';
import { ApiError, guarded } from '../../api/_resolvers/errors';
import type { LookupResult, PollSearchResult } from '../../api/_lib/bgg';
import { eq } from 'drizzle-orm';
import { games, suggestions } from '../../api/_db/schema';
import { OWNER_COOKIE, refusing, testApi, type TestApi } from './helpers/api';
import { curated, pendingRow, seed } from './helpers/rows';

// What the API does around the resolvers: CSRF, the owner's session, the
// schema's enums, errors and time limits. Each operation's own rules are in
// votesApi, authApi, suggestionsApi and chatApi.

const OWNER = { cookie: OWNER_COOKIE };
const REMOVE = 'mutation { removeGame(id: "seti") }';

const apis: TestApi[] = [];
/** A test API whose database is closed after the test. */
const api$ = (...args: Parameters<typeof testApi>) => {
  const api = testApi(...args);
  apis.push(api);
  return api;
};
afterEach(async () => {
  await Promise.all(apis.splice(0).map((a) => a.close()));
});

/** The games and suggestions rows as they stand. */
const tables = async (api: TestApi) => ({
  games: await (await api.db()).select().from(games),
  suggestions: await (await api.db()).select().from(suggestions),
});

const WINGSPAN: LookupResult = {
  outcome: 'found',
  details: {
    bggId: 266192,
    name: 'Wingspan',
    year: 2019,
    min: 1,
    max: 5,
    mins: 70,
    desc: 'Birds.',
    kw: ['strategy'],
    categories: [],
    mechanics: [],
    section: 'strategy',
  },
};

describe('CSRF', () => {
  it.each([
    'application/x-www-form-urlencoded',
    'multipart/form-data; boundary=x',
    'text/plain',
    'text/plain; x=application/json',
  ])('refuses a %s POST before reading it', async (contentType) => {
    const api = api$();
    await seed(await api.db(), { gameRows: [curated()] });
    const res = await api.fetch('/api/graphql', {
      method: 'POST',
      headers: { 'content-type': contentType, cookie: OWNER.cookie },
      body: `query=${encodeURIComponent(REMOVE)}`,
    });
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ errors: [{ message: 'Requests must be sent as JSON' }] });
    expect(api.deps.ownerSession).not.toHaveBeenCalled();
    expect((await tables(api)).games[0].status).toBe('wanted');
  });

  it('never serves a mutation over GET', async () => {
    const api = api$();
    await seed(await api.db(), { gameRows: [curated()] });
    const res = await api.fetch(`/api/graphql?query=${encodeURIComponent(REMOVE)}`, {
      headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER.cookie },
    });
    expect(res.status).toBe(405);
    expect((await tables(api)).games[0].status).toBe('wanted');
  });

  it("answers a GET query only with Yoga's CSRF header", async () => {
    const api = testApi();
    const url = `/api/graphql?query=${encodeURIComponent('{ session { admin } }')}`;
    expect((await api.fetch(url)).status).toBe(403);
    const res = await api.fetch(url, { headers: { 'x-graphql-yoga-csrf': '1' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { session: { admin: false } } });
  });

  it('answers no CORS preflight, so no other site can send JSON with credentials', async () => {
    const res = await testApi().fetch('/api/graphql', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('serves no GraphiQL page', async () => {
    const res = await testApi().fetch('/api/graphql', { headers: { accept: 'text/html' } });
    expect(res.headers.get('content-type') ?? '').not.toContain('text/html');
  });

  it('looks a game up for the owner only as JSON, never over GET', async () => {
    const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup: vi.fn(() => Promise.resolve(WINGSPAN)) } }));
    const res = await api.fetch(
      `/api/graphql?query=${encodeURIComponent('{ previewGame(game: "Wingspan") { outcome } }')}`,
      {
        headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER.cookie },
      },
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ errors: [{ message: 'owner actions must be sent as JSON' }] });
    expect(api.deps.suggestions.lookup).not.toHaveBeenCalled();
  });

  it("lists a game's covers for the owner only as JSON, never over GET", async () => {
    const covers = vi.fn(() => Promise.resolve({ outcome: 'none' as const }));
    const api = api$((d) => ({ suggestions: { ...d.suggestions, covers } }));
    const res = await api.fetch(
      `/api/graphql?query=${encodeURIComponent('{ boxArtCovers(bggId: 92415) { outcome } }')}`,
      { headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER.cookie } },
    );
    expect(res.status).toBe(403);
    expect(covers).not.toHaveBeenCalled();
    const ok = await api.run('{ boxArtCovers(bggId: 92415) { outcome covers { imageId } } }', {}, OWNER);
    expect(ok.data).toEqual({ boxArtCovers: { outcome: 'none', covers: [] } });
    expect(covers).toHaveBeenCalledWith(92415, expect.any(AbortSignal));
  });
});

describe('limits on a request', () => {
  it('refuses 50 aliases before reading anything, and takes 15', async () => {
    const db = vi.fn(() => {
      return Promise.reject(new Error('read'));
    });
    const api = api$((d) => ({ db, suggestions: { ...d.suggestions, db } }));
    const many = (n: number, field: string) =>
      `{ ${Array.from({ length: n }, (_, i) => `a${i}: ${field}`).join(' ')} }`;
    const refused = await api.run(many(50, 'games { bgg { bggId } }'));
    // A validation error: GraphQL-over-HTTP answers it 200 to a plain JSON client.
    expect(refused.data).toBeNull();
    expect(refused.errors[0].message).toBe('A request may use at most 15 aliases');
    const sessions = await api.run(many(50, 'session { admin }'), {}, OWNER);
    expect(sessions.errors[0].message).toBe('A request may use at most 15 aliases');
    expect(db).not.toHaveBeenCalled();
    expect(api.deps.ownerSession).not.toHaveBeenCalled();
    expect((await api$().run(many(15, 'games { bgg { bggId } }'))).errors).toEqual([]);
  });

  it('refuses a document nested too deep, or too long', async () => {
    const api = testApi();
    const deep = await api.run(
      '{ __type(name: "Query") { fields { type { ofType { ofType { ofType { ofType { name } } } } } } } }',
    );
    expect(deep.errors[0].message).toBe('A request may nest at most 6 levels');
    const long = await api.run(`{ session { ${'admin '.repeat(1000)} } }`);
    expect(long.errors[0].message).toMatch(/more than 1000 tokens/);
    expect((await api.run('{ __type(name: "Query") { fields { type { name } } } }')).errors).toEqual([]);
  });

  it('counts depth through fragments, takes 6 levels and refuses 7, and answers with a BAD_REQUEST at the operation', async () => {
    const api = testApi();
    const six = '{ __type(name: "Query") { fields { type { ofType { ofType { name } } } } } }';
    const seven = '{ __type(name: "Query") { fields { type { ofType { ofType { ofType { name } } } } } } }';
    expect((await api.run(six)).errors).toEqual([]);
    const tooDeep = await api.run(seven);
    expect(tooDeep.errors).toEqual([
      expect.objectContaining({
        message: 'A request may nest at most 6 levels',
        extensions: expect.objectContaining({ code: 'BAD_REQUEST' }) as unknown,
        locations: [{ line: 1, column: 1 }],
      }),
    ]);
    const spread = (levels: string) =>
      `{ __type(name: "Query") { ...F } } fragment F on __Type { fields { type { ${levels} } } }`;
    const viaFragment = (inner: string) => api.run(spread(inner));
    expect((await viaFragment('ofType { name }')).errors).toEqual([]);
    expect((await viaFragment('ofType { ofType { name } }')).errors).toEqual([]);
    expect((await viaFragment('ofType { ofType { ofType { name } } }')).errors.map((e) => e.message)).toEqual([
      'A request may nest at most 6 levels',
    ]);
    const inline = (inner: string) =>
      api.run(`{ __type(name: "Query") { ... on __Type { fields { type { ${inner} } } } } }`);
    expect((await inline('ofType { ofType { name } }')).errors).toEqual([]);
    expect((await inline('ofType { ofType { ofType { name } } }')).errors.map((e) => e.message)).toEqual([
      'A request may nest at most 6 levels',
    ]);
    const deepSibling = await api.run(
      '{ __typename __type(name: "Query") { name fields { type { ofType { ofType { ofType { name } } } } } } }',
    );
    expect(deepSibling.errors[0].message).toBe('A request may nest at most 6 levels');
  });

  it('follows a fragment that spreads itself or one that is not there without failing in its own way', async () => {
    const api = testApi();
    const cycle = await api.run(
      '{ __type(name: "Query") { ...A } } fragment A on __Type { name ...B } fragment B on __Type { ...A }',
    );
    expect(cycle.errors.map((e) => e.message)).toEqual(['Cannot spread fragment "A" within itself via "B".']);
    const missing = await api.run('{ __type(name: "Query") { ...Nope } }');
    expect(missing.errors.map((e) => e.message)).toEqual(['Unknown fragment "Nope".']);
  });

  it('adds its rules by request: aliases and depth always, introspection off in production, queries only for a GET', () => {
    const rules = (production: boolean, request?: { method: string }) => {
      const added: { name: string }[] = [];
      limits({ production }).onValidate?.({
        addValidationRule: (rule: { name: string }) => void added.push(rule),
        context: { request },
      } as never);
      return added.map((r) => r.name);
    };
    expect(rules(false)).toEqual(['maxAliases', 'maxDepth']);
    expect(rules(false, { method: 'POST' })).toEqual(['maxAliases', 'maxDepth']);
    expect(rules(false, { method: 'GET' })).toEqual(['maxAliases', 'maxDepth', 'queriesOnly']);
    expect(rules(true, { method: 'GET' })).toEqual([
      'maxAliases',
      'maxDepth',
      'NoSchemaIntrospectionCustomRule',
      'queriesOnly',
    ]);
  });

  it('runs no subscription over GET, so a link can never ask the model', async () => {
    const stream = vi.fn(() => Promise.resolve((async function* () {})()));
    const api = testApi((d) => ({ chat: { ...d.chat, streamRulesAnswer: stream } }));
    const query = encodeURIComponent('subscription { askRules(slug: "catan", message: "hi") }');
    const res = await api.fetch(`/api/graphql?query=${query}`, {
      headers: { 'x-graphql-yoga-csrf': '1', accept: 'text/event-stream' },
    });
    expect(await res.text()).toContain('Can only perform a subscription operation from a POST request.');
    expect(stream).not.toHaveBeenCalled();
  });

  it('can turn introspection off, as production does', async () => {
    const yoga = createApi(() => testApi().deps, { production: true });
    const res = await yoga.fetch('https://games.example/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ __schema { types { name } } }' }),
    });
    expect(await res.text()).toMatch(/GraphQL introspection has been disabled/);
  });
});

describe('the response around every answer', () => {
  const SESSION = JSON.stringify({ query: '{ session { admin } }' });
  const post = { method: 'POST', headers: { 'content-type': 'application/json' }, body: SESSION };

  it('marks only a query over GET as never to be cached, not a POST', async () => {
    const api = api$();
    const res = await api.fetch('/api/graphql', post);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBeNull();
  });

  it('serves no landing page to a browser opening the endpoint', async () => {
    const res = await api$().fetch('/api/graphql', { headers: { accept: 'text/html' } });
    expect(res.headers.get('content-type') ?? '').not.toContain('text/html');
    expect(await res.text()).not.toMatch(/<html|GraphiQL|Yoga/i);
  });

  it('answers a request whose Node request has no socket', async () => {
    const api = api$();
    const yoga = createApi(() => api.deps);
    const res = await yoga.fetch('https://games.example/api/graphql', post, { req: { headers: {} } });
    expect(await res.json()).toEqual({ data: { session: { admin: false } } });
  });
});

describe('the games query', () => {
  // An imported collection game's image: the site's own file, not one a wishlist row may hold.
  const SHELF = curated({
    status: 'owned',
    short: 'Find aliens.',
    collectionGroup: 'strat',
    image: '/images/seti.webp',
  });
  const SHELF_QUERY = 'query Games { games { collection { id image } } }';

  it('still lists the shelf after a match with no picture, keeping the old image', async () => {
    const api = api$((d) => ({
      suggestions: {
        ...d.suggestions,
        lookupById: () =>
          Promise.resolve({
            outcome: 'found' as const,
            details: {
              bggId: 453740,
              name: 'SETI',
              min: 1,
              max: 4,
              mins: 160,
              desc: '',
              kw: [],
              categories: [],
              mechanics: [],
              section: 'strategy' as const,
            },
          }),
      },
    }));
    await seed(await api.db(), { gameRows: [SHELF] });
    const edit = await api.run('mutation { editGame(id: "seti", details: { bgg: "453740" }) { id } }', {}, OWNER);
    expect(edit.errors).toEqual([]);
    const { data, errors } = await api.run(SHELF_QUERY);
    expect(errors).toEqual([]);
    expect(data).toEqual({ games: { collection: [{ id: 'seti', image: '/images/seti.webp' }] } });
  });

  it('still lists the shelf when a row has no image', async () => {
    const api = api$();
    await seed(await api.db(), { gameRows: [{ ...SHELF, image: null }] });
    const { data, errors } = await api.run(SHELF_QUERY);
    expect(errors).toEqual([]);
    expect(data).toEqual({ games: { collection: [{ id: 'seti', image: '' }] } });
  });

  it('answers anyone over GET with the CSRF header, the same whether or not the owner is signed in', async () => {
    const api = api$();
    await seed(await api.db(), { gameRows: [curated(), curated({ id: 'gone', name: 'Gone', status: 'removed' })] });
    const url = `/api/graphql?query=${encodeURIComponent('query Games { games { wishlist { id source } } }')}`;
    const asked: Array<Record<string, string>> = [{}, { cookie: OWNER.cookie }];
    const answers = await Promise.all(
      asked.map(async (headers: Record<string, string>) => {
        const res = await api.fetch(url, { headers: { 'x-graphql-yoga-csrf': '1', ...headers } });
        return res.json() as Promise<unknown>;
      }),
    );
    expect(answers[0]).toEqual({ data: { games: { wishlist: [{ id: 'seti', source: 'CURATED' }] } } });
    expect(answers[1]).toEqual(answers[0]);
    expect(api.deps.ownerSession).not.toHaveBeenCalled();
    // Kept by the service worker alone, never a CDN or the browser's cache.
    const res = await api.fetch(url, { headers: { 'x-graphql-yoga-csrf': '1' } });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it("still answers an older client's asin, as null, though its column is gone", async () => {
    const api = api$();
    await seed(await api.db(), { gameRows: [curated()] });
    const { data, errors } = await api.run('query Games { games { wishlist { id asin } } }');
    expect(errors).toEqual([]);
    expect(data).toEqual({ games: { wishlist: [{ id: 'seti', asin: null }] } });
  });
});

describe("the owner's operations", () => {
  const OWNER_ONLY: Array<[string, string]> = [
    ['pendingSuggestions', '{ pendingSuggestions { id } }'],
    ['previewGame', '{ previewGame(game: "Wingspan") { outcome } }'],
    ['previewBggId', '{ previewBggId(id: "266192") { outcome } }'],
    ['boxArtCovers', '{ boxArtCovers(bggId: 92415) { outcome } }'],
    ['emailedSuggestion', '{ emailedSuggestion(id: "sug-aaaaaa") { suggestion { game } } }'],
    ['addGame', 'mutation { addGame(game: "Cascadia", name: "Jess") { item { id } } }'],
    ['editGame', 'mutation { editGame(id: "seti", game: "Azul") { id } }'],
    ['removeGame', 'mutation { removeGame(id: "seti") }'],
    ['decideSuggestion', 'mutation { decideSuggestion(id: "sug-aaaaaa", decision: DENY) { item { id } } }'],
  ];

  it.each(OWNER_ONLY)('refuses %s without a live session, changing nothing', async (_name, query) => {
    const api = api$();
    await seed(await api.db(), { gameRows: [curated()], suggestionRows: [pendingRow()] });
    const before = await tables(api);
    for (const init of [{}, { cookie: 'better-auth.session_token=someone-else' }]) {
      const res = await api.run(query, {}, init);
      expect(res.status).toBe(403);
      expect(res.errors[0]).toMatchObject({ message: 'owner sign-in required', extensions: { code: 'FORBIDDEN' } });
    }
    expect(await tables(api)).toEqual(before);
  });

  it('refuses a token argument, which the emailed links no longer carry', async () => {
    const api = api$();
    const res = await api.run(
      'mutation { decideSuggestion(id: "sug-aaaaaa", token: "x", decision: APPROVE) { lookup } }',
      {},
      OWNER,
    );
    expect(res.errors[0].message).toMatch(/Unknown argument "token"/);
  });

  it('asks the owner check once a request, and sends the cookie it renewed with the answer', async () => {
    const RENEWED =
      '__Secure-better-auth.session_token=renewed; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax';
    const ownerSession = vi.fn(() => Promise.resolve({ owner: true, setCookies: [RENEWED] }));
    const api = api$(() => ({ ownerSession }));
    const res = await api.run('{ a: session { admin } b: session { admin } pendingSuggestions { id } }', {}, OWNER);
    expect(res.data).toEqual({ a: { admin: true }, b: { admin: true }, pendingSuggestions: [] });
    expect(ownerSession).toHaveBeenCalledTimes(1);
    expect(ownerSession).toHaveBeenCalledWith(expect.objectContaining({ cookie: OWNER_COOKIE }));
    expect(res.headers.getSetCookie()).toEqual([RENEWED]);

    // A request that never asks sends no cookie.
    const votes = await api.run('{ wishlistVotes(ids: ["azul"]) { myVotes } }', {}, OWNER);
    expect(votes.headers.getSetCookie()).toEqual([]);
    expect(ownerSession).toHaveBeenCalledTimes(1);
  });

  it('works the queue with a session: lists, previews, approves, edits and removes', async () => {
    const lookup = vi.fn(() => Promise.resolve(WINGSPAN));
    const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup } }));
    await seed(await api.db(), { suggestionRows: [pendingRow()] });
    const queue = await api.run('{ pendingSuggestions { id game status } }', {}, OWNER);
    expect(queue.data).toEqual({ pendingSuggestions: [{ id: 'sug-aaaaaa', game: 'Wingspan', status: 'PENDING' }] });
    const preview = await api.run('{ previewGame(game: "Wingspan") { outcome details { name section } } }', {}, OWNER);
    expect(preview.data).toEqual({
      previewGame: { outcome: 'FOUND', details: { name: 'Wingspan', section: 'strategy' } },
    });
    const byId = await api.run(
      '{ previewBggId(id: "https://boardgamegeek.com/boardgame/266192/wingspan") { outcome } }',
      {},
      OWNER,
    );
    expect(byId.data).toEqual({ previewBggId: { outcome: 'UNAVAILABLE' } });
    const approved = await api.run(
      'mutation { decideSuggestion(id: "sug-aaaaaa", decision: APPROVE) { item { status } lookup } }',
      {},
      OWNER,
    );
    expect(approved.data).toEqual({ decideSuggestion: { item: { status: 'APPROVED' }, lookup: 'FOUND' } });
    const edited = await api.run(
      'mutation { editGame(id: "wingspan", game: "Wingspan (2nd)", details: { min: 2 }) { id name } }',
      {},
      OWNER,
    );
    expect(edited.data).toEqual({ editGame: { id: 'wingspan', name: 'Wingspan (2nd)' } });
    expect((await api.run('mutation { removeGame(id: "wingspan") }', {}, OWNER)).data).toEqual({ removeGame: true });
    const after = await tables(api);
    expect(after.games).toEqual([]);
    expect(after.suggestions[0]).toMatchObject({ status: 'removed', gameId: null });
  });

  it('adds a game, telling apart details left out (look it up) and null (none)', async () => {
    const lookup = vi.fn(() => Promise.resolve(WINGSPAN));
    const ids = ['sug-111111', 'sug-222222'];
    const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup, randomId: () => ids.shift()! } }));
    await api.run('mutation { addGame(game: "Wingspan", name: "Jess") { lookup } }', {}, OWNER);
    await api.run('mutation { addGame(game: "Azul", name: "Jess", details: null) { lookup } }', {}, OWNER);
    expect(lookup).toHaveBeenCalledTimes(1);
    const { games: rows } = await tables(api);
    expect(rows.map((g) => [g.name, g.bggId, g.section])).toEqual([
      ['Wingspan', 266192, 'strategy'],
      ['Azul', null, null],
    ]);
  });
});

describe("the owner's previews, as the schema reads them", () => {
  const withHonours: LookupResult = {
    outcome: 'found',
    details: {
      ...(WINGSPAN.outcome === 'found' ? WINGSPAN.details : ({} as never)),
      honours: [{ name: 'Spiel des Jahres', year: 2019, result: 'Winner' }],
    },
  };
  const wingspan = WINGSPAN.outcome === 'found' ? WINGSPAN.details : (undefined as never);
  const PREVIEW =
    '{ previewGame(game: "Wingspan") { outcome details { honours { name year result } } matches { name honours { name } } } }';

  it('lists the honours of a found game, or none when the lookup had none', async () => {
    for (const [lookup, honours] of [
      [withHonours, [{ name: 'Spiel des Jahres', year: 2019, result: 'Winner' }]],
      [WINGSPAN, []],
    ] as const) {
      const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup: vi.fn(() => Promise.resolve(lookup)) } }));
      expect((await api.run(PREVIEW, {}, OWNER)).data).toEqual({
        previewGame: { outcome: 'FOUND', details: { honours }, matches: null },
      });
    }
  });

  it('lists every game of an ambiguous name, each with its honours, and no details', async () => {
    const lookup = vi.fn((): Promise<LookupResult> =>
      Promise.resolve({
        outcome: 'ambiguous',
        matches: [
          { ...wingspan, name: 'Wingspan' },
          { ...wingspan, name: 'Wingspan Asia', honours: [{ name: 'Golden Geek', year: null, result: 'Nominee' }] },
        ],
      }),
    );
    const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup } }));
    expect((await api.run(PREVIEW, {}, OWNER)).data).toEqual({
      previewGame: {
        outcome: 'AMBIGUOUS',
        details: null,
        matches: [
          { name: 'Wingspan', honours: [] },
          { name: 'Wingspan Asia', honours: [{ name: 'Golden Geek' }] },
        ],
      },
    });
  });

  it('gives the emailed preview the same shape, honours and matches included', async () => {
    const EMAILED_FULL = `query ($id: String!) { emailedSuggestion(id: $id) { preview { outcome details { honours { name } } matches { name } } } }`;
    for (const [lookup, expected] of [
      [withHonours, { outcome: 'FOUND', details: { honours: [{ name: 'Spiel des Jahres' }] }, matches: null }],
      [
        { outcome: 'ambiguous', matches: [wingspan] } as LookupResult,
        { outcome: 'AMBIGUOUS', details: null, matches: [{ name: 'Wingspan' }] },
      ],
    ] as const) {
      const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup: vi.fn(() => Promise.resolve(lookup)) } }));
      await seed(await api.db(), { suggestionRows: [pendingRow()] });
      expect((await api.run(EMAILED_FULL, { id: 'sug-aaaaaa' }, OWNER)).data).toEqual({
        emailedSuggestion: { preview: expected },
      });
    }
  });

  it('reads the queue over GET, a read that needs the session and not JSON', async () => {
    const api = api$();
    await seed(await api.db(), { suggestionRows: [pendingRow()] });
    const url = `/api/graphql?query=${encodeURIComponent('{ pendingSuggestions { id } }')}`;
    const res = await api.fetch(url, { headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER.cookie } });
    expect(await res.json()).toEqual({ data: { pendingSuggestions: [{ id: 'sug-aaaaaa' }] } });
  });

  it('looks up the corrected name when the owner approves under another one', async () => {
    const lookup = vi.fn(() => Promise.resolve(WINGSPAN));
    const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup } }));
    await seed(await api.db(), { suggestionRows: [pendingRow()] });
    const res = await api.run(
      'mutation { decideSuggestion(id: "sug-aaaaaa", decision: APPROVE, game: "Wingspan Asia") { item { status } } }',
      {},
      OWNER,
    );
    expect(res.errors).toEqual([]);
    expect(lookup).toHaveBeenCalledWith('Wingspan Asia');
    expect((await tables(api)).games.map((g) => g.name)).toEqual(['Wingspan Asia']);
  });

  it('refuses a poll search sent over GET, as it does a poll read', async () => {
    const search = vi.fn((): Promise<PollSearchResult> => Promise.resolve({ outcome: 'no-match' }));
    const api = api$((d) => ({ polls: { ...d.polls, search } }));
    const query = encodeURIComponent('{ searchPollGames(query: "wingspan") { id } }');
    const res = await api.fetch(`/api/graphql?query=${query}`, { headers: { 'x-graphql-yoga-csrf': '1' } });
    expect(((await res.json()) as { errors: { message: string }[] }).errors[0].message).toBe(
      'this must be sent as JSON',
    );
    expect(search).not.toHaveBeenCalled();
  });
});

describe('the request context', () => {
  const contextFor = (
    over: Partial<Parameters<typeof buildContext>[1]> = {},
    ownerSession = vi.fn(() => Promise.resolve({ owner: true })),
  ) => {
    const setCookie = vi.fn();
    const defer = vi.fn();
    const ctx = buildContext({ ownerSession } as never, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      setCookie,
      defer,
      ...over,
    });
    return { ctx, setCookie, defer, ownerSession };
  };

  it("takes the caller's address from the socket when no header names it", () => {
    expect(contextFor({ remoteAddress: '203.0.113.9' }).ctx.ip).toBe('203.0.113.9');
    expect(contextFor({ headers: { 'x-real-ip': '198.51.100.2' }, remoteAddress: '203.0.113.9' }).ctx.ip).toBe(
      '198.51.100.2',
    );
    expect(contextFor().ctx.ip).toBe('unknown');
  });

  it('is JSON only for a POST that says so', () => {
    expect(contextFor().ctx.json).toBe(true);
    expect(contextFor({ method: 'GET' }).ctx.json).toBe(false);
    expect(contextFor({ method: 'POST', headers: { 'content-type': 'text/plain' } }).ctx.json).toBe(false);
    expect(contextFor({ method: 'POST', headers: {} }).ctx.json).toBe(false);
  });

  it('asks the owner check once, and sets no cookie when it renews none', async () => {
    const { ctx, setCookie, ownerSession } = contextFor();
    expect(await Promise.all([ctx.admin(), ctx.admin()])).toEqual([true, true]);
    expect(ownerSession).toHaveBeenCalledTimes(1);
    expect(setCookie).not.toHaveBeenCalled();
    const renewing = contextFor(
      {},
      vi.fn(() => Promise.resolve({ owner: false, setCookies: ['a=1', 'b=2'] } as never)),
    );
    expect(await renewing.ctx.admin()).toBe(false);
    expect(renewing.setCookie.mock.calls).toEqual([['a=1'], ['b=2']]);
  });

  it('lets the owner through to a mutation sent as JSON, and a read that is not, and refuses the rest in words', async () => {
    const json = contextFor().ctx;
    await expect(requireAdmin(json)).resolves.toBeUndefined();
    const plain = contextFor({ method: 'GET' });
    await expect(requireAdmin(plain.ctx, false)).resolves.toBeUndefined();
    await expect(requireAdmin(plain.ctx)).rejects.toThrow('owner actions must be sent as JSON');
    const stranger = contextFor(
      {},
      vi.fn(() => Promise.resolve({ owner: false })),
    );
    await expect(requireAdmin(stranger.ctx)).rejects.toThrow('owner sign-in required');
    expect(() => requireJson(plain.ctx)).toThrow('this must be sent as JSON');
    expect(() => requireJson(json)).not.toThrow();
  });

  it("counts a request under the caller's address, handing the limiter the request's way to defer work", async () => {
    const { ctx, defer } = contextFor({ remoteAddress: '203.0.113.9' });
    const limiter = { limit: vi.fn(() => Promise.resolve({ success: true })) };
    await limit(ctx, limiter, 'votes');
    expect(limiter.limit).toHaveBeenCalledWith('203.0.113.9', defer);
    await expect(limit(ctx, { limit: () => Promise.resolve({ success: false }) }, 'votes')).rejects.toThrow(
      'Too many requests. Please slow down.',
    );
    await expect(limit(ctx, null, 'votes')).resolves.toBeUndefined();
  });
});

describe('the emailed approve and deny links', () => {
  const EMAILED = `query EmailedSuggestion($id: String!, $game: String) {
    emailedSuggestion(id: $id) { suggestion { game status } preview(game: $game) { outcome } }
  }`;

  it('reads the suggestion and what BoardGameGeek has for the owner, over GET too, writing nothing', async () => {
    const lookup = vi.fn(() => Promise.resolve(WINGSPAN));
    const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup } }));
    await seed(await api.db(), { suggestionRows: [pendingRow()] });
    const res = await api.run(EMAILED, { id: 'sug-aaaaaa' }, OWNER);
    expect(res.data).toEqual({
      emailedSuggestion: { suggestion: { game: 'Wingspan', status: 'PENDING' }, preview: { outcome: 'FOUND' } },
    });
    const url = `/api/graphql?query=${encodeURIComponent(EMAILED)}&variables=${encodeURIComponent('{"id":"sug-aaaaaa"}')}`;
    const got = await api.fetch(url, { headers: { 'x-graphql-yoga-csrf': '1', cookie: OWNER.cookie } });
    expect(got.status).toBe(200);
    expect((await tables(api)).suggestions[0].status).toBe('pending');
  });

  it('looks nothing up for a decided suggestion', async () => {
    const lookup = vi.fn(() => Promise.resolve(WINGSPAN));
    const api = api$((d) => ({ suggestions: { ...d.suggestions, lookup } }));
    await seed(await api.db(), { suggestionRows: [pendingRow({ status: 'denied', decidedAt: 10 })] });
    const res = await api.run(EMAILED, { id: 'sug-aaaaaa' }, OWNER);
    expect(res.data).toEqual({
      emailedSuggestion: { suggestion: { game: 'Wingspan', status: 'DENIED' }, preview: null },
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(res.errors).toEqual([]);
  });

  it('refuses a mistyped link and a bad corrected name', async () => {
    const api = api$();
    await seed(await api.db(), { suggestionRows: [pendingRow()] });
    expect((await api.run(EMAILED, { id: 'nope' }, OWNER)).errors[0].extensions?.code).toBe('BAD_REQUEST');
    expect((await api.run(EMAILED, { id: 'sug-zzzzzz' }, OWNER)).errors[0].extensions?.code).toBe('NOT_FOUND');
    const bad = await api.run(EMAILED, { id: 'sug-aaaaaa', game: 'x' }, OWNER);
    expect(bad.errors[0].extensions?.code).toBe('BAD_NAME');
  });
});

describe('suggestGame', () => {
  it('is public, and limited per IP before anything is stored', async () => {
    const SUGGEST = 'mutation { suggestGame(game: "Cascadia", name: "Sam", note: "Calm") { id status source } }';
    const api = api$();
    expect((await api.run(SUGGEST)).data).toEqual({
      suggestGame: { id: 'sug-bbbbbb', status: 'PENDING', source: 'FRIEND' },
    });
    const limited = api$((d) => ({ limiters: { ...d.limiters, suggest: refusing() } }));
    expect((await limited.run(SUGGEST)).status).toBe(429);
    expect((await tables(limited)).suggestions).toEqual([]);
    expect(limited.sent).toHaveLength(0);
  });

  it('answers 500, reported under its label, when the email fails, and keeps it as unsent', async () => {
    const api = api$((d) => ({
      suggestions: {
        ...d.suggestions,
        mailer: {
          send: () => {
            return Promise.reject(new Error('resend down'));
          },
        },
      },
    }));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await api.run('mutation { suggestGame(game: "Cascadia", name: "Sam") { id } }');
    expect(res.status).toBe(500);
    expect(res.errors[0]).toMatchObject({ message: 'Server error', extensions: { code: 'INTERNAL_SERVER_ERROR' } });
    expect(errSpy).toHaveBeenCalledWith('suggestions api error:', expect.any(Error));
    errSpy.mockRestore();
    const [row] = await (await api.db()).select().from(suggestions).where(eq(suggestions.id, 'sug-bbbbbb'));
    expect(row.status).toBe('unsent');
  });
});

describe('the server', () => {
  it('answers 500 without the cause when its dependencies cannot be built', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const yoga = createApi(() => {
      throw new Error('no database configured: set TURSO_DATABASE_URL');
    });
    const res = await yoga.fetch('https://games.example/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ session { admin } }' }),
    });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('TURSO_DATABASE_URL');
    errSpy.mockRestore();
  });
});

describe('guarded', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes an answer and an ApiError through', async () => {
    expect(await guarded('x', 1000, () => Promise.resolve(42))).toBe(42);
    await expect(guarded('x', 1000, async () => Promise.reject(new ApiError(409, 'taken')))).rejects.toMatchObject({
      status: 409,
      message: 'taken',
      extensions: { code: 'CONFLICT', http: { status: 409 } },
    });
  });

  it('answers 504, reported, once the time limit passes', async () => {
    vi.useFakeTimers();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const late = guarded('votes api error:', 10_000, () => new Promise<never>(() => {}));
    const settled = late.catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await settled).toMatchObject({ status: 504, extensions: { code: 'TIMEOUT' } });
    expect(errSpy).toHaveBeenCalledWith('votes api error: timed out', expect.any(ApiError));
    errSpy.mockRestore();
  });

  it("reports a 502's cause, keeping it out of what the caller is sent", async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('socket hang up');
    const err = await guarded('x', 1000, async () =>
      Promise.reject(new ApiError(502, 'the shop is shut', {}, cause)),
    ).catch((e: unknown) => e as ApiError);
    expect([err.status, err.extensions.code, err.cause]).toEqual([502, 'BAD_GATEWAY', cause]);
    expect(Reflect.get(err, 'originalError')).toBeUndefined();
    expect(JSON.stringify(err.toJSON())).not.toContain('socket hang up');
    expect(errSpy).toHaveBeenCalledWith('x the shop is shut', cause);
    errSpy.mockRestore();
  });

  it('reports a cause only for a 502 that has one', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bare = await guarded('x', 1000, async () => Promise.reject(new ApiError(502, 'the shop is shut'))).catch(
      (e: unknown) => e as ApiError,
    );
    expect(Object.hasOwn(bare, 'cause')).toBe(false);
    await guarded('x', 1000, async () =>
      Promise.reject(new ApiError(409, 'taken', {}, new Error('not for Sentry'))),
    ).catch(() => {});
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('clears its timer however the work ends', async () => {
    vi.useFakeTimers();
    await guarded('x', 1000, () => Promise.resolve(42));
    expect(vi.getTimerCount()).toBe(0);
    await guarded('x', 1000, async () => Promise.reject(new ApiError(409, 'taken'))).catch(() => {});
    expect(vi.getTimerCount()).toBe(0);
  });

  it('names an unknown status a server error', () => {
    expect(new ApiError(418, 'teapot').extensions.code).toBe('INTERNAL_SERVER_ERROR');
  });
});
