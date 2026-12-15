import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GamesDocument, VoteDocument } from '../gql/graphql';

// #358: a call the visitor saw fail is told to Sentry, by operation name and
// status only, once for each in a visit.

const captureMessage = vi.fn<(message: string, context?: Record<string, unknown>) => void>();
const tagVisit = vi.fn<(key: string, value: string) => void>();

const json = (body: unknown, status = 200) => Response.json(body, { status });

async function client() {
  vi.resetModules();
  const graphql = await import('../client/graphql');
  graphql.reportFailuresTo({ message: captureMessage, tagVisit });
  return graphql;
}

describe('reporting failed calls', () => {
  beforeEach(() => {
    captureMessage.mockClear();
    tagVisit.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('reports a 500 with the operation name and status, and nothing else', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({}, 500));
    const { request } = await client();
    await request(VoteDocument, { itemId: 'secret-item', anonId: 'secret-anon', vote: 1 });
    expect(captureMessage).toHaveBeenCalledOnce();
    const [message, context] = captureMessage.mock.calls[0];
    expect(message).toBe('API call failed: Vote 500');
    expect(context).toMatchObject({ tags: { operation: 'Vote', status: '500', kind: 'failed' } });
    expect(context).toMatchObject({ fingerprint: ['api-call', 'Vote', '500', 'failed'] });
    expect(JSON.stringify(captureMessage.mock.calls)).not.toContain('secret');
  });

  it('reports the same operation, status and kind once', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json({}, 502)));
    const { query } = await client();
    await query(GamesDocument, {});
    await query(GamesDocument, {});
    expect(captureMessage).toHaveBeenCalledOnce();
  });

  it("reports an API refusal as refused, at the API's own status", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({ errors: [{ message: 'Slow down', extensions: { code: 'RATE_LIMITED' } }] }),
    );
    const { request } = await client();
    await request(VoteDocument, { itemId: 'a', anonId: 'b', vote: 1 });
    expect(captureMessage.mock.calls[0][1]).toMatchObject({ level: 'info', tags: { kind: 'refused', status: '200' } });
  });

  it('reports an error with no code as a failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ errors: [{ message: 'Unexpected' }] }));
    const { request } = await client();
    await request(VoteDocument, { itemId: 'a', anonId: 'b', vote: 1 });
    expect(captureMessage.mock.calls[0][1]).toMatchObject({ tags: { kind: 'failed' } });
  });

  it('reports a network failure as status 0', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Load failed'));
    const { query } = await client();
    await query(GamesDocument, {});
    expect(captureMessage.mock.calls[0][0]).toBe('API call failed: Games 0');
  });

  it('does not report an abort', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    const { request } = await client();
    await request(VoteDocument, { itemId: 'a', anonId: 'b', vote: 1 });
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('reports a call that threw, from a mutation as from a query', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Load failed'));
    const { request } = await client();
    await request(VoteDocument, { itemId: 'a', anonId: 'b', vote: 1 });
    expect(captureMessage.mock.calls[0][0]).toBe('API call failed: Vote 0');
  });

  it('reports a timeout, which is not the app cancelling', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('Timed out', 'TimeoutError'));
    const { request } = await client();
    await request(VoteDocument, { itemId: 'a', anonId: 'b', vote: 1 });
    expect(captureMessage.mock.calls[0][0]).toBe('API call failed: Vote 0');
  });

  it('answers a saved copy before Sentry has loaded, tagging nothing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ data: { games: { wishlist: [], bgg: [] } } }, { headers: { 'X-From-Cache': '1' } }),
    );
    vi.resetModules();
    const { query } = await import('../client/graphql');
    expect((await query(GamesDocument, {})).ok).toBe(true);
  });

  it('does not report a failure while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Load failed'));
    const { query } = await client();
    await query(GamesDocument, {});
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('reports nothing for an answer that went through', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: { games: { wishlist: [], bgg: [] } } }));
    const { query } = await client();
    await query(GamesDocument, {});
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('tags the visit when the service worker answered with its saved copy (#360)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ data: { games: { wishlist: [], bgg: [] } } }, { headers: { 'X-From-Cache': '1' } }),
    );
    const { query } = await client();
    await query(GamesDocument, {});
    expect(tagVisit).toHaveBeenCalledExactlyOnceWith('games_from_cache', 'true');
  });

  it("doesn't tag a visit the network answered", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: { games: { wishlist: [], bgg: [] } } }));
    const { query } = await client();
    await query(GamesDocument, {});
    expect(tagVisit).not.toHaveBeenCalled();
  });
});
