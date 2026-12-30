import { describe, it, expect, vi, afterEach } from 'vitest';
import { compileFunction } from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The script in the page's head (index.html) asks for the games before the app's code arrives.

const html = readFileSync(join(process.cwd(), 'index.html'), 'utf-8');
const source = /<script data-url[^>]*>([\s\S]*?)<\/script>/.exec(html)![1];

/** Runs it as the page would, with these attributes. */
function run(dataset: { url: string; key: string; env: string }) {
  const window: { gamesEarly?: Promise<unknown>; startupTrace?: Record<string, string> } = {};
  const fetch = vi.fn<(url: string, init: { headers: Record<string, string> }) => Promise<string>>(() =>
    Promise.resolve('answer'),
  );
  const script = compileFunction(source, ['document', 'window', 'fetch']) as (...args: unknown[]) => void;
  script({ currentScript: { dataset } }, window, fetch);
  return { window, fetch };
}

describe("the head's ask for the games", () => {
  afterEach(() => {
    delete window.gamesEarly;
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('asks at once with the header the API needs, and keeps the answer for the app', async () => {
    const { window: page, fetch } = run({ url: '/api/graphql?operationName=Games', key: '', env: '' });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/graphql?operationName=Games', {
      headers: { 'x-graphql-yoga-csrf': '1' },
    });
    await expect(page.gamesEarly).resolves.toBe('answer');
    expect(page.startupTrace).toBeUndefined();
  });

  it('begins the trace the app carries on, as client/graphql.ts would', () => {
    const { window: page, fetch } = run({ url: '/u', key: 'browserkey', env: 'preview' });
    const trace = page.startupTrace!;
    expect(trace['sentry-trace']).toMatch(/^[0-9a-f]{32}-[0-9a-f]{16}$/);
    const id = trace['sentry-trace'].slice(0, 32);
    expect(trace['baggage']).toMatch(
      new RegExp(
        `^sentry-trace_id=${id},sentry-public_key=browserkey,sentry-environment=preview,sentry-sample_rand=0\\.\\d+$`,
      ),
    );
    expect(fetch.mock.calls[0][1].headers).toEqual({ 'x-graphql-yoga-csrf': '1', ...trace });
  });

  it('is the ask the app takes, rather than a second one', async () => {
    const answer = new Response(JSON.stringify({ data: { games: 'from the head' } }));
    window.gamesEarly = Promise.resolve(answer);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { askGamesEarly, takeEarlyGames } = await import('../client/gamesQuery');
    askGamesEarly();
    await expect(takeEarlyGames()).resolves.toEqual({ ok: true, data: { games: 'from the head' } });
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('operationName=Games'), expect.anything());
    expect(window.gamesEarly).toBeUndefined();
  });

  it('reads the built address back as it was, written into the attribute as it is', async () => {
    const { queryUrl } = await import('../utils/queryUrl');
    const url = queryUrl('query Games($lt: Int) { games }', { lt: 1, q: '"&amp;<>' });
    const page = new DOMParser().parseFromString(
      html.replace('%GAMES_URL%', () => url),
      'text/html',
    );
    expect(page.querySelector<HTMLElement>('script[data-url]')!.dataset['url']).toBe(url);
  });

  it('is the same script in the poll page, which the policy allows by one hash', () => {
    const poll = readFileSync(join(process.cwd(), 'poll.html'), 'utf-8');
    expect(/<script data-url[^>]*>([\s\S]*?)<\/script>/.exec(poll)![1]).toBe(source);
  });
});
