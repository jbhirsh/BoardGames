import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, parseSync, type EnvironmentOptions, type Plugin, type UserConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { must, present } from './shared/must.ts';
import { bundleBudget } from './scripts/bundle-budget.ts';
import { sharedWorkerFiles } from './scripts/shared-workers.ts';
import { devApi } from './scripts/dev-api.ts';
import { servedAt } from './e2e/fixtures/files.ts';
import { parseRange, rangeHeaders } from './src/utils/offline.ts';
import { PDFJS_DECODERS, savedWhen } from './src/utils/precache.ts';
import { queryUrl } from './src/utils/queryUrl.ts';
import { GamesDocument } from './src/gql/graphql.ts';

// pdf.js loads decoders and fonts by URL, unbundled: serve at /pdfjs/<dir>/ in dev, copy into the
// build.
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
        const path = decodeURIComponent(must((req.url ?? '').split('?')[0], 'path')).replace(/^\//, '');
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
 * e2e stand-ins for Blob files (#384) at store paths, `vite preview` only: ranged rulebooks and box
 * art (e2e/fixtures/files.ts). Not built.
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

// public/ files saved at install: word lists, favicons, manifest. Blob rulebooks and art (#384) are
// saved by the worker (src/sw/sw.ts) as needed.
const PRECACHE_PUBLIC: Record<string, (file: string) => boolean> = {
  '': (file) => /^(favicon-|apple-touch-icon).*\.png$|\.webmanifest$/.test(file),
  words: (file) => file.endsWith('.txt'),
};

// What no visitor's first load needs: the owner's screens, and the chat's text formatter.
const ON_DEMAND_CODE = /src\/components\/(AdminPanel|LogPlaySheet|PlayGamePicker)\.tsx|node_modules\/react-markdown\//;

// Replay's chunk skips precache, as most visits never run it; once fetched it's kept. Offline it
// couldn't upload anyway. The rest of Sentry precaches, outside the entry (checked below).
const NOT_PRECACHED = [fileURLToPath(new URL('./src/sentryReplay.ts', import.meta.url))];
const PDFJS_CODE = /[\\/]node_modules[\\/]pdfjs-dist[\\/]/;
const RULES_MODULE = /[\\/]src[\\/]components[\\/]RulesPage\.tsx$/;
const MAIN_MODULE = /[\\/]src[\\/]main\.tsx$/;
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

/** Fills the attributes of the script in the page's head that asks for the games before the app's code. */
function earlyGames(): Plugin {
  let dsn = '';
  return {
    name: 'early-games',
    configResolved(config) {
      dsn = String(config.env['VITE_SENTRY_DSN'] ?? '');
    },
    transformIndexHtml(html) {
      const key = URL.canParse(dsn) ? new URL(dsn).username : '';
      const values: Record<string, string> = {
        // Safe in a quoted attribute as it is. URLSearchParams encodes quotes, and HTML reads an `&` before
        // `name=` as itself (earlyGames.test.ts).
        GAMES_URL: queryUrl(GamesDocument),
        SENTRY_KEY: key,
        SENTRY_ENV: process.env.VERCEL_ENV ?? '',
      };
      return html.replace(/%(GAMES_URL|SENTRY_KEY|SENTRY_ENV)%/g, (_, name: string) => present(values[name]));
    },
  };
}

/**
 * Has `vite preview` send vercel.json's headers for every path, to a request with the e2e tests' `site-headers`
 * cookie (playwright.config.ts).
 */
function siteHeaders(): Plugin {
  const { headers } = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  const everywhere = present(headers.find((rule) => rule.source === '/(.*)'));
  return {
    name: 'site-headers',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (/(^|; )site-headers=1(;|$)/.test(req.headers.cookie ?? '')) {
          for (const { key, value } of everywhere.headers) res.setHeader(key, value);
        }
        next();
      });
    },
  };
}

/** The build's output, as a plugin's generateBundle is given it. */
type Bundle = Parameters<Extract<NonNullable<Plugin['generateBundle']>, (...args: never[]) => unknown>>[1];

/** The ids matching `code` that `chunk` holds some of. */
const held = (chunk: { modules: Record<string, { renderedLength: number }> }, code: RegExp): string[] =>
  Object.entries(chunk.modules)
    .filter(([id, module]) => code.test(id) && module.renderedLength > 0)
    .map(([id]) => id);

/** The chunks holding a module that matches `id`. */
const chunksWith = (bundle: Bundle, id: RegExp): string[] =>
  Object.entries(bundle)
    .filter(([, file]) => file.type === 'chunk' && Object.keys(file.modules).some((module) => id.test(module)))
    .map(([name]) => name);

/** The chunks `names` load with them. */
const withImports = (bundle: Bundle, names: string[]) =>
  loadedWith(names, (name) => {
    const file = bundle[name];
    return file?.type === 'chunk' ? file.imports : undefined;
  });

/** Each module of NOT_PRECACHED has a chunk of its own, and replay's code stays in it. */
function checkSplit(bundle: Bundle): void {
  // Each must get its own chunk; folded into main, it'd download every visit.
  const lazy = Object.values(bundle).map((file) => file.type === 'chunk' && file.facadeModuleId);
  const inlined = NOT_PRECACHED.filter((id) => !lazy.includes(id));
  if (inlined.length) throw new Error(`not split into a chunk of its own: ${inlined.join(', ')}`);
  // Replay (with rrweb) must stay only in that chunk; a static reference (e.g.
  // Sentry.getReplay) would pull it all back.
  for (const [name, file] of Object.entries(bundle)) {
    if (file.type !== 'chunk' || (file.facadeModuleId && NOT_PRECACHED.includes(file.facadeModuleId))) continue;
    const leaked = held(file, REPLAY_CODE);
    if (leaked.length) throw new Error(`session replay's code is in ${name}: ${leaked.join(', ')}`);
  }
}

/** What a visit downloads at once, and what the rules page adds, hold nothing that loads later. */
function checkFirstLoad(bundle: Bundle): void {
  // No Sentry in the entry and its imports: client/sentry.ts fetches it later.
  // Found by the module, not `isEntry`: index.html and poll.html share main.tsx, so no chunk of it is an entry.
  const entries = chunksWith(bundle, MAIN_MODULE);
  if (!entries.length) throw new Error('no chunk holds src/main.tsx, so nothing checks what every visit downloads');
  for (const name of withImports(bundle, entries)) {
    const file = must(bundle[name], `chunk ${name}`);
    if (file.type !== 'chunk') continue;
    const sentry = held(file, SENTRY_CODE);
    if (sentry.length)
      throw new Error(`Sentry's SDK is in ${name}, which every visit downloads: ${sentry.slice(0, 3).join(', ')}`);
    // Nor pdf.js (#689): the rulebook reader and the owner's sheets load it when opened.
    if (held(file, PDFJS_CODE).length)
      throw new Error(`pdf.js is in ${name}, which every visit downloads: something imports it statically`);
  }
  // The owner's screens and the chat's formatter load when first shown, not with a page.
  const rulesPage = chunksWith(bundle, RULES_MODULE);
  if (!rulesPage.length) throw new Error('no chunk holds RulesPage.tsx, so what it loads goes unchecked');
  for (const name of withImports(bundle, [...entries, ...rulesPage])) {
    const file = bundle[name];
    if (file?.type !== 'chunk') continue;
    const early = held(file, ON_DEMAND_CODE);
    if (early.length) throw new Error(`${early.join(', ')} is in ${name}, loaded before it is used: import it lazily`);
  }
}

/** The built files to save on install, and those of the rulebook reader. */
function builtFiles(bundle: Bundle) {
  const files = new Map<string, string | Uint8Array>();
  const reader = new Map<string, string | Uint8Array>();
  for (const [name, file] of Object.entries(bundle)) {
    // poll.html is only for link previews; offline polls open on the app shell.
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
  return { files, reader };
}

/** Adds the files of public/ that are saved on install. */
function addPublicFiles(files: Map<string, string | Uint8Array>, publicDir: string): void {
  for (const [dir, keep] of Object.entries(PRECACHE_PUBLIC)) {
    for (const file of readdirSync(join(publicDir, dir)).filter(keep)) {
      files.set(`/${dir ? `${dir}/` : ''}${file}`, readFileSync(join(publicDir, dir, file)));
    }
  }
}

// src/sw/sw.ts bundled to /sw.js with install files and reader files (utils/precache.ts), versioned
// by a hash of index.html and them.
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
      // A classic worker can't import: shared code would split into a chunk and break registration.
      if (sw.imports.length || sw.dynamicImports.length) throw new Error('sw.js must not share code with the app');
      checkSplit(bundle);
      checkFirstLoad(bundle);
      const { files, reader } = builtFiles(bundle);
      addPublicFiles(files, publicDir);
      const paths = [...files.keys()].sort();
      const readerPaths = [...reader.keys()].sort();
      const saved = new Map([...files, ...reader]);
      const version = hashOf(
        html.source,
        ...[...saved.keys()].sort().flatMap((path) => [path, present(saved.get(path))]),
      );
      sw.code = `const __PRECACHE__=${JSON.stringify(paths)},__READER__=${JSON.stringify(readerPaths)},__SW_VERSION__=${JSON.stringify(version)};${sw.code}`;
    },
  };
}

// The API (#379): api/_api.ts bundled as ESM into api/_bundle/, re-exported by api/graphql.ts. About 20
// chunks beat 2,300 modules for cold start. Dynamic imports stay lazy (LAZY_PACKAGES).
const API_ENTRY = fileURLToPath(new URL('./api/_api.ts', import.meta.url));
const API_OUT = fileURLToPath(new URL('./api/_bundle/', import.meta.url));
// Committed beside the bundle, so api/graphql.ts type-checks without a build.
const API_TYPES = 'graphql.d.mts';

// Left to Node, traced by Vercel: native addons (libsql, sharp), the scan reader
// (api/_lib/ocrPdf.ts: tesseract.js, canvas) and `ws`'s absent optionals. Other non-built-ins fail
// the build (apiExternals).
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

// Start must not load these: Anthropic SDK (chat only), Better Auth (sign-in only, #385). Together over
// 40% of cold compile. Also Blob, undici and sharp (`boxArtDeps`). Not `ws`, needed by libsql. `/*` is a
// scope.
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
  const [first, second] = present(parts[parts.length - 1]).split(/[\\/]/);
  return present(first).startsWith('@') ? `${first}/${second}` : first;
}

const isLazy = (name: string) =>
  LAZY_PACKAGES.some((lazy) => (lazy.endsWith('/*') ? name.startsWith(lazy.slice(0, -1)) : name === lazy));

/**
 * Start chunks holding LAZY_PACKAGES or importing sharp, as `chunk: packages`. A static import or
 * single bundle would hoist them into every start, dev and tests too.
 */
export function lazyUpFront(chunks: ApiChunk[]): string[] {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const entries = chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName);
  const upFront = loadedWith(entries, (name) => byName.get(name)?.imports);
  return [...upFront].flatMap((name) => {
    const held = new Set(
      present(byName.get(name))
        .moduleIds.map(packageOf)
        .concat(present(byName.get(name)).imports)
        .filter((p) => p !== undefined && isLazy(p)),
    );
    return held.size ? [`${name}: ${[...held].sort().join(', ')}`] : [];
  });
}

// Bundled CommonJS finds files via `__dirname`, `__filename` (absent in ESM) or computed requires,
// untraceable. Read from the syntax tree, so comments and strings don't count.
const FILE_PATHS = ['__dirname', '__filename'];
const REQUIRE = /^__require(\$\d+)?$/;

type SyntaxNode = Record<string, unknown>;
const isNode = (value: unknown): value is SyntaxNode =>
  typeof value === 'object' && value !== null && typeof (value as SyntaxNode).type === 'string';

// Rolldown 1.3.5 and later write `__require()("fs")`: the helper, called
// bare, returns `require`, and the outer call's argument is the path.
const isBareHelper = (call: unknown): boolean =>
  isNode(call) &&
  call.type === 'CallExpression' &&
  isNode(call.callee) &&
  REQUIRE.test(String(call.callee.name)) &&
  (call.arguments as unknown[]).length === 0;

/** Whether `node` calls the bundle's `require`, in either form. */
const isRequire = (node: SyntaxNode): boolean =>
  node.type === 'CallExpression' &&
  (isBareHelper(node.callee) || (!isBareHelper(node) && isNode(node.callee) && REQUIRE.test(String(node.callee.name))));

/** Adds what's wrong with the path `call` requires, if anything is. */
function checkRequire(call: SyntaxNode, found: Set<string>): void {
  const [argument] = call.arguments as unknown[];
  const literal = isNode(argument) && argument.type === 'Literal' ? argument.value : undefined;
  if (typeof literal !== 'string') found.add('a require of a computed path');
  else if (!isBuiltin(literal) && !API_EXTERNALS.includes(literal)) found.add(`require("${literal}")`);
}

/** Records a `__dirname` or `__filename` as declared or used, unless it only names a property. */
function recordPath(
  node: SyntaxNode,
  parent: SyntaxNode | undefined,
  key: string,
  seen: { declared: Set<string>; used: Set<string> },
): void {
  if (node.type !== 'Identifier' || !FILE_PATHS.includes(node.name as string)) return;
  const name = node.name as string;
  const declares =
    (parent?.type === 'VariableDeclarator' && key === 'id') ||
    (String(parent?.type).includes('Function') && key === 'params');
  const named =
    !parent?.computed &&
    ((parent?.type === 'MemberExpression' && key === 'property') || (parent?.type === 'Property' && key === 'key'));
  if (declares) seen.declared.add(name);
  else if (!named) seen.used.add(name);
}

/**
 * What would fail deployed: undeclared `__dirname` or `__filename`, non-literal requires, or
 * requires beyond built-ins and API_EXTERNALS.
 */
export function unshippedCode(code: string): string[] {
  const found = new Set<string>();
  const seen = { declared: new Set<string>(), used: new Set<string>() };
  const visit = (node: SyntaxNode, parent: SyntaxNode | undefined, key: string): void => {
    recordPath(node, parent, key, seen);
    if (isRequire(node)) checkRequire(node, found);
    for (const [childKey, child] of Object.entries(node)) {
      for (const item of Array.isArray(child) ? (child as unknown[]) : [child]) {
        if (isNode(item)) visit(item, node, childKey);
      }
    }
  };
  visit(parsed(code), undefined, '');
  for (const name of seen.used) if (!seen.declared.has(name)) found.add(name);
  return [...found].sort();
}

/** The bundle's code as a syntax tree. */
function parsed(code: string): SyntaxNode {
  const { program, errors } = parseSync('bundle.js', code);
  if (errors.length) throw new Error(`the bundle doesn't parse: ${errors[0]?.message ?? ''}`);
  return program as unknown as SyntaxNode;
}

/**
 * The API environment empties api/_bundle/ but committed types (emptyOutDir would delete them). It
 * fails the build on unexpectedImports, unshippedCode or lazyUpFront.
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

// Sentry's plugin per environment: debug IDs, maps to one release, each deleting only its own.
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

// The API build (API_ENTRY), only on build: Vitest creates every environment, and this noExternal
// would change test loading.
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
    // Off: with sign-in and AI split off, minifying saved only ~25 of 230 ms (#385), and renames
    // `__require`, blinding unshippedCode.
    minify: false,
    rolldownOptions: {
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

const SHARED_WORKER_FILES = sharedWorkerFiles(fileURLToPath(new URL('.', import.meta.url)));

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
    // Maps for Sentry, without sourceMappingURL; deleted after upload so none are served.
    sourcemap: 'hidden',
  },
  // pdf.js's worker (src/pdfjs/worker.ts) is an ES module.
  worker: {
    format: 'es',
  },
  // The reader relies on byte ranges, as Blob serves (#384). Preview serves them unannounced;
  // announce, matching production.
  preview: {
    headers: { 'Accept-Ranges': 'bytes' },
  },
  plugins: [
    devApi(),
    siteHeaders(),
    ...onlyIn('client', [
      react(),
      // The styles: utility classes in the components, built from src/index.css.
      tailwindcss(),
      pdfjsAssets(),
      e2eFiles(),
      earlyGames(),
      // Style is 50 kB by the owner's call (#855), up from 35, until the size is trimmed later.
      // 201 kB since the phone's scroll lock, the field's × and the pop-up Back reopens, which a first visit needs.
      bundleBudget({ script: 201_000, style: 50_000 }),
      serviceWorker(),
      sentryVitePlugin({
        ...SENTRY_BUILD,
        // Runs whether or not there was an upload (no SENTRY_AUTH_TOKEN), so a
        // build never ships its maps.
        sourcemaps: { delete: true },
      }),
    ]),
    // The API's maps stay on disk, as tracing ships none of them.
    ...onlyIn('api', [apiBundle(), sentryVitePlugin(SENTRY_BUILD)]),
  ],
  test: {
    // A test that checks nothing fails.
    expect: { requireAssertions: true },
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
    // 5s is tight for whole-app tests under coverage on busy machines (6–14s). Hangs still fail.
    testTimeout: 15_000,
    // Passkey plugin goes through Vite so authServer.test.ts's @simplewebauthn/server mock reaches
    // it.
    server: { deps: { inline: ['@better-auth/passkey'] } },
    // Vite resolves graphql's dev build but Node the production one; two copies break
    // `instanceof GraphQLError`, so use Node's.
    alias: [
      { find: /^graphql$/, replacement: fileURLToPath(new URL('./node_modules/graphql/index.mjs', import.meta.url)) },
    ],
    // Pageless files that mock no module share workers (scripts/shared-workers.ts), which spares each a
    // process of its own. The rest stay one worker a file.
    projects: [
      { extends: true, test: { name: 'shared', include: SHARED_WORKER_FILES, isolate: false } },
      {
        extends: true,
        // e2e/ holds the Playwright suite (`npm run test:e2e`), which drives a
        // real browser; its *.spec.ts files are not Vitest tests.
        test: { name: 'isolated', exclude: [...configDefaults.exclude, 'e2e/**', ...SHARED_WORKER_FILES] },
      },
    ],
    coverage: {
      // All source files count, so untested ones fail the gate.
      include: [
        'src/**/*.{ts,tsx}',
        'api/**/*.ts',
        'api/_loadStart.mjs',
        'shared/**/*.ts',
        'scripts/**/*.{ts,mjs}',
        'eval/**/*.ts',
        '.github/scripts/**/*.mjs',
      ],
      // Excluded: test helpers, generated src/gql, api/graphql.ts's re-export, and proseRules.ts, a
      // part of jbhirsh/ci's file, whose tests are there.
      exclude: ['src/__tests__/**', 'src/gql/**', 'api/graphql.ts', 'api/_lib/proseRules.ts'],
      thresholds: {
        perFile: true,
        lines: 80,
      },
    },
  },
};

// Forked workers inherit this compile cache, saving about 19s of 2 minutes. Under node_modules, never
// committed.
process.env.NODE_COMPILE_CACHE ??= fileURLToPath(new URL('./node_modules/.cache/node-compile', import.meta.url));

export default defineConfig(({ command }) =>
  command === 'build'
    ? {
        ...config,
        environments: {
          // The app's build has two pages: the app and poll.html (poll preview title). Sharing an
          // entry names it main-<hash>.js, so it's renamed index-<hash>.js, which e2e specs expect.
          client: {
            build: {
              rolldownOptions: {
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
