import { defineConfig, devices } from '@playwright/test';

// Not vite preview's 4173, so tests never hit a stale `npm run preview`.
const PORT = 4174;
const BASE_URL = `http://127.0.0.1:${PORT}`;
// The cookie that has vite.config.ts's preview send the site's security headers. The visual suite goes without.
// Its scans and crawl wait on strings, which the policy refuses.
const SITE_HEADERS = {
  cookies: [
    {
      name: 'site-headers',
      value: '1',
      domain: '127.0.0.1',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax' as const,
    },
  ],
  origins: [],
};
const CI = !!process.env.CI;
// Visual regression (e2e/visual.spec.ts): every state, both themes, desktop
// and phone. Plus the coverage check's shots of everything offered
// (e2e/coverage/coverage.spec.ts).
const VISUAL = /(visual|coverage)\.spec\.ts$/;
// The phone project's own specs, e2e/phone.spec.ts and e2e/phone.tools.spec.ts.
const PHONE = /(^|[\\/])phone(\.tools)?\.spec\.ts$/;
// A 13 inch MacBook Air's screen, as the visual suite's desktop (ci#247).
const DESKTOP = { viewport: { width: 1470, height: 956 }, reducedMotion: 'reduce' } as const;
// The newest iPhone Pro's window: 402 by 681 under Safari's bars, 3x,
// touch. The 18 Pro's screen is the same size; switch when Playwright ships
// its descriptor.
const IPHONE = devices['iPhone 17 Pro'];
// What a failed test of the flows leaves (#676). Its trace has page snapshots and one screenshot.
// Recording a screenshot strip on every test made the run about 8% slower.
const ON_FAILURE = {
  trace: { mode: 'retain-on-failure', screenshots: false },
  screenshot: 'only-on-failure',
} as const;

const EXPECT = {
  toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
} as const;
// A screen that isn't shot fails the run (jbhirsh/ci#536). A busy runner can take over
// Playwright's 5 s to load one. So the shots' waits get a limit that only ends a hang.
const SHOT_EXPECT = { ...EXPECT, timeout: 30_000 };

/**
 * The production build via `vite preview`, in WebKit on desktop and iPhone. `/api/*` is stubbed
 * (e2e/fixtures.ts). The flows reduce motion, as CI has no graphics chip; tests of motion turn it on.
 */
export default defineConfig({
  // Linux's WebKit isn't Apple's build: fonts (no SF Pro, so `-apple-system` falls back) and safe-area insets
  // differ. Locally, run `npx playwright install --with-deps webkit`. Fixtures abort off-origin requests. A
  // spec needing the dictionary API stubs it itself.
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  // No retries, in CI too: a flaky test is a bug, found and fixed rather
  // than tried again (jbhirsh/ci#58).
  retries: 0,
  // In CI, also JUnit for the job summary (e2e.yml, visual-shots.yml). Tests carry their
  // project, as projects repeat.
  reporter: CI
    ? [
        ['github'],
        // Logs tests done out of all (ci#435).
        ['./e2e/coverage/progress.ts'],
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
  // Visual review's shots go to git-ignored /visual-shots. CI retakes and compares
  // them with main's. Playwright's file names pair into rows via
  // `visual-review.columns`.
  snapshotPathTemplate: 'visual-shots/{testFileName}-snapshots/{arg}{-projectName}{-platform}{ext}',
  // Locally, the first run writes shots and fails ("A snapshot doesn't
  // exist"). Later runs ignore diffs under 1% of pixels. CI compares
  // nothing here (`ratio` defaults 0).
  expect: EXPECT,
  // Phone first, so the phone is its own project: e2e/phone.spec.ts runs
  // on iPhone, other specs on desktop (1280x720, 2x). A desktop spec may
  // set phone width too.
  projects: [
    {
      name: 'desktop',
      testIgnore: [VISUAL, PHONE],
      use: {
        ...devices['Desktop Safari'],
        ...ON_FAILURE,
        reducedMotion: 'reduce',
        storageState: SITE_HEADERS,
      },
    },
    {
      name: 'phone',
      testMatch: PHONE,
      use: { ...IPHONE, ...ON_FAILURE, reducedMotion: 'reduce', storageState: SITE_HEADERS },
    },
    // The visual suite: every state in both themes, on the desktop and on the
    // iPhone (the same spec, e2e/visual.spec.ts). Reduced motion holds the
    // hero's row of covers still.
    {
      name: 'visual-webkit',
      testMatch: VISUAL,
      // What exists on a phone alone (a scenario's `only: 'phone'`).
      grepInvert: /@phone/,
      use: { ...devices['Desktop Safari'], ...DESKTOP },
      expect: SHOT_EXPECT,
    },
    // The README's screenshots (e2e/readme.shots.ts), only when asked for.
    ...(process.env.README_SHOTS
      ? [{ name: 'readme', testMatch: /readme\.shots\.ts$/, use: { ...devices['Desktop Safari'] } }]
      : []),
    {
      name: 'visual-phone-webkit',
      testMatch: VISUAL,
      use: { ...IPHONE, reducedMotion: 'reduce' },
      expect: SHOT_EXPECT,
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
