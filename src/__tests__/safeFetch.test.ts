// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { isPrivateAddress, safeFetch, UnsafeFetch, type SafeFetchDeps } from '../../api/_lib/safeFetch';

const opts = { maxBytes: 10, blocked: ['bad.example'], timeoutMs: 1000 };
const pub = async () => ['93.184.216.34'];
const body = (text: string, init: ResponseInit = {}) => new Response(text, { status: 200, ...init });

function deps(responses: Response[], resolve = pub): SafeFetchDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    resolve,
    fetch: vi.fn(async (u: RequestInfo | URL) => {
      calls.push(String(u));
      return responses.shift()!;
    }) as unknown as typeof fetch,
  };
}

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    'not an ip',
  ])('%s is private', (a) => expect(isPrivateAddress(a)).toBe(true));
  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:2800:220:1::1'])('%s is public', (a) =>
    expect(isPrivateAddress(a)).toBe(false),
  );
});

describe('safeFetch', () => {
  it('reads a small body', async () => {
    const d = deps([body('%PDF-1')]);
    expect(new TextDecoder().decode(await safeFetch('https://ok.example/a.pdf', d, opts))).toBe('%PDF-1');
  });
  it.each([
    'http://ok.example/a.pdf',
    'https://ok.example:8443/a.pdf',
    'https://u:p@ok.example/a.pdf',
    'https://localhost/a.pdf',
    'https://box.internal/a.pdf',
    'https://127.0.0.1/a.pdf',
    'https://[::1]/a.pdf',
    'https://sub.bad.example/a.pdf',
    'nonsense',
  ])('refuses %s', async (link) => {
    await expect(safeFetch(link, deps([body('x')]), opts)).rejects.toBeInstanceOf(UnsafeFetch);
  });
  it('refuses a name that resolves to a private address', async () => {
    await expect(
      safeFetch(
        'https://ok.example/a',
        deps([body('x')], async () => ['10.0.0.1']),
        opts,
      ),
    ).rejects.toThrow(UnsafeFetch);
    await expect(
      safeFetch(
        'https://ok.example/a',
        deps([body('x')], async () => []),
        opts,
      ),
    ).rejects.toThrow(UnsafeFetch);
  });
  it('checks each redirect as the first address', async () => {
    const hop = (to: string) => new Response(null, { status: 302, headers: { location: to } });
    const d = deps([hop('/b.pdf'), body('%PDF')]);
    expect(await safeFetch('https://ok.example/a', d, opts)).toHaveLength(4);
    expect(d.calls).toEqual(['https://ok.example/a', 'https://ok.example/b.pdf']);
    await expect(safeFetch('https://ok.example/a', deps([hop('http://ok.example/b')]), opts)).rejects.toThrow(
      UnsafeFetch,
    );
    await expect(safeFetch('https://ok.example/a', deps([hop('https://169.254.169.254/')]), opts)).rejects.toThrow(
      UnsafeFetch,
    );
    await expect(safeFetch('https://ok.example/a', deps([new Response(null, { status: 302 })]), opts)).rejects.toThrow(
      UnsafeFetch,
    );
  });
  it('stops after too many redirects', async () => {
    const hop = () => new Response(null, { status: 301, headers: { location: '/again' } });
    await expect(
      safeFetch('https://ok.example/a', deps(Array.from({ length: 4 }, hop)), { ...opts, maxRedirects: 2 }),
    ).rejects.toThrow(UnsafeFetch);
  });
  it('refuses a body over the cap, declared or streamed', async () => {
    await expect(
      safeFetch('https://ok.example/a', deps([body('x', { headers: { 'content-length': '99' } })]), opts),
    ).rejects.toThrow(UnsafeFetch);
    await expect(safeFetch('https://ok.example/a', deps([body('x'.repeat(11))]), opts)).rejects.toThrow(UnsafeFetch);
  });
  it('fails a bad status plainly', async () => {
    await expect(safeFetch('https://ok.example/a', deps([new Response('no', { status: 404 })]), opts)).rejects.toThrow(
      '404',
    );
  });
  it('reads an empty body', async () => {
    expect(await safeFetch('https://ok.example/a', deps([new Response(null, { status: 200 })]), opts)).toHaveLength(0);
  });
});
