import { describe, it, expect, vi, afterEach } from 'vitest';
import { keepCards } from '../client/gamesQuery';
import { GAMES } from '../sw/shell';
import { CARDS_KEY } from '../utils/offline';

const CARDS = [{ gameId: 'azul', kind: 'setup', body: '{}' }];

/** The one cache the worker saves answers in, holding `saved`; absent until a worker made it. */
function stubCaches(made: boolean, saved = new Map<string, Response>()) {
  const caches = {
    has: vi.fn((name: string) => Promise.resolve(made && name === GAMES)),
    open: vi.fn(() =>
      Promise.resolve({
        match: (key: string) => Promise.resolve(saved.get(key)),
        put: (key: string, response: Response) => Promise.resolve(void saved.set(key, response)),
      }),
    ),
  };
  vi.stubGlobal('caches', caches);
  return { caches, saved };
}

describe('keepCards', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves the cards under the key the worker reads, when nothing is there', async () => {
    const { saved } = stubCaches(true);
    await keepCards(CARDS);
    await expect(saved.get(CARDS_KEY)!.json()).resolves.toEqual({ data: { approvedCards: CARDS } });
  });

  it("leaves the worker's own saved answer alone", async () => {
    const own = new Response('the worker’s');
    const { saved } = stubCaches(true, new Map([[CARDS_KEY, own]]));
    await keepCards(CARDS);
    expect(saved.get(CARDS_KEY)).toBe(own);
  });

  it('makes no cache where no worker has saved anything', async () => {
    const { caches } = stubCaches(false);
    await keepCards(CARDS);
    expect(caches.open).not.toHaveBeenCalled();
  });

  it('gives up quietly when storage refuses', async () => {
    vi.stubGlobal('caches', { has: () => Promise.reject(new DOMException('no', 'SecurityError')) });
    await expect(keepCards(CARDS)).resolves.toBeUndefined();
  });
});
