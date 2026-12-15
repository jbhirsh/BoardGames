import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FAILURE_KINDS, FAILURE_MESSAGE as WORKER_MESSAGE } from '../sw/shell';

// #360: the page tells Sentry what the worker says failed, and a failed
// registration, by kind and path only.

const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn() }));
vi.mock('../client/sentry', () => sentry);

type Listener = (event: MessageEvent) => void;

async function fresh(registers: () => Promise<unknown> = () => Promise.resolve({})) {
  vi.resetModules();
  const listeners: Listener[] = [];
  const register = vi.fn<() => Promise<unknown>>(registers);
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { register, addEventListener: (_: string, l: Listener) => listeners.push(l) },
    configurable: true,
  });
  const mod = await import('../client/swFailures');
  mod.reportWorkerFailures();
  const send = (data: unknown) => listeners.forEach((l) => l(new MessageEvent('message', { data })));
  return { mod, register, send };
}

describe('the worker words', () => {
  it("are the worker's own", async () => {
    const page = await import('../client/swFailures');
    expect(page.FAILURE_MESSAGE).toBe(WORKER_MESSAGE);
    expect([...page.FAILURE_KINDS]).toEqual([...FAILURE_KINDS]);
  });
});

describe('reporting the worker', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    vi.restoreAllMocks();
  });

  it.each(FAILURE_KINDS)("reports the worker's %s failure, in the words the worker sends", async (kind) => {
    const { send } = await fresh();
    send({ type: WORKER_MESSAGE, kind });
    expect(sentry.captureMessage).toHaveBeenCalledWith(`Service worker failed: ${kind}`, expect.anything());
  });

  it('reports a failure by its kind and path, once', async () => {
    const { send } = await fresh();
    send({ type: WORKER_MESSAGE, kind: 'cache-write', path: '/assets/a.js?x=1' });
    send({ type: WORKER_MESSAGE, kind: 'cache-write', path: '/assets/a.js' });
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
      'Service worker failed: cache-write',
      expect.objectContaining({ tags: { kind: 'cache-write' }, extra: { path: '/assets/a.js' } }),
    );
  });

  it("keeps an emailed link's token out of the path", async () => {
    const { send } = await fresh();
    send({ type: WORKER_MESSAGE, kind: 'cache-write', path: '/poll/0123456789abcdef' });
    expect(JSON.stringify(sentry.captureMessage.mock.calls)).not.toContain('0123456789abcdef');
  });

  it.each([
    ['another type', { type: 'other', kind: 'install' }],
    ['an unknown kind', { type: WORKER_MESSAGE, kind: 'surprise' }],
    ['not an object', 'install'],
    ['nothing', null],
  ])('drops a message of %s', async (_, data) => {
    const { send } = await fresh();
    send(data);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('reports a failed registration', async () => {
    const error = new Error('blocked');
    const { register } = await fresh(() => Promise.reject(error));
    await vi.dynamicImportSettled();
    expect(register).toHaveBeenCalledWith('/sw.js');
    expect(sentry.captureException).toHaveBeenCalledExactlyOnceWith(error, { tags: { kind: 'registration' } });
  });

  it('does not report a registration that failed offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await fresh(() => Promise.reject(new Error('offline')));
    await vi.dynamicImportSettled();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });
});
