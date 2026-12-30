// Downloads an address a model chose (#503), in a function holding every secret. Https on 443,
// no private addresses, redirects checked, blocked hosts refused, body capped.
//
// Gap: fetch resolves names again, so DNS rebinding isn't caught; bytes only reach a PDF check.

import { isIP } from 'node:net';
import { must } from '../../shared/must.ts';

/** What the download reaches outside itself. */
export interface SafeFetchDeps {
  /** Every address a host name resolves to. */
  resolve: (host: string) => Promise<string[]>;
  fetch: typeof fetch;
}

export interface SafeFetchOptions {
  maxBytes: number;
  /** Hosts, and their subdomains, never fetched. */
  blocked: readonly string[];
  timeoutMs: number;
  /** How many redirects are followed. */
  maxRedirects?: number;
}

/** Why an address, or what answered, was refused: the owner is told the host, not this. */
export class UnsafeFetch extends Error {}

/** Whether an IP is this machine's or network's (loopback, private, link-local, multicast, mapped IPv4, etc). */
export function isPrivateAddress(address: string): boolean {
  const v = isIP(address);
  if (v === 4) {
    const [a = 0, b = 0] = address.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      a >= 224
    );
  }
  if (v === 6) {
    const text = address.toLowerCase();
    const mapped = /^(?:::ffff:|::)(\d+\.\d+\.\d+\.\d+)$/.exec(text);
    if (mapped) return isPrivateAddress(must(mapped[1]));
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(text);
    if (hex) {
      const hi = parseInt(must(hex[1]), 16);
      const lo = parseInt(must(hex[2]), 16);
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return (
      text === '::' ||
      text === '::1' ||
      /^f[cd]/.test(text) ||
      /^fe[89ab]/.test(text) ||
      /^ff/.test(text) ||
      /^64:ff9b:/.test(text)
    );
  }
  return true;
}

const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Throws UnsafeFetch unless `link` may be fetched. Answers its URL. */
async function check(link: string, deps: SafeFetchDeps, blocked: readonly string[]): Promise<URL> {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new UnsafeFetch('not an address');
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    (url.port !== '' && url.port !== '443')
  )
    throw new UnsafeFetch('not plain https');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local'))
    throw new UnsafeFetch('a local name');
  if (blocked.some((d) => onDomain(host, d))) throw new UnsafeFetch('a blocked host');
  const addresses = isIP(host) ? [host] : await deps.resolve(host);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new UnsafeFetch('a private address');
  return url;
}

/** Reads a body to its end, stopping at `max` bytes. */
async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array> {
  if (body === null) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel();
      throw new UnsafeFetch('larger than the cap');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** Downloads `link`'s bytes under the rules in the header; throws UnsafeFetch for a refusal and Error for a failed download. */
export async function safeFetch(link: string, deps: SafeFetchDeps, options: SafeFetchOptions): Promise<Uint8Array> {
  const { maxBytes, blocked, timeoutMs, maxRedirects = 5 } = options;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = await check(link, deps, blocked);
  for (let hops = 0; ; hops++) {
    const res = await deps.fetch(url, { signal, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      await res.body?.cancel();
      if (next === null || hops >= maxRedirects) throw new UnsafeFetch('too many redirects');
      url = await check(new URL(next, url).href, deps, blocked);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`${res.status} fetching the PDF`);
    }
    if (Number(res.headers.get('content-length') ?? 0) > maxBytes) {
      await res.body?.cancel();
      throw new UnsafeFetch('larger than the cap');
    }
    return readCapped(res.body, maxBytes);
  }
}
