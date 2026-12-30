/**
 * Architecture rules (dependency-cruiser), so a layering violation fails the build:
 *
 *     data  → data                      (leaf: types + compiled-in constants)
 *     utils → utils, data               (pure helpers; no React, no context)
 *     client ↛ components, context, hooks (plain browser modules; no React)
 *     context ↛ components              (state layer under the UI, not beside it)
 *     api ⇹ src                         (serverless bundle and SPA stay separate)
 *     e2e → src/data                    (browser tests drive the built app)
 *
 * CommonJS (.cjs) because the package is "type": "module" and
 * dependency-cruiser loads its config via require().
 */
// The tests, their fixtures and their helpers, which no live code may import.
const TESTS =
  '(^src/__tests__/|^e2e/|^test-fixtures/|\\.test\\.(ts|tsx|mjs)$|^src/setupTests\\.ts$|^src/types/vitest-axe\\.d\\.ts$)';
// Code that ships: what runs on the site, its function and in the browser. Build scripts and the
// evals run from a checkout with every package installed.
const SHIPPED = '^(src|api|shared)/';

module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies make modules impossible to reason about or test in isolation.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-test-imports',
      severity: 'error',
      comment: 'Live code may not import test code.',
      from: { path: SHIPPED, pathNot: TESTS },
      to: { path: TESTS },
    },
    {
      name: 'no-dev-dependencies',
      severity: 'error',
      comment: 'A development-only package is missing where the site runs, so shipped code may not import one.',
      from: { path: SHIPPED, pathNot: TESTS },
      to: { dependencyTypes: ['npm-dev'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'utils-pure',
      severity: 'error',
      comment:
        'src/utils are pure helpers: they may reach only other utils and the static data layer, free of React and side effects.',
      from: { path: '^src/utils' },
      to: { path: '^src/', pathNot: '^src/(utils|data)/' },
    },
    {
      name: 'utils-no-react',
      severity: 'error',
      comment: 'src/utils must stay framework-free so they remain directly unit-testable.',
      from: { path: '^src/utils' },
      to: { path: '^node_modules/(react|react-dom|react-router)' },
    },
    {
      name: 'client-below-ui',
      severity: 'error',
      comment:
        'src/client holds plain browser modules (API calls, storage) that hooks, context and components use; they may not reach back into the UI.',
      from: { path: '^src/client' },
      to: { path: '^src/(components|context|hooks)/' },
    },
    {
      name: 'client-no-react',
      severity: 'error',
      comment:
        'src/client is for modules that are not hooks or components; anything needing React belongs in src/hooks.',
      from: { path: '^src/client' },
      to: { path: '^node_modules/(react|react-dom|react-router)' },
    },
    {
      name: 'data-is-leaf',
      severity: 'error',
      comment: 'src/data is the static source of truth; it may not depend on app code.',
      from: { path: '^src/data' },
      to: { path: '^src/', pathNot: '^src/data/' },
    },
    {
      name: 'data-no-react',
      severity: 'error',
      comment: 'src/data holds compiled-in constants and types only.',
      from: { path: '^src/data' },
      to: { path: '^node_modules/(react|react-dom|react-router)' },
    },
    {
      name: 'context-below-components',
      severity: 'error',
      comment: 'The filter state layer sits under the UI; components consume context, never the reverse.',
      from: { path: '^src/context' },
      to: { path: '^src/components' },
    },
    {
      name: 'shared-is-leaf',
      severity: 'error',
      comment: 'shared/ is what both the API and the page read, so it may import neither.',
      from: { path: '^shared/' },
      to: { path: '^(src|api)/' },
    },
    {
      name: 'api-isolated-from-src',
      severity: 'error',
      comment:
        'Serverless functions are bundled separately by Vercel; importing from src/ would drag DOM-flavored code into the Node runtime.',
      from: { path: '^api/' },
      to: { path: '^src/' },
    },
    {
      name: 'src-no-api-imports',
      severity: 'error',
      comment:
        'The SPA talks to the API over HTTP, never by importing server code into the browser bundle. src/__tests__ is exempt: api handlers are deliberately written against small interfaces so those tests can drive them with fakes.',
      from: { path: '^src/', pathNot: '^src/__tests__/' },
      to: { path: '^api/' },
    },
    {
      name: 'e2e-through-the-browser',
      severity: 'error',
      comment:
        'The Playwright suite drives the built app in a browser. It may read the static data layer for expected values, never import components, state or server code.',
      from: { path: '^e2e/' },
      to: { path: '^(src|api)/', pathNot: '^src/data/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // The API's bundle, which the build writes (vite.config.ts): the packages
    // it holds aren't ours to check.
    exclude: { path: '^api/_bundle/' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
  },
};
