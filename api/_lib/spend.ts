// What a rules-chat answer costs and may spend (#339), under the Console's cap. Limits are per
// UTC month, a quarter daily, bounding runaway loops. Pure; rateLimit.ts counts. Whole
// micro-dollars.

/** The tokens one answer used, as the API's `usage` reports them. */
export interface TokenUsage {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

export const NO_USAGE: TokenUsage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };

// Claude Sonnet 5.6 rates, micro-dollars per token: $2 / $10 per million in/out; 5-minute
// cache write $2.50, read $0.10. In tenths, so sums are exact.
// https://platform.claude.com/docs/en/about-claude/pricing
const RATE = { input: 20, cacheWrite: 25, cacheRead: 1, output: 100 };

/** What an answer that used `usage` costs, in whole micro-dollars, rounded up. */
export function answerCost(usage: TokenUsage): number {
  const tenths =
    RATE.input * usage.input +
    RATE.cacheWrite * usage.cacheWrite +
    RATE.cacheRead * usage.cacheRead +
    RATE.output * usage.output;
  return Math.ceil(tenths / 10);
}

/** How much the chat may spend, in micro-dollars, in a month and in a day. */
export interface SpendBudget {
  month: number;
  day: number;
}

const DOLLAR = 1_000_000;

// Production's $15 is for now, until the owner confirms the Console's cap; previews share a
// database and key, getting $1.
const PRODUCTION_MONTH = 15 * DOLLAR;
const PREVIEW_MONTH = 1 * DOLLAR;

/** The budget for a deployment's environment (VERCEL_ENV): production's, or the smaller one everywhere else. */
export function spendBudget(vercelEnv: string | undefined): SpendBudget {
  const month = vercelEnv === 'production' ? PRODUCTION_MONTH : PREVIEW_MONTH;
  return { month, day: month / 4 };
}

const DAY_MS = 86_400_000;

/** The UTC month and day `at` falls in, each as its start and end in ms: the counters' windows. */
export function spendWindows(at: number): {
  month: { start: number; end: number };
  day: { start: number; end: number };
} {
  const date = new Date(at);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = Math.floor(at / DAY_MS) * DAY_MS;
  return {
    month: { start: Date.UTC(year, month, 1), end: Date.UTC(year, month + 1, 1) },
    day: { start: day, end: day + DAY_MS },
  };
}
