// @vitest-environment node
import { describe, it, expect } from 'vitest';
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
    // index.html and sw.js keep their names across deploys, so any cache
    // rule reaching them could hold a visitor on an old build.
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

  it('asks search engines not to index a poll, whose address is its capability', () => {
    const rule = config.headers?.find((r) => r.headers.some((h) => h.key === 'X-Robots-Tag'));
    expect(rule?.headers).toEqual([{ key: 'X-Robots-Tag', value: 'noindex' }]);
    const source = new RegExp(`^${rule?.source ?? '$^'}$`);
    expect('/poll/0123456789abcdef').toMatch(source);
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

describe('vercel.json functions', () => {
  it('ships the one file the API reads at run time, from the working directory, beside its bundle', () => {
    // api/_resolvers/index.ts reads the schema, which the bundle in
    // api/_bundle/ doesn't name itself; the rules text is in the database
    // (#384), not on disk. Approve's rulebook indexing reads the word lists
    // (public/words) the same way, and reads a scan with tesseract.js, whose
    // worker script and WebAssembly it loads by path, which tracing doesn't follow.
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
