import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, parseAst, type EnvironmentOptions, type Plugin, type UserConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { servedAt } from './e2e/fixtures/files.ts';
import { parseRange, rangeHeaders } from './src/utils/offline.ts';
import { PDFJS_DECODERS, savedWhen } from './src/utils/precache.ts';

// pdf.js loads its image decoders (JPEG 2000, JBIG2, colour profiles) and the
// standard fonts at run time, by URL, so they can't go through the bundle.
// Serve them at /pdfjs/<dir>/ in dev and copy them into the build.
const PDFJS = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url));
const PDFJS_ASSETS: Record<string, (file: string) => boolean> = {
  // quickjs is pdf.js's sandbox for scripted forms, which rulebooks don't use.
  wasm: (file) => !file.startsWith('quickjs'),
  standard_fonts: () => true,
  // The colour profile for CMYK images (8 KB), which pdf.js's worker reads
  // itself (useWorkerFetch, src/pdfjs/documents.ts).
  iccs: (file) => file.endsWith('.icc'),
};

function pdfjsAssets(): Plugin {
  const files = () =>
    Object.entries(PDFJS_ASSETS).flatMap(([dir, keep]) =>
      readdirSync(join(PDFJS, dir))
        .filter(keep)
        .map((file) => `${dir}/${file}`),
    );
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\//, '');
        if (!files().includes(path)) return next();
        res.setHeader('Content-Type', extname(path) === '.wasm' ? 'application/wasm' : 'application/octet-stream');
        res.end(readFileSync(join(PDFJS, path)));
      });
    },
    generateBundle() {
      for (const path of files()) {
        this.emitFile({ type: 'asset', fileName: `pdfjs/${path}`, source: readFileSync(join(PDFJS, path)) });
      }
    },
  };
}

/**
 * The e2e suite's stand-ins for the files in Vercel Blob (#384), at the
 * store's own paths, `vite preview` only: a rulebook with byte ranges, as the
 * store serves it (the reader fetches the pages it shows), and box art.
 * e2e/fixtures/files.ts says what they are. Nothing here is in the build.
 */
function e2eFiles(): Plugin {
  return {
    name: 'e2e-files',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        void servedAt(new URL(req.url ?? '/', 'http://localhost').pathname).then(
          (file) => {
            if (!file) return next();
            const size = file.bytes.length;
            const range = parseRange(req.headers.range ?? null, size);
            if (range === 'unsatisfiable') {
              res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
              return;
            }
            const body = range ? file.bytes.subarray(range.start, range.end + 1) : file.bytes;
            res.writeHead(
              range ? 206 : 200,
              range
                ? rangeHeaders(range, size, file.type)
                : { 'Content-Type': file.type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' },
            );
            res.end(req.method === 'HEAD' ? undefined : body);
          },
          (error: unknown) => next(error),
        );
      });
    },
  };
}

// public/ files saved at install, beside the build's own: the word
// checker's lists, the favicons and the manifest (the
// home-screen icons are copied on install). Rulebooks and box art are in
// Vercel Blob (#384), not here, and are saved by the worker from what the
// games answer names (src/sw/sw.ts): the art once the answer is saved, a
// small rulebook when it is first opened, any from the rules page's Save for
// offline button.
const PRECACHE_PUBLIC: Record<string, (file: string) => boolean> = {
  '': (file) => /^(favicon-|apple-touch-icon).*\.png$|\.webmanifest$/.test(file),
  words: (file) => file.endsWith('.txt'),
};

// Session replay's chunk (src/instrument.ts, itself fetched once the page is
// up, fetches it after an error), left out of the precache so an install
// doesn't fetch what most visits never run. Once fetched, the service worker
// keeps it like any later chunk; offline it fails to load, and replay could
// not upload then anyway. The rest of Sentry's SDK is saved at install like
// any chunk; that it stays out of the entry is checked below.
const NOT_PRECACHED = [fileURLToPath(new URL('./src/sentryReplay.ts', import.meta.url))];
const PDFJS_CODE = /[\\/]node_modules[\\/]pdfjs-dist[\\/]/;
const SENTRY_CODE = /[\\/]node_modules[\\/](@sentry|@sentry-internal)[\\/]/;
const REPLAY_CODE =
  /[\\/]node_modules[\\/](@sentry[\\/]replay|@sentry-internal[\\/]replay|@sentry-internal[\\/]rrweb|rrweb)[\\/-]/;

/**
 * The chunks loading `roots` loads: each of them and every chunk they import
 * statically, transitively. `importsOf` gives a chunk's static imports, or
 * undefined for a name that is no chunk.
 */
function loadedWith(roots: string[], importsOf: (name: string) => string[] | undefined): Set<string> {
  const loaded = new Set<string>();
  const visit = (name: string) => {
    const imports = importsOf(name);
    if (!imports || loaded.has(name)) return;
    loaded.add(name);
    imports.forEach(visit);
  };
  roots.forEach(visit);
  return loaded;
}

// The service worker (src/sw/sw.ts), bundled to /sw.js with the files it
// saves at install, the rulebook reader's files it saves with the first
// rulebook (src/utils/precache.ts sorts them), a version naming that saved
// copy (a hash of index.html and every one of them, so a build that changes
// none keeps it).
function serviceWorker(): Plugin {
  let publicDir = '';
  const hashOf = (...parts: (string | Uint8Array)[]) => {
    const hash = createHash('sha256');
    for (const part of parts) hash.update(part);
    return hash.digest('hex').slice(0, 12);
  };
  return {
    name: 'service-worker',
    apply: 'build',
    // After vite emits index.html, which the version covers.
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    buildStart() {
      this.emitFile({
        type: 'chunk',
        id: fileURLToPath(new URL('./src/sw/sw.ts', import.meta.url)),
        fileName: 'sw.js',
      });
    },
    generateBundle(_, bundle) {
      const sw = bundle['sw.js'];
      const html = bundle['index.html'];
      if (sw?.type !== 'chunk' || html?.type !== 'asset')
        throw new Error('service worker or index.html missing from the build');
      // A classic worker can't import: code shared with the app would be split
      // into a chunk sw.js imports, and registration would fail.
      if (sw.imports.length || sw.dynamicImports.length) throw new Error('sw.js must not share code with the app');
      // Each must build to a chunk of its own: one folded into the main
      // bundle (a static import of it, say) would be downloaded on every visit.
      const lazy = Object.values(bundle).map((file) => file.type === 'chunk' && file.facadeModuleId);
      const inlined = NOT_PRECACHED.filter((id) => !lazy.includes(id));
      if (inlined.length) throw new Error(`not split into a chunk of its own: ${inlined.join(', ')}`);
      // And replay's code (rrweb with it) must be in that chunk alone, not in
      // the entry or a chunk shared with it: something else reaching for it
      // statically (Sentry.getReplay, say) would pull all of it back in.
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type !== 'chunk' || (file.facadeModuleId && NOT_PRECACHED.includes(file.facadeModuleId))) continue;
        const leaked = Object.entries(file.modules)
          .filter(([id, module]) => REPLAY_CODE.test(id) && module.renderedLength > 0)
          .map(([id]) => id);
        if (leaked.length) throw new Error(`session replay's code is in ${name}: ${leaked.join(', ')}`);
      }
      // Nor is any of Sentry in what every visit downloads, the entry and the
      // chunks it imports: src/client/sentry.ts fetches it once the page is up.
      const entries = Object.entries(bundle)
        .filter(([name, file]) => file.type === 'chunk' && file.isEntry && name !== 'sw.js')
        .map(([name]) => name);
      const upFront = loadedWith(entries, (name) => {
        const file = bundle[name];
        return file?.type === 'chunk' ? file.imports : undefined;
      });
      for (const name of upFront) {
        const file = bundle[name];
        if (file.type !== 'chunk') continue;
        const sentry = Object.entries(file.modules)
          .filter(([id, module]) => SENTRY_CODE.test(id) && module.renderedLength > 0)
          .map(([id]) => id);
        if (sentry.length)
          throw new Error(`Sentry's SDK is in ${name}, which every visit downloads: ${sentry.slice(0, 3).join(', ')}`);
        // Nor pdf.js (#689): the rulebook reader and the owner's sheets load it when opened.
        if (Object.entries(file.modules).some(([id, module]) => PDFJS_CODE.test(id) && module.renderedLength > 0))
          throw new Error(`pdf.js is in ${name}, which every visit downloads: something imports it statically`);
      }
      const files = new Map<string, string | Uint8Array>();
      const reader = new Map<string, string | Uint8Array>();
      for (const [name, file] of Object.entries(bundle)) {
        // poll.html is only what a link preview reads: the worker needs no copy of it (a poll opens on the app's own shell offline).
        if (name === 'sw.js' || name === 'index.html' || name === 'poll.html' || name.endsWith('.map')) continue;
        if (file.type === 'chunk' && file.facadeModuleId && NOT_PRECACHED.includes(file.facadeModuleId)) continue;
        const body = file.type === 'chunk' ? file.code : file.source;
        const when = savedWhen(name, file.type);
        if (when === 'install') files.set(`/${name}`, body);
        else if (when === 'reader') reader.set(`/${name}`, body);
      }
      // pdf.js's worker and each decoder, so a renamed one fails the build
      // rather than a rulebook offline.
      if (reader.size !== PDFJS_DECODERS.length + 1) {
        throw new Error(
          `expected pdf.js's worker and ${PDFJS_DECODERS.join(', ')} for the reader, found ${[...reader.keys()].join(', ')}`,
        );
      }
      for (const [dir, keep] of Object.entries(PRECACHE_PUBLIC)) {
        for (const file of readdirSync(join(publicDir, dir)).filter(keep)) {
          files.set(`/${dir ? `${dir}/` : ''}${file}`, readFileSync(join(publicDir, dir, file)));
        }
      }
      const paths = [...files.keys()].sort();
      const readerPaths = [...reader.keys()].sort();
      const saved = new Map([...files, ...reader]);
      const version = hashOf(html.source, ...[...saved.keys()].sort().flatMap((path) => [path, saved.get(path)!]));
      sw.code = `const __PRECACHE__=${JSON.stringify(paths)},__READER__=${JSON.stringify(readerPaths)},__SW_VERSION__=${JSON.stringify(version)};${sw.code}`;
    },
  };
}

// The API (#379): api/_api.ts and its packages bundled for Node, as ESM,
// into api/_bundle/, which api/graphql.ts, the function Vercel deploys,
// re-exports. Node then loads about 20 chunks rather than some 2,300 modules
// one at a time, the cold start's long pole. Code splitting keeps a dynamic import() its own chunk, loaded
// only when it runs: the Anthropic SDK and Better Auth stay out of a start
// that doesn't need them (LAZY_PACKAGES).
const API_ENTRY = fileURLToPath(new URL('./api/_api.ts', import.meta.url));
const API_OUT = fileURLToPath(new URL('./api/_bundle/', import.meta.url));
// Committed beside the bundle, so api/graphql.ts type-checks without a build.
const API_TYPES = 'graphql.d.mts';

// What the bundle leaves to Node, which Vercel's tracing ships beside it:
// native addons (libsql's, loaded by a computed require, and sharp's, the
// image library a moved game's box art is cut with), the scan reader
// (api/_lib/ocrPdf.ts: tesseract.js, with worker scripts and WebAssembly it
// loads by path, and the native canvas unpdf draws the pages with) and the optional
// requires inside `ws`, which stay unresolved when they aren't installed, as
// they aren't. Anything else left out, but Node's built-ins, fails the build
// (apiExternals).
export const API_EXTERNALS = ['libsql', 'sharp', 'tesseract.js', '@napi-rs/canvas', 'bufferutil', 'utf-8-validate'];

/** A chunk of the API's bundle, as far as its checks read it. */
export interface ApiChunk {
  fileName: string;
  isEntry: boolean;
  imports: string[];
  dynamicImports: string[];
  moduleIds: string[];
}

/** The bundle's imports that are neither its own chunks, Node's built-ins nor API_EXTERNALS. */
export function unexpectedImports(chunks: ApiChunk[]): string[] {
  const own = new Set(chunks.map((chunk) => chunk.fileName));
  const left = chunks
    .flatMap((chunk) => [...chunk.imports, ...chunk.dynamicImports])
    .filter((id) => !own.has(id) && !isBuiltin(id) && !API_EXTERNALS.includes(id));
  return [...new Set(left)].sort();
}

// The packages a start must not load, each behind an import() of its own:
// the Anthropic SDK and what it alone uses (loadClaude,
// api/_lib/rulesAssistant.ts), which only a chat needs; and Better Auth with what it alone uses (api/_session.ts),
// which only sign-in and a signed-in request need (#385). Together they
// were over 40% of the code a cold start compiled. Then Blob's client and
// the undici it brings, and sharp, a native library left to Node
// (`boxArtDeps` in api/_api.ts), which only a move of a game with no box art
// needs. `ws` isn't here, as libsql's client needs it
// at start too. A name ending `/*` is a scope.
const LAZY_PACKAGES = [
  '@anthropic-ai/sdk',
  'standardwebhooks',
  '@stablelib/base64',
  'fast-sha256',
  'better-auth',
  '@better-auth/*',
  'better-call',
  '@simplewebauthn/*',
  '@peculiar/*',
  'asn1js',
  'kysely',
  'jose',
  'tsyringe',
  'reflect-metadata',
  '@noble/*',
  '@hexagon/base64',
  '@levischuck/tiny-cbor',
  '@vercel/blob',
  'undici',
  'async-retry',
  'sharp',
];

/** The package a module's path is in (its last node_modules/), or undefined for the app's own. */
export function packageOf(id: string): string | undefined {
  const parts = id.split(/[\\/]node_modules[\\/]/);
  if (parts.length < 2) return undefined;
  const [first, second] = parts[parts.length - 1]!.split(/[\\/]/);
  return first!.startsWith('@') ? `${first}/${second}` : first;
}

const isLazy = (name: string) =>
  LAZY_PACKAGES.some((lazy) => (lazy.endsWith('/*') ? name.startsWith(lazy.slice(0, -1)) : name === lazy));

/**
 * The chunks every start loads (each entry and what it imports statically)
 * that hold a package of LAZY_PACKAGES, or import one left to Node
 * (API_EXTERNALS' sharp), each as `chunk: packages`: those
 * must stay behind their import(), or every start compiles them,
 * development's and the tests' too. A static import of one, or a
 * single-file bundle, would hoist it.
 */
export function lazyUpFront(chunks: ApiChunk[]): string[] {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const entries = chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName);
  const upFront = loadedWith(entries, (name) => byName.get(name)?.imports);
  return [...upFront].flatMap((name) => {
    const held = new Set(
      byName
        .get(name)!
        .moduleIds.map(packageOf)
        .concat(byName.get(name)!.imports)
        .filter((p) => p !== undefined && isLazy(p)),
    );
    return held.size ? [`${name}: ${[...held].sort().join(', ')}`] : [];
  });
}

// What a CommonJS package bundled into ESM does to find a file of its own,
// a native addon's binary above all: `__dirname` and `__filename`, which an
// ES module has no binding for, and a require of a path it computes, which
// tracing can't follow. Read from the chunk's syntax tree, so a comment or a
// string that names them (an example in a JSDoc, say) isn't one.
const FILE_PATHS = ['__dirname', '__filename'];
const REQUIRE = /^__require(\$\d+)?$/;

type SyntaxNode = Record<string, unknown>;
const isNode = (value: unknown): value is SyntaxNode =>
  typeof value === 'object' && value !== null && typeof (value as SyntaxNode).type === 'string';

/**
 * What in a chunk's code would load nothing once deployed: a free
 * `__dirname` or `__filename` (one the chunk never declares), a require
 * whose argument isn't a string literal, and a required name that is neither
 * Node's built-in nor in API_EXTERNALS (anything else bundled was resolved
 * at build time and became an import).
 */
export function unshippedCode(code: string): string[] {
  const found = new Set<string>();
  const used = new Set<string>();
  const declared = new Set<string>();
  const visit = (node: SyntaxNode, parent: SyntaxNode | undefined, key: string): void => {
    if (node.type === 'Identifier' && FILE_PATHS.includes(node.name as string)) {
      const name = node.name as string;
      const declares =
        (parent?.type === 'VariableDeclarator' && key === 'id') ||
        (/Function/.test(`${parent?.type}`) && key === 'params');
      const named =
        (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
        (parent?.type === 'Property' && key === 'key' && !parent.computed);
      if (declares) declared.add(name);
      else if (!named) used.add(name);
    }
    // Rolldown 1.3.5 and later write `__require()("fs")`: the helper, called
    // bare, returns `require`, and the outer call's argument is the path.
    const isBareHelper = (call: unknown): boolean =>
      isNode(call) &&
      call.type === 'CallExpression' &&
      isNode(call.callee) &&
      REQUIRE.test(`${call.callee.name}`) &&
      (call.arguments as unknown[]).length === 0;
    const callee = node.callee;
    if (node.type === 'CallExpression' && isBareHelper(callee)) {
      const [argument] = node.arguments as unknown[];
      const literal = isNode(argument) && argument.type === 'Literal' ? argument.value : undefined;
      if (typeof literal !== 'string') found.add('a require of a computed path');
      else if (!isBuiltin(literal) && !API_EXTERNALS.includes(literal)) found.add(`require("${literal}")`);
    } else if (
      node.type === 'CallExpression' &&
      !isBareHelper(node) &&
      isNode(callee) &&
      REQUIRE.test(`${callee.name}`)
    ) {
      const [argument] = node.arguments as unknown[];
      const literal = isNode(argument) && argument.type === 'Literal' ? argument.value : undefined;
      if (typeof literal !== 'string') found.add('a require of a computed path');
      else if (!isBuiltin(literal) && !API_EXTERNALS.includes(literal)) found.add(`require("${literal}")`);
    }
    for (const [childKey, child] of Object.entries(node)) {
      for (const item of Array.isArray(child) ? (child as unknown[]) : [child]) {
        if (isNode(item)) visit(item, node, childKey);
      }
    }
  };
  visit(parseAst(code) as unknown as SyntaxNode, undefined, '');
  for (const name of used) if (!declared.has(name)) found.add(name);
  return [...found].sort();
}

/**
 * The API environment's own steps: it empties api/_bundle/ but for the
 * committed types (Vite's emptyOutDir would take them too), and fails the
 * build, so a new native or dynamic dependency fails it rather than the
 * deployed function, on:
 * - an import left to Node that is neither a built-in nor in API_EXTERNALS
 *   (unexpectedImports);
 * - in any chunk's code, a free `__dirname` or `__filename`, a require of a
 *   computed path, or a require of anything but a built-in or
 *   API_EXTERNALS (unshippedCode);
 * - a package of LAZY_PACKAGES in a chunk every start loads (lazyUpFront).
 */
function apiBundle(): Plugin {
  return {
    name: 'api-bundle',
    buildStart() {
      const outDir = this.environment.config.build.outDir;
      if (!existsSync(outDir)) return;
      for (const name of readdirSync(outDir)) {
        if (name !== API_TYPES) rmSync(join(outDir, name), { recursive: true, force: true });
      }
    },
    generateBundle(_, bundle) {
      const chunks = Object.values(bundle)
        .filter((file) => file.type === 'chunk')
        .map((chunk) => ({
          ...chunk,
          moduleIds: Object.entries(chunk.modules)
            .filter(([, module]) => module.renderedLength > 0)
            .map(([id]) => id),
        }));
      const left = unexpectedImports(chunks);
      if (left.length) {
        throw new Error(`the API bundle leaves these to Node, which aren't in API_EXTERNALS: ${left.join(', ')}`);
      }
      const unshipped = chunks.flatMap((chunk) =>
        unshippedCode(chunk.code).map((what) => `${what} in ${chunk.fileName}`),
      );
      if (unshipped.length) {
        throw new Error(`the API bundle has code that would load nothing once deployed: ${unshipped.join('; ')}`);
      }
      const hoisted = lazyUpFront(chunks);
      if (hoisted.length) {
        throw new Error(`every start would load what only some requests need (LAZY_PACKAGES): ${hoisted.join('; ')}`);
      }
    },
  };
}

/**
 * Plugins for one environment alone: the browser's, or the API's. The
 * others get none of their build hooks. applyToEnvironment doesn't scope a
 * plugin's `config` hooks, which shape every environment's config (React's
 * `onwarn`, say, reaches the API's build too).
 */
const onlyIn = (name: 'client' | 'api', plugins: Array<Plugin | Plugin[]>): Plugin[] =>
  plugins.flat().map((plugin) => ({ ...plugin, applyToEnvironment: (environment) => environment.name === name }));

// Sentry's build plugin, one for each environment: a debug ID in every
// chunk, and each one's maps uploaded to the one release. Each deletes only
// its own maps.
const SENTRY_BUILD = {
  org: 'solo-23',
  project: 'game_room',
  // No usage reports to Sentry: once an environment, and from the tests that
  // build.
  telemetry: false,
  // Off for the cold-start bench's offline build (scripts/bench-cold.ts): no
  // upload, release or telemetry, whatever token it finds.
  disable: process.env.SENTRY_BUILD_PLUGIN === 'off',
};

// The API, into api/_bundle/ (API_ENTRY above), built with the app by
// `vite build --app` (npm run build) and only when building: Vitest creates
// every environment the config names, and this one's noExternal would
// change how its tests load packages.
const API_ENVIRONMENT: EnvironmentOptions = {
  consumer: 'server',
  // Every package goes into the bundle but API_EXTERNALS.
  resolve: { noExternal: true },
  build: {
    outDir: API_OUT,
    // apiBundle empties it, keeping the committed types.
    emptyOutDir: false,
    copyPublicDir: false,
    target: 'node24',
    // Off: with sign-in and the chat's AI client split off, minifying (names kept) saved
    // only about 25 ms of a 230 ms load (#385), and it renames `__require`,
    // the helper unshippedCode finds a computed require by, so that check
    // would pass what it exists to catch.
    minify: false,
    rollupOptions: {
      input: { graphql: API_ENTRY },
      external: API_EXTERNALS,
      output: {
        format: 'es',
        entryFileNames: '[name].mjs',
        chunkFileNames: 'chunks/[name]-[hash].mjs',
      },
    },
  },
};

// https://vite.dev/config/
const config: UserConfig = {
  // The browser's, here for every environment, as Vitest reads only these:
  // the API names none, so none reaches its bundle.
  define: {
    // Vercel's environment (production, preview or development), for
    // Sentry's `environment` (src/instrument.ts); null outside Vercel.
    __VERCEL_ENV__: JSON.stringify(process.env.VERCEL_ENV ?? null),
  },
  // The browser app is the `client` environment, into dist/ (build below).
  build: {
    // Maps for Sentry's upload, without a sourceMappingURL comment pointing a
    // browser at them; the Sentry plugin deletes them after the upload (below)
    // so none are served.
    sourcemap: 'hidden',
  },
  // pdf.js's worker (src/pdfjs/worker.ts) is an ES module.
  worker: {
    format: 'es',
  },
  // The rulebook reader relies on byte ranges to fetch only the pages it
  // shows, which Vercel Blob serves (#384). The preview server serves ranges
  // but doesn't say so; say it, so e2e runs match production. The e2e files
  // (fixtures/) are served by the plugin below.
  preview: {
    headers: { 'Accept-Ranges': 'bytes' },
  },
  plugins: [
    ...onlyIn('client', [
      react(),
      // The styles: utility classes in the components, built from src/index.css.
      tailwindcss(),
      pdfjsAssets(),
      e2eFiles(),
      serviceWorker(),
      sentryVitePlugin({
        ...SENTRY_BUILD,
        // Runs whether or not there was an upload (no SENTRY_AUTH_TOKEN), so a
        // build never ships its maps.
        sourcemaps: {
          filesToDeleteAfterUpload: ['./dist/**/*.map'],
        },
      }),
    ]),
    // The API's maps stay on disk, as tracing ships none of them.
    ...onlyIn('api', [apiBundle(), sentryVitePlugin(SENTRY_BUILD)]),
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
    // The default 5 s is tight for the tests that render the whole app or a
    // full list under coverage: on a busy machine they take 6 to 14 s, and
    // would fail locally while passing in CI. A hang still fails.
    testTimeout: 15_000,
    // e2e/ holds the Playwright suite (`npm run test:e2e`), which drives a
    // real browser; its *.spec.ts files are not Vitest tests.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    // The passkey plugin goes through Vite rather than Node, so that the
    // sign-in tests' mock of the WebAuthn checks it imports
    // (@simplewebauthn/server, in authServer.test.ts) reaches it.
    server: { deps: { inline: ['@better-auth/passkey'] } },
    // graphql's package picks a development build for Vite's resolver but
    // its production one for Node, which loads GraphQL Yoga in tests; two
    // copies would answer `instanceof GraphQLError` differently, so the
    // API's code gets the one Node (and Vercel) loads.
    alias: [
      { find: /^graphql$/, replacement: fileURLToPath(new URL('./node_modules/graphql/index.mjs', import.meta.url)) },
    ],
    coverage: {
      // vitest's defaults plus Cobertura, which ci.yml uploads to GitHub for
      // the code coverage rule on main.
      reporter: ['text', 'html', 'clover', 'json', 'cobertura'],
      // Every source file counts, not only those a test happens to import, so a
      // file with no tests fails the gate rather than going unmeasured.
      include: [
        'src/**/*.{ts,tsx}',
        'api/**/*.ts',
        'scripts/**/*.{ts,mjs}',
        'eval/**/*.ts',
        '.github/scripts/**/*.mjs',
      ],
      // The tests' own helpers aren't source; src/gql is generated (npm run
      // codegen), its documents tested through their callers; api/graphql.ts
      // only re-exports the API (api/_api.ts), which the tests import.
      exclude: ['src/__tests__/**', 'src/gql/**', 'api/graphql.ts'],
      thresholds: {
        perFile: true,
        lines: 80,
      },
    },
  },
};

// The workers vitest forks inherit this: each loads jsdom afresh, and a shared compile cache is about 19 s of a
// 2 minute run. Under node_modules, so it is cleared with it and never committed.
process.env.NODE_COMPILE_CACHE ??= fileURLToPath(new URL('./node_modules/.cache/node-compile', import.meta.url));

export default defineConfig(({ command }) =>
  command === 'build'
    ? {
        ...config,
        environments: {
          // Two pages for the app's build alone (the API's has its own entry): the app's, and
          // poll.html, the same app under the title a poll's link preview shows ("Game Room
          // Poll", vercel.json's rewrite of /poll/:id). Both load one entry, which two pages
          // name after its module (main-<hash>.js) rather than index.html's, so the entry is
          // named index-<hash>.js again: the name the e2e specs (not-found, offline) find the
          // app's code by.
          client: {
            build: {
              rollupOptions: {
                input: { main: 'index.html', poll: 'poll.html' },
                output: {
                  chunkFileNames: (chunk) =>
                    chunk.name === 'main' ? 'assets/index-[hash].js' : 'assets/[name]-[hash].js',
                },
              },
            },
          },
          api: API_ENVIRONMENT,
        },
      }
    : config,
);
