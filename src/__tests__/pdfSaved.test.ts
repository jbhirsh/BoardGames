import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  askWorker,
  head,
  outOfReach,
  PROBE_MS,
  SAVE_ON_OPEN_BELOW,
  savedCopy,
  waitsForSave,
  type Online,
  type SaveState,
} from '../pdfjs/saved';
import { SAVE_ON_OPEN_BELOW as WORKER_SAVES_BELOW, savesOnOpen } from '../utils/offline';
import { SAVE_MESSAGE } from '../sw/shell';

const nav = (onLine: boolean, controller: unknown = {}): Online => ({ onLine, serviceWorker: { controller } });
/** A service worker's cache store holding `saved`, in its rulebooks cache. */
const store = (...saved: string[]) =>
  ({
    match: vi.fn(async (src: string, options?: MultiCacheQueryOptions) =>
      options?.cacheName === 'gameroom-rulebooks' && saved.includes(src) ? new Response('%PDF') : undefined,
    ),
  }) as unknown as CacheStorage;
/** Whether the network answers, as `reached` says it. */
const answers = (reached: boolean) => vi.fn(async () => reached);
/** A request the network never answers, but which stops when told to. */
const hangs = () =>
  vi.fn(
    (_src: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }),
  ) as unknown as typeof fetch & { mock: { calls: [string, RequestInit][] } };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('savedCopy', () => {
  it("finds a rulebook in the service worker's saved rulebooks, matched as the service worker matches", async () => {
    const saved = store('/a.pdf');
    expect(await savedCopy('/a.pdf', nav(true), saved)).toBe(true);
    expect(saved.match).toHaveBeenCalledWith('/a.pdf', { cacheName: 'gameroom-rulebooks', ignoreVary: true });
    expect(await savedCopy('/a.pdf', nav(true), store('/b.pdf'))).toBe(false);
  });

  it('finds a copy saved under the address the rulebook had before the files moved to storage', async () => {
    const store1 = store('/rules/azul.pdf');
    const url = `https://store1.public.blob.vercel-storage.com/rules/azul.pdf`;
    expect(await savedCopy(url, nav(true), store1)).toBe(true);
    expect(store1.match).toHaveBeenNthCalledWith(1, url, { cacheName: 'gameroom-rulebooks', ignoreVary: true });
    expect(store1.match).toHaveBeenNthCalledWith(2, '/rules/azul.pdf', {
      cacheName: 'gameroom-rulebooks',
      ignoreVary: true,
    });
    expect(await savedCopy(url, nav(true), store(url))).toBe(true);
    expect(await savedCopy(url, nav(true), store('/rules/catan.pdf'))).toBe(false);
    // An address on this site has no older one to look under.
    const here = store('/rules/b.pdf');
    expect(await savedCopy('/rules/a.pdf', nav(true), here)).toBe(false);
    expect(here.match).toHaveBeenCalledTimes(1);
  });

  it('counts nothing as saved without a service worker in charge, a store, or one that answers', async () => {
    expect(await savedCopy('/a.pdf', nav(true, null), store('/a.pdf'))).toBe(false);
    expect(await savedCopy('/a.pdf', { onLine: true }, store('/a.pdf'))).toBe(false);
    expect(await savedCopy('/a.pdf', nav(true), undefined)).toBe(false);
    const broken = {
      match: async () => {
        throw new Error('blocked');
      },
    } as unknown as CacheStorage;
    expect(await savedCopy('/a.pdf', nav(true), broken)).toBe(false);
  });

  it('asks the browser by default', async () => {
    // jsdom has neither a service worker nor a cache store.
    expect(await savedCopy('/a.pdf')).toBe(false);
  });
});

describe('head', () => {
  it("gives the network's answer, whatever it says", async () => {
    const answer = new Response(null, { status: 404 });
    const probe = vi.fn(async () => answer) as unknown as typeof fetch;
    expect(await head('/a.pdf', undefined, probe)).toBe(answer);
    expect(probe).toHaveBeenCalledWith('/a.pdf', expect.objectContaining({ method: 'HEAD' }));
  });

  it('gives null when there is no network', async () => {
    const probe = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await head('/a.pdf', undefined, probe)).toBeNull();
  });

  it("gives up on a network that doesn't answer, after PROBE_MS, and stops the request", async () => {
    vi.useFakeTimers();
    const probe = hangs();
    let settled: Response | null | undefined;
    void head('/a.pdf', undefined, probe).then((res) => {
      settled = res;
    });
    await vi.advanceTimersByTimeAsync(PROBE_MS - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBeNull();
    expect(probe.mock.calls[0][1].signal!.aborted).toBe(true);
    expect(PROBE_MS).toBe(5000);
  });

  it("gives up even on a request that won't stop", async () => {
    vi.useFakeTimers();
    const probe = vi.fn(() => new Promise<Response>(() => {})) as unknown as typeof fetch;
    const asked = head('/a.pdf', undefined, probe, 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await asked).toBeNull();
  });

  it('stops when called off, or at once if it already was', async () => {
    const probe = hangs();
    const controller = new AbortController();
    const asked = head('/a.pdf', controller.signal, probe);
    controller.abort();
    expect(await asked).toBeNull();
    expect(probe.mock.calls[0][1].signal!.aborted).toBe(true);

    const never = hangs();
    expect(await head('/a.pdf', AbortSignal.abort(), never)).toBeNull();
    expect(never).not.toHaveBeenCalled();
  });

  it('asks the browser by default', async () => {
    const answer = new Response(null);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer);
    expect(await head('/a.pdf')).toBe(answer);
    expect(fetchSpy).toHaveBeenCalledWith('/a.pdf', expect.objectContaining({ method: 'HEAD' }));
  });
});

describe('outOfReach', () => {
  it('is never true of a saved rulebook, which the service worker answers offline', async () => {
    const reached = answers(false);
    expect(await outOfReach('/a.pdf', reached, nav(false), store('/a.pdf'))).toBe(false);
    expect(await outOfReach('/a.pdf', reached, nav(true), store('/a.pdf'))).toBe(false);
    expect(reached).not.toHaveBeenCalled();
  });

  it('is true of one not saved while the browser is offline, without asking the network', async () => {
    const reached = answers(true);
    expect(await outOfReach('/a.pdf', reached, nav(false), store())).toBe(true);
    expect(reached).not.toHaveBeenCalled();
  });

  it('asks the network when the browser says it is online, which a dead Wi-Fi also says', async () => {
    const reached = answers(false);
    expect(await outOfReach('/a.pdf', reached, nav(true), store())).toBe(true);
    expect(reached).toHaveBeenCalledTimes(1);
    expect(await outOfReach('/a.pdf', answers(true), nav(true), store())).toBe(false);
  });

  it("asks the browser by default, with a HEAD that gives up on a network that doesn't answer", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(hangs());
    let unreachable: boolean | undefined;
    void outOfReach('/a.pdf').then((u) => {
      unreachable = u;
    });
    await vi.advanceTimersByTimeAsync(PROBE_MS);
    expect(unreachable).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith('/a.pdf', expect.objectContaining({ method: 'HEAD' }));
  });

  it('counts any answer from the network, by default, as within reach', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 503 }));
    expect(await outOfReach('/a.pdf')).toBe(false);
  });
});

describe('waitsForSave', () => {
  it("holds the service worker's limit, so the page says what opening a rulebook did", () => {
    expect(SAVE_ON_OPEN_BELOW).toBe(WORKER_SAVES_BELOW);
    const opened = (bytes: number) =>
      savesOnOpen(
        { url: 'https://x.example/rules/a.pdf' },
        { status: 200, headers: new Headers({ 'Content-Length': String(bytes) }) },
        false,
      );
    expect(opened(SAVE_ON_OPEN_BELOW - 1)).toBe(true);
    expect(opened(SAVE_ON_OPEN_BELOW)).toBe(false);
  });

  it('is true of a rulebook too large to save itself on opening, and only that', () => {
    expect(waitsForSave(SAVE_ON_OPEN_BELOW, {})).toBe(true);
    expect(waitsForSave(SAVE_ON_OPEN_BELOW - 1, {})).toBe(false);
    // Pandemic's 16 MB, Azul's 1.5 MB (the answer's sizes).
    expect(waitsForSave(16_445_120, {})).toBe(true);
    expect(waitsForSave(1_470_444, {})).toBe(false);
  });

  it('is false of a rulebook of no known size, which saves itself when its size is known to be small', () => {
    expect(waitsForSave(null, {})).toBe(false);
  });

  it('is true of any while the browser saves data, when none saves itself', () => {
    expect(waitsForSave(SAVE_ON_OPEN_BELOW - 1, { connection: { saveData: true } })).toBe(true);
    expect(waitsForSave(SAVE_ON_OPEN_BELOW - 1, { connection: { saveData: false } })).toBe(false);
    expect(waitsForSave(null, { connection: { saveData: true } })).toBe(true);
  });

  it('asks the browser by default', () => {
    // jsdom has no connection to save data on.
    expect(waitsForSave(1)).toBe(false);
  });
});

describe('askWorker', () => {
  /** A service worker in charge that answers each message with `states` on its port. */
  const worker = (...states: SaveState[]) => ({
    postMessage: vi.fn((message: { path: string }, [port]: Transferable[]) => {
      for (const state of states) (port as MessagePort).postMessage({ path: message.path, state });
    }),
  });

  /**
   * The next message channel made, with ports that hand each message over
   * at once, closed or not, as a real port may hand over one already on its
   * way when closed: "nothing heard" is then known, rather than waited for.
   * Gives the port askWorker listens on.
   */
  const heldChannel = () => {
    const port1 = { onmessage: null as ((event: { data: unknown }) => void) | null, close: vi.fn() };
    const port2 = { postMessage: (data: unknown) => port1.onmessage?.({ data }) };
    vi.stubGlobal(
      'MessageChannel',
      class {
        port1 = port1;
        port2 = port2;
      },
    );
    return port1;
  };

  it("asks after a rulebook in the service worker's own message, sending the port it answers on", () => {
    const w = worker();
    askWorker(w, '/rules/catan.pdf', true, () => {});
    expect(w.postMessage).toHaveBeenCalledWith({ type: SAVE_MESSAGE, path: '/rules/catan.pdf', save: true }, [
      expect.any(MessagePort),
    ]);
  });

  it('hears each answer up to the last', async () => {
    const heard = vi.fn();
    askWorker(worker('saving', 'saved'), '/rules/catan.pdf', true, heard);
    await vi.waitFor(() => expect(heard.mock.calls).toEqual([['saving'], ['saved']]));
  });

  it('stops listening after an answer that ends it, even to one already on its way', () => {
    const port = heldChannel();
    const heard = vi.fn();
    askWorker(worker('unsaved', 'saving'), '/rules/catan.pdf', false, heard);
    expect(heard.mock.calls).toEqual([['unsaved']]);
    expect(port.close).toHaveBeenCalledOnce();
  });

  it('pays no heed to an answer about another rulebook', async () => {
    const heard = vi.fn();
    const w = {
      postMessage: (_m: unknown, [port]: Transferable[]) => {
        (port as MessagePort).postMessage({ path: '/rules/azul.pdf', state: 'saved' });
        (port as MessagePort).postMessage({ path: '/rules/catan.pdf', state: 'failed' });
      },
    };
    askWorker(w, '/rules/catan.pdf', true, heard);
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());
    expect(heard.mock.calls).toEqual([['failed']]);
  });

  it('hears nothing once told to stop, even an answer already on its way', () => {
    const port = heldChannel();
    const heard = vi.fn();
    let send: (state: SaveState) => void = () => {};
    const stop = askWorker(
      {
        postMessage: (_m: unknown, [port]: Transferable[]) => {
          send = (state) => (port as MessagePort).postMessage({ path: '/rules/catan.pdf', state });
        },
      },
      '/rules/catan.pdf',
      false,
      heard,
    );
    stop();
    expect(port.close).toHaveBeenCalledOnce();
    send('saved');
    expect(heard).not.toHaveBeenCalled();
  });
});
