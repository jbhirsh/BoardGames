// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

interface Rule {
  source: string;
  headers: { key: string; value: string }[];
}

const config = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf-8')) as {
  buildCommand?: string;
  headers?: Rule[];
  rewrites?: { source: string; destination: string }[];
  functions?: Record<string, { maxDuration?: number; includeFiles?: string }>;
};
const cacheControl = (rule: Rule) => rule.headers.find((h) => h.key.toLowerCase() === 'cache-control')?.value;

describe('vercel.json build', () => {
  it("checks sign-in's settings and the Blob token, migrates the deploy's database and refreshes BGG's data, all once the app has built, so a failed build or a missing setting migrates nothing", () => {
    expect(config.buildCommand).toBe(
      'npm run build && node scripts/check-auth-env.ts && node scripts/check-blob-env.ts && npm run db:migrate && npm run bgg-refresh',
    );
  });
});

describe('vercel.json headers', () => {
  it("caches the build's hashed /assets for a year, never revalidated", () => {
    const assets = config.headers?.find((rule) => rule.source === '/assets/(.*)');
    expect(assets && cacheControl(assets)).toBe('public, max-age=31536000, immutable');
  });

  it("leaves every other path, the page and the service worker among them, to Vercel's revalidating default", () => {
    // index.html and sw.js keep names, so cache rules on them could pin
    // old builds.
    const cached = (config.headers ?? []).filter((rule) => cacheControl(rule) !== undefined);
    expect(cached.map((rule) => rule.source)).toEqual(['/assets/(.*)']);
  });
});

describe('vercel.json referrers', () => {
  it("sends no referrer from the pages an emailed link opens, before the page's code has loaded", () => {
    const rule = config.headers?.find((r) => r.headers.some((h) => h.key === 'Referrer-Policy'));
    expect(rule?.headers).toEqual([{ key: 'Referrer-Policy', value: 'no-referrer' }]);
    const source = new RegExp(`^${rule?.source ?? '$^'}$`);
    for (const path of ['/approve', '/deny', '/poll/0123456789abcdef']) expect(path).toMatch(source);
    for (const path of ['/', '/sign-in', '/rules/catan', '/approved', '/polls']) expect(path).not.toMatch(source);
  });

  it('asks search engines not to index a poll, whose address is its capability, or the pages that name players', () => {
    const rule = config.headers?.find((r) => r.headers.some((h) => h.key === 'X-Robots-Tag'));
    expect(rule?.headers).toEqual([{ key: 'X-Robots-Tag', value: 'noindex' }]);
    const source = new RegExp(`^${rule?.source ?? '$^'}$`);
    for (const path of ['/poll/0123456789abcdef', '/plays', '/stats']) expect(path).toMatch(source);
    for (const path of ['/', '/approve', '/rules/catan']) expect(path).not.toMatch(source);
  });
});

describe('vercel.json rewrites', () => {
  it("sends sign-in to the one function, ahead of the app's pages", () => {
    expect(config.rewrites?.[0]).toEqual({ source: '/api/auth/:path*', destination: '/api/graphql' });
    const spa = config.rewrites?.find((rule) => rule.destination === '/index.html');
    const source = new RegExp(`^${spa?.source ?? '$^'}$`);
    for (const path of ['/sign-in', '/approve']) expect(path).toMatch(source);
    for (const path of ['/api/auth/callback/google', '/api/graphql']) expect(path).not.toMatch(source);
  });

  it('sends a poll\'s link to poll.html, whose title and preview say "Game Room Poll", ahead of the catch-all that would send it to the app\'s page', () => {
    const rules = config.rewrites ?? [];
    const poll = rules.findIndex((rule) => rule.destination === '/poll.html');
    const spa = rules.findIndex((rule) => rule.destination === '/index.html');
    expect(rules[poll]).toEqual({ source: '/poll/:id', destination: '/poll.html' });
    expect(poll).toBeGreaterThan(-1);
    expect(poll).toBeLessThan(spa);
  });
});

describe('vercel.json poll previews', () => {
  const rules = (config.rewrites ?? []) as { source: string; destination: string; has?: { value: string }[] }[];
  const page = rules.findIndex((rule) => rule.destination === '/poll.html');

  it("sends only preview fetchers of a poll's link to the function, ahead of poll.html", () => {
    const at = rules.findIndex((rule) => rule.source === '/poll/:id' && rule.destination === '/api/graphql');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(page);
    const fetchers = new RegExp(`^${rules[at]?.has?.[0]?.value ?? '$^'}$`);
    // iMessage says it is both of these.
    expect('Mozilla/5.0 (Macintosh) AppleWebKit/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0').toMatch(
      fetchers,
    );
    expect('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile Safari').not.toMatch(fetchers);
  });

  it("sends a poll's picture to the function", () => {
    expect(rules).toContainEqual({ source: '/api/poll-image/:file', destination: '/api/graphql' });
  });
});

describe('vercel.json functions', () => {
  it('ships the one file the API reads at run time, from the working directory, beside its bundle', () => {
    // _resolvers reads the schema, unnamed by the bundle; rules text is in the
    // database (#384). Approve reads public/words and tesseract's worker and WASM
    // by path, which tracing misses.
    expect(config.functions?.['api/graphql.ts']?.includeFiles).toBe(
      '{api/_schema.graphql,public/words/*,node_modules/tesseract.js/src/**,node_modules/tesseract.js-core/*.wasm}',
    );
  });

  it('gives every API function its own time limit, of at most 300 s', () => {
    // A file whose name starts with `_` is a module, never a function.
    const functions = readdirSync(join(process.cwd(), 'api'))
      .filter((f) => f.endsWith('.ts') && !f.startsWith('_'))
      .map((f) => `api/${f}`);
    expect(functions.length).toBeGreaterThan(0);
    for (const f of functions) {
      const limit = config.functions?.[f]?.maxDuration;
      expect(limit, f).toBeGreaterThan(0);
      expect(limit, f).toBeLessThanOrEqual(300);
    }
  });
});

describe('vercel.json security headers', () => {
  const everywhere = config.headers?.find((rule) => rule.source === '/(.*)')?.headers ?? [];
  const header = (key: string) => everywhere.find((h) => h.key === key)?.value;
  const policy = Object.fromEntries(
    (header('Content-Security-Policy') ?? '')
      .split(';')
      .map((part) => part.trim().split(' '))
      .map(([name, ...sources]) => [name, sources]),
  ) as Record<string, string[] | undefined>;

  it('sends the standard ones on every path', () => {
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=()');
    expect(policy['frame-ancestors']).toEqual(["'none'"]);
  });

  it('runs no script or plugin from anywhere but the site', () => {
    expect(policy['default-src']).toEqual(["'self'"]);
    // WebAssembly is pdf.js's picture decoders; the hash is the one script in the page's head, which asks for
    // the games.
    const inline = /<script data-url[^>]*>([\s\S]*?)<\/script>/.exec(
      readFileSync(join(process.cwd(), 'index.html'), 'utf-8'),
    )![1];
    const hash = `'sha256-${createHash('sha256').update(inline).digest('base64')}'`;
    expect(policy['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'", hash]);
    expect(policy['object-src']).toEqual(["'none'"]);
    expect(policy['base-uri']).toEqual(["'self'"]);
    expect(policy['form-action']).toEqual(["'self'"]);
  });

  it('lets the page reach what it uses, and no other picture host', () => {
    const store = 'https://*.public.blob.vercel-storage.com';
    expect(policy['img-src']).toEqual(["'self'", 'data:', 'blob:', store, 'https://cf.geekdo-images.com']);
    expect(policy['connect-src']).toEqual(["'self'", store, 'https://*.sentry.io', 'https://en.wiktionary.org']);
    // Session replay compresses in a worker it makes from a blob.
    expect(policy['worker-src']).toEqual(["'self'", 'blob:']);
  });
});
