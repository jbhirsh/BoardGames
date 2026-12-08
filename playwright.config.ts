import { defineConfig, devices } from '@playwright/test';

// Not vite preview's default 4173, so a `npm run preview` left running on a
// stale build is never mistaken for the server these tests started.
const PORT = 4174;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const CI = !!process.env.CI;
// Visual regression (e2e/visual.spec.ts): every state, in both themes, on the
// desktop and on the phone.
const VISUAL = /visual\.spec\.ts$/;
// The phone project's own spec, e2e/phone.spec.ts.
const PHONE = /(^|[\\/])phone\.spec\.ts$/;
// A 13 inch MacBook Air's screen, as the visual suite's desktop (ci#247).
const DESKTOP = { viewport: { width: 1470, height: 956 }, reducedMotion: 'reduce' } as const;
// The newest iPhone Pro's window: 402 by 681 under Safari's bars, 3x,
// touch. The 18 Pro's screen is the same size; switch when Playwright ships
// its descriptor.
const IPHONE = devices['iPhone 17 Pro'];

/**
 * End-to-end tests: the production build, served by `vite preview`, driven
 * in WebKit, Safari's engine, on a desktop and on an iPhone, as the site's
 * people use Safari; the visual suite likewise. Linux's WebKit is Safari's
 * engine but not Apple's build: fonts (no SF Pro: `-apple-system` falls back)
 * and safe-area insets still differ from a real iPhone. Locally, WebKit
 * needs `npx playwright install --with-deps webkit` (Linux's system
 * libraries for it too). Every `/api/*` call is stubbed with fixtures
 * (e2e/fixtures.ts), which abort any request off the preview origin, and a
 * spec that needs the dictionary API stubs it itself, so a run needs no
 * network and no secrets.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  // No retries, in CI too: a flaky test is a bug, found and fixed rather
  // than tried again (jbhirsh/ci#58).
  retries: 0,
  // Three workers in CI: the runner has four cores and WebKit's rendering is
  // CPU-bound, so two leave one core idle and four starve the page's own
  // waits into timeouts (measured on BoardGames#480).
  workers: CI ? 3 : undefined,
  // In CI, JUnit too, for the job summary (jbhirsh/ci's job-summary, in
  // e2e.yml): each test named with its project, since the visual suite runs
  // the same tests in several.
  reporter: CI
    ? [
        ['github'],
        ['html', { open: 'never' }],
        [
          'junit',
          {
            outputFile: 'test-results/junit.xml',
            includeProjectInTestName: true,
          },
        ],
      ]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    // The trace of a test that failed.
    trace: 'retain-on-failure',
    // The service worker answers requests itself, out of page.route's
    // reach, so it would slip past the stubs. Only e2e/offline.spec.ts,
    // which tests it, lets it run.
    serviceWorkers: 'block',
  },
  // Visual review's shots (e2e/visual.ts), into /visual-shots, which git
  // ignores: CI takes them fresh with --update-snapshots=all (e2e.yml) and
  // jbhirsh/ci's visual-review compares them with main's. File names stay
  // Playwright's own, which `visual-review.columns` pairs into rows.
  snapshotPathTemplate: 'visual-shots/{testFileName}-snapshots/{arg}{-projectName}{-platform}{ext}',
  // Locally, the first run writes the shots and fails each visual test
  // ("A snapshot doesn't exist"); later runs compare with your last ones,
  // ignoring diffs under 1% of a shot's pixels (CI compares nothing here:
  // visual review's `ratio` is its default 0).
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
  },
  // The site is designed phone first, so a phone is a project of its own:
  // e2e/phone.spec.ts runs in the iPhone's window, every other spec on a
  // desktop (Safari's 1280 by 720, 2x). A spec there may still set a
  // phone's width for a check beside its desktop one.
  projects: [
    {
      name: 'desktop',
      testIgnore: [VISUAL, PHONE],
      use: { ...devices['Desktop Safari'] },
    },
    { name: 'phone', testMatch: PHONE, use: { ...IPHONE } },
    // The visual suite: every state in both themes, on the desktop and on the
    // iPhone (the same spec, e2e/visual.spec.ts). Reduced motion holds the
    // hero's row of covers still.
    {
      name: 'visual-webkit',
      testMatch: VISUAL,
      // What exists on a phone alone (a scenario's `only: 'phone'`).
      grepInvert: /@phone/,
      use: { ...devices['Desktop Safari'], ...DESKTOP },
    },
    // The README's screenshots (e2e/readme.shots.ts), only when asked for.
    ...(process.env.README_SHOTS
      ? [{ name: 'readme', testMatch: /readme\.shots\.ts$/, use: { ...devices['Desktop Safari'] } }]
      : []),
    {
      name: 'visual-phone-webkit',
      testMatch: VISUAL,
      use: { ...IPHONE, reducedMotion: 'reduce' },
    },
  ],
  webServer: {
    command: `npm run build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: BASE_URL,
    // Always this checkout's own build: reusing a server already on the port
    // could test another worktree's.
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
