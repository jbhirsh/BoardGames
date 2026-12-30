// @vitest-environment node
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ViteDevServer } from 'vite';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import { devApi } from './dev-api.ts';

type Middleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void;

/** The plugin's middleware over a server whose modules are `load`'s. */
function middleware(load: (id: string) => Promise<unknown>): Middleware {
  let used: Middleware | undefined;
  const server = {
    config: { mode: 'development', root: '/nowhere' },
    middlewares: { use: (fn: Middleware) => (used = fn) },
    ssrLoadModule: load,
  };
  (devApi().configureServer as (s: ViteDevServer) => void)(server as unknown as ViteDevServer);
  return used!;
}

const request = (url: string) => ({ url }) as IncomingMessage;

/** Resolves at `fn`'s next call: the middleware answers after its load, which gives nothing back to await. */
const called = (fn: Mock) =>
  new Promise<void>((resolve) => fn.mockImplementationOnce(() => Promise.resolve(resolve())));

afterEach(() => vi.unstubAllEnvs());

describe('devApi', () => {
  it('is for the dev server alone, not builds, previews or tests', () => {
    const applies = devApi().apply as (c: object, env: { command: string; mode: string }) => boolean;
    expect(applies({}, { command: 'serve', mode: 'development' })).toBe(true);
    expect(applies({}, { command: 'serve', mode: 'test' })).toBe(false);
    expect(applies({}, { command: 'serve', mode: 'production' })).toBe(false);
    expect(applies({}, { command: 'build', mode: 'development' })).toBe(false);
  });

  it('passes on what is not the API', () => {
    const load = vi.fn();
    const next = vi.fn();
    middleware(load)(request('/src/main.tsx'), {} as ServerResponse, next);
    expect(next).toHaveBeenCalledWith();
    expect(load).not.toHaveBeenCalled();
  });

  it('readies the data once, then answers with the API, and tries a failed load again', async () => {
    vi.stubEnv('DEV_DB_PATH', 'mine.db');
    const prepareDevData = vi.fn().mockResolvedValue('mine.db');
    const handler = vi.fn().mockResolvedValue(undefined);
    let broken = true;
    const load = vi.fn((id: string) => {
      if (broken) return Promise.reject(new Error('boom'));
      return Promise.resolve(id.includes('dev-data') ? { prepareDevData } : { default: handler });
    });
    const use = middleware(load);

    const next = vi.fn();
    const failed = called(next);
    use(request('/api/graphql'), {} as ServerResponse, next);
    await failed;
    expect(next).toHaveBeenCalledWith(new Error('boom'));

    broken = false;
    for (const url of ['/api/graphql', '/api/auth/session']) {
      const answered = called(handler);
      use(request(url), {} as ServerResponse, next);
      await answered;
    }
    expect(handler).toHaveBeenCalledTimes(2);
    expect(prepareDevData).toHaveBeenCalledExactlyOnceWith(process.env, 'mine.db');
  });
});
