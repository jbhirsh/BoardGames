// @vitest-environment node
import { urlOf } from './helpers/urlOf';
import { describe, expect, it, vi } from 'vitest';
import { isPrivateAddress, safeFetch, UnsafeFetch, type SafeFetchDeps } from '../../api/_lib/safeFetch';

const opts = { maxBytes: 10, blocked: ['bad.example', 'worse.example'], timeoutMs: 1000 };
const pub = () => Promise.resolve(['93.184.216.34']);
const body = (text: string, init: ResponseInit = {}) => new Response(text, { status: 200, ...init });

function deps(responses: Response[], resolve = pub): SafeFetchDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    resolve,
    fetch: vi.fn((u: RequestInfo | URL) => {
      calls.push(urlOf(u));
      return Promise.resolve(responses.shift()!);
    }),
  };
}

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.1',
    '192.168.1.1',
    '192.0.2.1',
    '169.254.169.254',
    '100.64.0.1',
    '100.127.255.254',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fd00::1',
    'fe80::1',
    'ff02::1',
    '64:ff9b::808:808',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    'not an ip',
  ])('%s is private', (a) => expect(isPrivateAddress(a)).toBe(true));
  // Each of the second row sits just outside a private range, or shares half of one.
  it.each([
    ...['93.184.216.34', '8.8.8.8', '2606:2800:220:1::1'],
    ...['100.63.0.1', '100.128.0.1', '99.100.0.1', '169.253.0.1', '8.254.0.1', '172.15.0.1', '172.32.0.1'],
    ...['8.20.0.1', '192.167.0.1', '8.168.0.1', '192.1.0.1', '8.0.0.1'],
    ...['2606:fd00::1', '2606:fe80::1', '2606:ff02::1', '2606:64:ff9b::1', '::ffff:8.8.8.8', '::ffff:808:808'],
  ])('%s is public', (a) => expect(isPrivateAddress(a)).toBe(false));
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
    'https://u@ok.example/a.pdf',
    'https://:p@ok.example/a.pdf',
    'https://localhost/a.pdf',
    'https://box.localhost/a.pdf',
    'https://box.internal/a.pdf',
    'https://box.local/a.pdf',
    'https://127.0.0.1/a.pdf',
    'https://[::1]/a.pdf',
    'https://bad.example/a.pdf',
    'https://sub.bad.example/a.pdf',
    'nonsense',
  ])('refuses %s', async (link) => {
    await expect(safeFetch(link, deps([body('x')]), opts)).rejects.toBeInstanceOf(UnsafeFetch);
  });
  it('refuses a name that resolves to a private address', async () => {
    await expect(
      safeFetch(
        'https://ok.example/a',
        deps([body('x')], () => Promise.resolve(['10.0.0.1'])),
        opts,
      ),
    ).rejects.toThrow(UnsafeFetch);
    await expect(
      safeFetch(
        'https://ok.example/a',
        deps([body('x')], () => Promise.resolve([])),
        opts,
      ),
    ).rejects.toThrow(UnsafeFetch);
  });
  it('refuses a name when only one of its addresses is private', async () => {
    const d = deps([body('x')], () => Promise.resolve(['93.184.216.34', '10.0.0.1']));
    await expect(safeFetch('https://ok.example/a', d, opts)).rejects.toThrow(UnsafeFetch);
    expect(d.calls).toEqual([]);
  });
  it('asks for each redirect itself, under the time limit', async () => {
    const d = deps([body('%PDF')]);
    await safeFetch('https://ok.example/a', d, opts);
    const [, init] = vi.mocked(d.fetch).mock.calls[0];
    expect(init?.redirect).toBe('manual');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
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
  it('follows as many redirects as it may, and no more', async () => {
    const hop = () => new Response(null, { status: 300, headers: { location: '/again' } });
    const two = { ...opts, maxRedirects: 2 };
    expect(await safeFetch('https://ok.example/a', deps([hop(), hop(), body('%PDF')]), two)).toHaveLength(4);
    const d = deps([hop(), hop(), hop(), body('%PDF')]);
    const refused: unknown = await safeFetch('https://ok.example/a', d, two).catch((err: unknown) => err);
    expect(refused).toBeInstanceOf(UnsafeFetch);
    expect(refused).toHaveProperty('message', 'too many redirects');
    expect(d.calls).toHaveLength(3);
  });
  it('refuses a body over the cap, declared or streamed', async () => {
    await expect(
      safeFetch('https://ok.example/a', deps([body('x', { headers: { 'content-length': '99' } })]), opts),
    ).rejects.toThrow(UnsafeFetch);
    await expect(safeFetch('https://ok.example/a', deps([body('x'.repeat(11))]), opts)).rejects.toThrow(UnsafeFetch);
  });
  it('fetches a public address without looking it up', async () => {
    const resolve = vi.fn(pub);
    expect(await safeFetch('https://8.8.8.8/a', deps([body('%PDF')], resolve), opts)).toHaveLength(4);
    expect(resolve).not.toHaveBeenCalled();
  });
  it('puts a body that comes in pieces back together', async () => {
    const pieces = new ReadableStream<Uint8Array>({
      start(to) {
        for (const piece of ['%P', 'DF', '-1']) to.enqueue(new TextEncoder().encode(piece));
        to.close();
      },
    });
    const bytes = await safeFetch('https://ok.example/a', deps([new Response(pieces)]), opts);
    expect(new TextDecoder().decode(bytes)).toBe('%PDF-1');
  });
  it('takes a body of exactly the cap', async () => {
    const full = body('x'.repeat(10), { headers: { 'content-length': '10' } });
    expect(await safeFetch('https://ok.example/a', deps([full]), opts)).toHaveLength(10);
  });
  it('refuses a declared size over the cap when no body comes', async () => {
    const empty = new Response(null, { status: 200, headers: { 'content-length': '11' } });
    await expect(safeFetch('https://ok.example/a', deps([empty]), opts)).rejects.toBeInstanceOf(UnsafeFetch);
  });
  it('fails a bad status plainly', async () => {
    await expect(safeFetch('https://ok.example/a', deps([new Response('no', { status: 404 })]), opts)).rejects.toThrow(
      '404',
    );
  });
  it.each([400, 404])('says a %i with no body plainly', async (status) => {
    const d = deps([new Response(null, { status, headers: { location: '/b' } }), body('%PDF')]);
    await expect(safeFetch('https://ok.example/a', d, opts)).rejects.toThrow(`${status} fetching the PDF`);
  });
  it('reads an empty body', async () => {
    expect(await safeFetch('https://ok.example/a', deps([new Response(null, { status: 200 })]), opts)).toHaveLength(0);
  });
});
