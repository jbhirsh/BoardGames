import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import playwright from 'eslint-plugin-playwright';
import playwrightTyped from './eslint.playwright.js';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import drizzle from 'eslint-plugin-drizzle';
import betterTailwindcss from 'eslint-plugin-better-tailwindcss';
import { getDefaultSelectors } from 'eslint-plugin-better-tailwindcss/defaults';
import { defineConfig, globalIgnores } from 'eslint/config';
import shared from './eslint.shared.config.js';

// Class names that style nothing. Tests, e2e specs and scripts find
// elements by them. A few parent variants key on them
// ([&_.rules-box-art]:…). Any other name Tailwind doesn't know is a
// typo.
const HOOK_CLASSES = `
  active admin-queue atag atags awards awards-list back-link card-corner-img
  card-credit card-desc card-foot card-foot-end card-foot-start card-head
  card-kw card-name card-open clip-wrap cmeta col-actions col-diff col-hide
  col-kw col-name col-name-wrap col-players col-players-h col-short col-tags
  col-vote coming-soon dd-opt detail-section diff-none fade-end
  fade-start filterbar game-card game-row games-grid games-list group-hd
  hero-reel-cover hero-reel-list hero-reel-track hero-reel-view kind-chip
  kw-pill line line-art line-art--none line-detail line-meta line-toggle lines
  list-group-row lit mobile-short no-art notice notice-text open pdf-hit
  pdf-hit--current pdf-page pdf-reader pdf-search pdf-search-results
  pdf-search-results--idle phone-action pick-backdrop pick-btn pick-card pick-name
  row-art row-awards row-badges row-chevron row-credit row-dur row-expand
  row-expand-content row-expand-foot row-expand-inner row-subgames row-toggle
  row-yt delve rules-book rules-books rules-box-art rules-btn rules-btn--primary
  rules-chat-bubble rules-chat-panel rules-chat-panel-fresh rules-chat-scope
  rules-chat-toggle rules-game-desc rules-game-name
  rules-header rules-page
  rules-title-info rules-title-row
  sc-field sc-unit sc-win sec-hd show
  skeleton-text sortable sticky-header sub-desc sub-link sub-links sub-name
  sub-pill-full sub-pill-short sub-tag sub-tag-wrap sub-yt table-wrap vote-btn
  vote-btn--compact vote-btn--on vote-label wish-card wish-grid wish-group
  wishlist
`
  .trim()
  .split(/\s+/);

export default defineConfig([
  // src/gql is written by `npm run codegen`.
  globalIgnores([
    'dist',
    // The API's bundle (vite.config.ts).
    'api/_bundle',
    'coverage',
    'src/gql',
    // The campaign scenes, copied from their design mock as they were (the owner's choice).
    'public/campaign',
    '.stryker-tmp',
    'reports',
    'test-results',
    'playwright-report',
    'blob-report',
  ]),
  // The rules every repo holds (ci#613), synced from jbhirsh/ci: a rule changes there.
  ...shared,
  {
    // The typed rules read the app's TypeScript projects, the stricter ones first. A file is checked
    // with the first that holds it. The Playwright files have their own (eslint.playwright.js).
    files: ['**/*.{ts,tsx}'],
    ignores: ['e2e/**', 'playwright.config.ts', 'scripts/gif-setup.ts', 'scripts/gif-scenarios/**/*.ts'],
    languageOptions: {
      parserOptions: {
        project: [
          './tsconfig.code.json',
          './api/tsconfig.json',
          './tsconfig.tools.json',
          './tsconfig.eval.json',
          './tsconfig.sw.json',
          './tsconfig.e2e.json',
          './tsconfig.app.json',
          './tsconfig.node.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    // The Playwright suite runs in Node and has its own block below. React's
    // rules would read a fixture's `use()` as a hook.
    ignores: ['e2e/**', 'playwright.config.ts'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite, jsxA11y.configs.recommended],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    // type-coverage counts every `any` (npm run typecov, at 100%). Its ignore comments would hide one
    // from review, so type the value where it enters. Ignored files are generated code, named in
    // package.json's "//typeCoverage".
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-warning-comments': ['error', { terms: ['type-coverage:ignore'], location: 'anywhere' }],
    },
  },
  {
    // The database's queries (Drizzle, api/_db/schema.ts). A delete or
    // update with no `where` hits the whole table. So each needs one. The
    // client is always named `db`.
    files: ['api/**/*.ts', 'scripts/**/*.ts', 'src/__tests__/**/*.ts'],
    plugins: { drizzle },
    rules: {
      'drizzle/enforce-delete-with-where': ['error', { drizzleObjectName: ['db'] }],
      'drizzle/enforce-update-with-where': ['error', { drizzleObjectName: ['db'] }],
    },
  },
  {
    // Playwright end-to-end tests (`npm run test:e2e`).
    files: ['e2e/**/*.ts', 'playwright.config.ts'],
    extends: [playwright.configs['flat/recommended']],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
    rules: {
      // Find elements as a user does (role, label, text), never by CSS or
      // XPath. Wait on UI state, not the clock.
      'playwright/no-raw-locators': 'error',
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-wait-for-selector': 'error',
      'playwright/no-force-option': 'error',
      'playwright/prefer-web-first-assertions': 'error',
      // The visual specs assert through shoot() (e2e/visual/), and the phone's tap tests through
      // takesTaps44().
      'playwright/expect-expect': ['error', { assertFunctionNames: ['shoot', 'takesTaps44'] }],
    },
  },
  // Their lint that needs types, synced from jbhirsh/ci: a forgotten `await` fails.
  playwrightTyped,
  {
    // The coverage check's crawl (e2e/coverage, synced from jbhirsh/ci) finds
    // controls by ARIA attributes (aria-haspopup, aria-expanded). No role or
    // label names those, so it reads the DOM by selector.
    files: ['e2e/coverage/**/*.ts'],
    rules: { 'playwright/no-raw-locators': 'off' },
  },
  {
    // Plain Node CI helpers (.github/scripts) and the data scripts
    // (scripts/). Untyped JS.
    files: ['.github/scripts/**/*.mjs', 'scripts/**/*.mjs', 'api/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // Tailwind's classes (src/index.css): no conflicting, duplicate, unknown
    // or deprecated ones, or literal arbitrary colors. Canonical order and
    // spelling (`npm run lint:fix`); collapse: false keeps equal-valued
    // tokens. Also checks …Class and …Classes variables.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/__tests__/**'],
    plugins: { 'better-tailwindcss': betterTailwindcss },
    settings: {
      'better-tailwindcss': {
        entryPoint: 'src/index.css',
        selectors: [
          ...getDefaultSelectors(),
          { kind: 'variable', name: '^\\w*(Class|Classes)$', match: [{ type: 'strings' }, { type: 'objectValues' }] },
        ],
      },
    },
    rules: {
      'better-tailwindcss/no-conflicting-classes': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-unknown-classes': [
        'error',
        // pdf.js's text layer is styled in index.css, as pdf.js names it.
        { ignore: ['^textLayer$', ...HOOK_CLASSES.map((name) => `^${name}$`)] },
      ],
      'better-tailwindcss/no-deprecated-classes': 'error',
      'better-tailwindcss/no-restricted-classes': [
        'error',
        {
          restrict: [
            {
              pattern: '\\[[^\\]]*(#[0-9a-fA-F]{3,8}\\b|\\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\\()',
              message:
                'A literal colour in an arbitrary value: colours are tokens (src/index.css), tinted by modifier (bg-gold/12).',
            },
          ],
        },
      ],
      'better-tailwindcss/no-unnecessary-whitespace': 'error',
      'better-tailwindcss/enforce-consistent-class-order': 'error',
      'better-tailwindcss/enforce-consistent-variant-order': 'error',
      'better-tailwindcss/enforce-consistent-important-position': 'error',
      'better-tailwindcss/enforce-consistent-variable-syntax': 'error',
      'better-tailwindcss/enforce-canonical-classes': ['error', { collapse: false }],
      'better-tailwindcss/enforce-shorthand-classes': 'error',
    },
  },
  {
    // backdrop <div> uses onClick for mouse dismiss; Escape + close button cover keyboard
    files: ['src/components/Backdrop.tsx'],
    rules: {
      'jsx-a11y-x/no-static-element-interactions': 'off',
      'jsx-a11y-x/click-events-have-key-events': 'off',
    },
  },
  {
    // refs written during render so sync reads never see a stale frame
    files: ['src/context/useFilterUrlSync.ts'],
    rules: {
      'react-hooks/refs': 'off',
    },
  },
  // Last, so it switches off every rule above that only argues with
  // Prettier's layout (npm run format); Prettier owns formatting.
  eslintConfigPrettier,
]);
