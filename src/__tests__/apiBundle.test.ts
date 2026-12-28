// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  API_EXTERNALS,
  lazyUpFront,
  packageOf,
  unexpectedImports,
  unshippedCode,
  type ApiChunk,
} from '../../vite.config.ts';

// The build's own checks on the API's bundle. apiBundle.integration.test.ts builds and runs it.

// Sentry's plugin asks git for the commit as the config loads, and none of the checks use it.
vi.mock('@sentry/vite-plugin', () => ({ sentryVitePlugin: () => [] }));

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

  it('names a free __filename, and a required package the bundle leaves to a node_modules that ships without it', () => {
    // A package that isn't API_EXTERNALS (sharp is: a moved game's box art is cut with it).
    const code = `export const where = __filename; export const jimp = __require("jimp");`;
    expect(unshippedCode(code)).toEqual(['__filename', 'require("jimp")']);
  });

  it('reads the bare helper newer Rolldowns write, __require()("path"), as a require of its argument', () => {
    const code = `
      const fs = /* @__PURE__ */ __require()("node:fs");
      const jimp = /* @__PURE__ */ __require()("jimp");
      const addon = /* @__PURE__ */ __require()(path.join("build", "addon.node"));
      export { fs, jimp, addon };
    `;
    expect(unshippedCode(code)).toEqual(['a require of a computed path', 'require("jimp")']);
  });
});
