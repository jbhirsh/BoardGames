// @vitest-environment node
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
import {
  API_EXTERNALS,
  lazyUpFront,
  packageOf,
  unexpectedImports,
  unshippedCode,
  type ApiChunk,
} from '../../vite.config.ts';
import { GamesDocument, SessionDocument } from '../gql/graphql';
import { testDb, type TestDb } from './helpers/testDb';

// The bundle Vercel deploys (#379): vite.config.ts's `api` environment,
// built here as `npm run build` builds it, then loaded in a Node process of
// its own and asked over loopback, as the function is. A bundle that builds
// but can't load or answer fails here, not on a deployment.

/**
 * A node_modules/ holding only what the bundle leaves to Node
 * (API_EXTERNALS), as the deployed function's does: a package bundled by
 * mistake that still requires another at run time (a native addon's
 * binary, say) finds nothing here, and fails as it would on Vercel.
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
      // From the checkout, as Vercel runs the function from its root: the
      // schema and the rules text are read from the working directory.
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
    // Spans an integration patching a package as it loads would lose once
    // the package is bundled; the handler sends them before it resolves.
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

  it('loads every chunk beside only API_EXTERNALS, as the first chat or sign-in loads its own', async () => {
    // A request that loads one fails the same way whether its chunk is
    // missing or its call fails after (a chat with no key), so each is
    // imported here directly, in a process of its own.
    const files = chunks
      .filter((chunk) => !chunk.isEntry)
      .map((chunk) => pathToFileURL(join(dir, 'api/_bundle', chunk.fileName)).href);
    const loader = spawn(
      process.execPath,
      ['--input-type=module', '-e', 'for (const file of process.argv.slice(1)) await import(file);', ...files],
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

const chunk = (fileName: string, imports: string[], more: Partial<ApiChunk> = {}): ApiChunk => ({
  fileName,
  isEntry: false,
  imports,
  dynamicImports: [],
  moduleIds: [],
  ...more,
});

describe('unexpectedImports', () => {
  it("passes the bundle's own chunks, Node's built-ins and API_EXTERNALS", () => {
    const entry = chunk('graphql.mjs', ['chunks/a.mjs', 'node:fs', 'fs', ...API_EXTERNALS], {
      dynamicImports: ['chunks/b.mjs'],
    });
    expect(unexpectedImports([entry, chunk('chunks/a.mjs', []), chunk('chunks/b.mjs', ['node:path'])])).toEqual([]);
  });

  it('names each other import once, statically imported or not, so the build can fail on it', () => {
    // Packages that aren't API_EXTERNALS (sharp is: a moved game's box art is cut with it).
    const entry = chunk('graphql.mjs', ['jimp', 'chunks/a.mjs'], { dynamicImports: ['canvas'] });
    expect(unexpectedImports([entry, chunk('chunks/a.mjs', ['jimp'])])).toEqual(['canvas', 'jimp']);
  });
});

describe('lazyUpFront', () => {
  const JOSE = '/app/node_modules/jose/dist/webapi/index.js';
  const CLAUDE = '/app/node_modules/@anthropic-ai/sdk/index.mjs';
  const PASSKEY = '/app/node_modules/@better-auth/passkey/dist/index.mjs';

  it('passes lazy packages that only a dynamic import reaches', () => {
    const entry = chunk('graphql.mjs', ['chunks/a.mjs'], {
      isEntry: true,
      dynamicImports: ['chunks/j.mjs', 'chunks/g.mjs'],
    });
    const auth = chunk('chunks/j.mjs', ['chunks/a.mjs'], { moduleIds: [JOSE] });
    const claude = chunk('chunks/g.mjs', ['chunks/a.mjs'], { moduleIds: [CLAUDE, PASSKEY] });
    expect(lazyUpFront([entry, chunk('chunks/a.mjs', []), auth, claude])).toEqual([]);
  });

  it('names the entry, or any chunk it imports statically, with the lazy packages each holds', () => {
    const entry = chunk('graphql.mjs', ['chunks/a.mjs'], { isEntry: true, moduleIds: [JOSE] });
    const shared = chunk('chunks/a.mjs', ['chunks/b.mjs']);
    const deeper = chunk('chunks/b.mjs', [], { moduleIds: ['/app/src/x.ts', PASSKEY, CLAUDE, `${CLAUDE}?x`] });
    expect(lazyUpFront([entry, shared, deeper])).toEqual([
      'graphql.mjs: jose',
      'chunks/b.mjs: @anthropic-ai/sdk, @better-auth/passkey',
    ]);
  });

  it('names a start chunk importing a lazy package left to Node, which a dynamic import may', () => {
    const entry = chunk('graphql.mjs', ['chunks/a.mjs', 'libsql'], { isEntry: true, dynamicImports: ['sharp'] });
    expect(lazyUpFront([entry, chunk('chunks/a.mjs', [])])).toEqual([]);
    expect(lazyUpFront([entry, chunk('chunks/a.mjs', ['sharp'])])).toEqual(['chunks/a.mjs: sharp']);
  });

  it('passes packages a start needs, such as Sentry itself', () => {
    const entry = chunk('graphql.mjs', [], {
      isEntry: true,
      moduleIds: ['/app/node_modules/@sentry/node/build/esm/index.js'],
    });
    expect(lazyUpFront([entry])).toEqual([]);
  });
});

describe('packageOf', () => {
  it('names the package a module is in, scoped or not, by its last node_modules', () => {
    expect(packageOf('/app/node_modules/zod/v4/index.js')).toBe('zod');
    expect(packageOf('/app/node_modules/@sentry/node/build/esm/index.js')).toBe('@sentry/node');
    expect(packageOf('/app/node_modules/a/node_modules/@b/c/x.js')).toBe('@b/c');
    expect(packageOf('C:\\app\\node_modules\\jose\\x.js')).toBe('jose');
  });

  it("answers undefined for the app's own modules", () => {
    expect(packageOf('/app/api/_api.ts')).toBeUndefined();
  });
});

describe('unshippedCode', () => {
  it("passes requires of Node's built-ins and API_EXTERNALS, and a __dirname a chunk declares or only names", () => {
    const code = `
      const fs = __require("node:fs"), ws = __require$1("bufferutil");
      const __dirname = import.meta.dirname;
      /** e.g. loadFilesSync(path.join(__dirname, './resolvers')) */
      const said = "both '__dirname' and top-level await";
      const named = { __filename: 1 }.__filename;
      export { fs, ws, said, named };
    `;
    expect(unshippedCode(code)).toEqual([]);
  });

  it("names a native addon's usual load: its own folder, and a require of a path it computes", () => {
    const code = `var addon = __require(path.join(__dirname, "build", "Release", "addon.node")); export { addon };`;
    expect(unshippedCode(code)).toEqual(['__dirname', 'a require of a computed path']);
  });

  it('reads the helper call Rolldown 1.x writes, `(__require())("fs")`, by its own argument', () => {
    const ok = `var fs = (/* @__PURE__ */ __require())("node:fs"); export { fs };`;
    expect(unshippedCode(ok)).toEqual([]);
    const computed = `var a = (__require())(path.join("a", "b")); export { a };`;
    expect(unshippedCode(computed)).toEqual(['a require of a computed path']);
    const other = `var a = (__require())("left-pad"); export { a };`;
    expect(unshippedCode(other)).toEqual(['require("left-pad")']);
  });

  it('names a free __filename, and a required package the bundle leaves to a node_modules that ships without it', () => {
    // A package that isn't API_EXTERNALS (sharp is: a moved game's box art is cut with it).
    const code = `export const where = __filename; export const jimp = __require("jimp");`;
    expect(unshippedCode(code)).toEqual(['__filename', 'require("jimp")']);
  });
});
