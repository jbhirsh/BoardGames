// @vitest-environment node
// @own-worker: Sentry starts once a process, and this file reads the spans of the one the bundle starts.
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createBuilder, type Rolldown } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { API_EXTERNALS, lazyUpFront } from '../../vite.config.ts';
import { GamesDocument, SessionDocument } from '../gql/graphql';
import { testDb, type TestDb } from './helpers/testDb';

// The Vercel bundle (#379), built as `npm run build` does, run in its own
// Node over loopback. Load or answer failures fail here, not on deployment.

/**
 * A node_modules/ with only API_EXTERNALS, like the deployed function's.
 * A wrongly bundled package needing another (a native binary) fails as
 * on Vercel.
 */
function externalsOnly(into: string): void {
  for (const name of API_EXTERNALS) {
    const installed = join(process.cwd(), 'node_modules', name);
    // ws's optional ones aren't installed, nor shipped.
    if (!existsSync(installed)) continue;
    mkdirSync(dirname(join(into, name)), { recursive: true });
    symlinkSync(installed, join(into, name), 'dir');
  }
}

// Loads the bundle named by its one argument and serves it on a free port.
const SERVE = `
const { createServer } = await import('node:http');
const { default: handler } = await import(process.argv[1]);
const server = createServer((req, res) => void handler(req, res));
server.listen(0, '127.0.0.1', () => console.log('listening ' + server.address().port));
`;

let dir: string;
let db: TestDb;
let chunks: Rolldown.OutputChunk[];
let child: ChildProcess;
let base: string;
let sentry: Server;
/** Each span's \`sentry.op\` the bundle sent the fake Sentry. */
const sentOps = new Set<string>();

/** One envelope's spans' ops: streamed spans' items, and a transaction's own and its spans'. */
function opsIn(envelope: string): string[] {
  const [, ...lines] = envelope.split('\n');
  const ops: string[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const { type } = JSON.parse(lines[i]) as { type?: string };
    if (type === 'span') {
      const { items } = JSON.parse(lines[i + 1]) as { items: { attributes?: Record<string, { value?: unknown }> }[] };
      for (const item of items) ops.push(String(item.attributes?.['sentry.op']?.value));
    } else if (type === 'transaction') {
      const event = JSON.parse(lines[i + 1]) as { contexts?: { trace?: { op?: string } }; spans?: { op?: string }[] };
      ops.push(String(event.contexts?.trace?.op), ...(event.spans ?? []).map((span) => String(span.op)));
    }
  }
  return ops;
}

/** A Sentry on loopback that keeps what the bundle traced, for its DSN. */
async function fakeSentry(): Promise<string> {
  sentry = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (part: Buffer) => parts.push(part));
    req.on('end', () => {
      const body = Buffer.concat(parts);
      const text = (req.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body).toString('utf8');
      for (const op of opsIn(text)) sentOps.add(op);
      res.writeHead(200).end('{}');
    });
  });
  sentry.listen(0, '127.0.0.1');
  await once(sentry, 'listening');
  return `http://public@127.0.0.1:${(sentry.address() as { port: number }).port}/1`;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'api-bundle-'));
  externalsOnly(join(dir, 'node_modules'));
  // No release, upload or telemetry: no token, and not Sentry's own URL.
  vi.stubEnv('SENTRY_AUTH_TOKEN', '');
  vi.stubEnv('SENTRY_URL', 'http://127.0.0.1:9');
  const outDir = join(dir, 'api/_bundle');
  const builder = await createBuilder({ logLevel: 'warn', environments: { api: { build: { outDir } } } });
  const output = (await builder.build(builder.environments.api)) as Rolldown.RolldownOutput;
  chunks = output.output.filter((file) => file.type === 'chunk');

  db = await testDb();
  const dsn = await fakeSentry();
  child = spawn(
    process.execPath,
    ['--input-type=module', '-e', SERVE, pathToFileURL(join(outDir, 'graphql.mjs')).href],
    {
      // Run from the checkout: schema and rules text are read from the
      // working directory.
      cwd: process.cwd(),
      env: {
        PATH: process.env.PATH,
        TMPDIR: process.env.TMPDIR,
        VERCEL_ENV: 'development',
        DEV_DB_PATH: db.path,
        SENTRY_DSN: dsn,
        // Sign-in's settings, made up: nothing here reaches Google.
        BETTER_AUTH_SECRET: 'a-test-secret-of-at-least-thirty-two-characters',
        GOOGLE_CLIENT_ID: 'test-client',
        OAUTH_PROXY_SECRET: 'a-test-proxy-secret-of-thirty-two-chars',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let stderr = '';
  child.stderr!.on('data', (data: Buffer) => (stderr += data.toString()));
  const exited = once(child, 'exit').then(([code]: unknown[]) => {
    throw new Error(`the bundle exited (${String(code)}) before listening:\n${stderr}`);
  });
  const listening = (async () => {
    for await (const line of createInterface({ input: child.stdout! })) {
      const port = /^listening (\d+)$/.exec(line)?.[1];
      if (port) return `http://127.0.0.1:${port}`;
    }
    throw new Error(`the bundle closed its output before listening:\n${stderr}`);
  })();
  base = await Promise.race([listening, exited]);
}, 60_000);

afterAll(async () => {
  if (child?.exitCode === null && child.signalCode === null) {
    child.kill();
    await once(child, 'exit');
  }
  sentry?.close();
  db?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

const post = (query: string, operationName: string) =>
  fetch(`${base}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, operationName }),
  });

describe('the API bundle', () => {
  it('answers the games query, over GET as the browser sends it', async () => {
    const params = new URLSearchParams({ query: GamesDocument.toString(), operationName: 'Games' });
    const res = await fetch(`${base}/api/graphql?${params}`, { headers: { 'x-graphql-yoga-csrf': '1' } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data?: { games: { wishlist: unknown[] } }; errors?: unknown };
    expect(body.errors).toBeUndefined();
    expect(body.data?.games.wishlist).toEqual([]);
  });

  it('answers the session query, signed out', async () => {
    const res = await post(SessionDocument.toString(), 'Session');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { session: { admin: false } } });
  });

  it("answers sign-in's own route, through Better Auth", async () => {
    const res = await fetch(`${base}/api/auth/ok`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('refuses a POST that is not JSON', async () => {
    const res = await fetch(`${base}/api/graphql`, { method: 'POST', headers: { 'content-type': 'text/plain' } });
    expect(res.status).toBe(415);
  });

  it('traces what it answers, as the unbundled API does: the request, GraphQL, its fields, the database, the phases', async () => {
    // Spans that load-time patching would lose once bundled; the handler
    // sends them before resolving.
    await vi.waitFor(
      () =>
        expect([...sentOps]).toEqual(
          expect.arrayContaining(['http.server', 'graphql', 'graphql.field', 'db.query', 'phase']),
        ),
      // Only ends a hang: it returns as soon as they're in.
      { timeout: 10_000 },
    );
  });

  it("keeps the Anthropic SDK, sign-in, Blob's client and sharp out of what a start loads, behind their import() (the build's own check)", () => {
    const apiChunks = chunks.map((chunk) => ({ ...chunk, moduleIds: Object.keys(chunk.modules) }));
    expect(lazyUpFront(apiChunks)).toEqual([]);
    const held = (pattern: RegExp) =>
      apiChunks.filter((chunk) => chunk.moduleIds.some((id) => pattern.test(id))).map((chunk) => chunk.isEntry);
    // sharp is left to Node: only an import() names it.
    expect(chunks.filter((chunk) => chunk.dynamicImports.includes('sharp'))).not.toEqual([]);
    expect(chunks.filter((chunk) => chunk.imports.includes('sharp'))).toEqual([]);
    for (const lazy of [/[\\/]@anthropic-ai[\\/]sdk[\\/]/, /[\\/]better-auth[\\/]/, /[\\/]@vercel[\\/]blob[\\/]/]) {
      expect(held(lazy), String(lazy)).not.toContain(true);
      expect(held(lazy), String(lazy)).not.toEqual([]);
    }
  });

  // Sign-in's code is the largest part, so it loads in a process of its own.
  const SIGN_IN = /^chunks\/_(?:auth|session)-/;
  it.each<[string, (fileName: string) => boolean]>([
    ["sign-in's chunks", (fileName) => SIGN_IN.test(fileName)],
    ['every other chunk', (fileName) => !SIGN_IN.test(fileName)],
  ])('loads %s beside only API_EXTERNALS, as the first request to need it does', async (_which, mine) => {
    // A missing chunk and a failed call (no key) look alike, so import
    // each directly, in its own process.
    const files = chunks
      .filter((chunk) => !chunk.isEntry && mine(chunk.fileName))
      .map((chunk) => pathToFileURL(join(dir, 'api/_bundle', chunk.fileName)).href);
    expect(files).not.toEqual([]);
    const loader = spawn(
      process.execPath,
      ['--input-type=module', '-e', 'await Promise.all(process.argv.slice(1).map((file) => import(file)));', ...files],
      {
        cwd: process.cwd(),
        env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR },
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );
    let stderr = '';
    loader.stderr!.on('data', (data: Buffer) => (stderr += data.toString()));
    const [code] = (await once(loader, 'exit')) as [number | null];
    expect(stderr).toBe('');
    expect(code).toBe(0);
  });

  it("gives every chunk a debug ID, so Sentry reads each one's stack frames as source", () => {
    expect(chunks.filter((chunk) => !chunk.code.includes('_sentryDebugIds')).map((chunk) => chunk.fileName)).toEqual(
      [],
    );
  });
});
