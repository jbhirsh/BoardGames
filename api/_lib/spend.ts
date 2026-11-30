// What a rules-chat answer costs, and how much the chat may spend (#339).
// The app's own spend limit guards against bugs and abuse under the spend
// cap set for the site in the Claude Console: it counts dollars, per UTC
// month, with a daily ceiling of a quarter of the month's so a busy evening
// has room and a runaway loop spends at most a quarter of the month in a
// day. The counting is in rateLimit.ts (spendMeter); this file is pure.
//
// Amounts are whole micro-dollars (a millionth of a dollar), as integers,
// so the `rate_limits` counter can add them.

/** The tokens one answer used, as the API's `usage` reports them. */
export interface TokenUsage {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

export const NO_USAGE: TokenUsage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };

// Claude Haiku 5.5's rates, in micro-dollars a token: $0.10 / $0.50 per
// million input / output tokens when the prompt is 100K tokens or fewer, and
// $0.50 / $2.50 when it is longer; a 5-minute cache write is 1.25 times the
// input rate and a cache read 0.1 times it.
// https://platform.claude.com/docs/en/about-claude/pricing
const SHORT = { input: 0.1, output: 0.5 };
const LONG = { input: 0.5, output: 2.5 };
const LONG_PROMPT_TOKENS = 100_000;
const CACHE_WRITE = 1.25;
const CACHE_READ = 0.1;

/** What an answer that used `usage` costs, in whole micro-dollars, rounded up. */
export function answerCost(usage: TokenUsage): number {
  const prompt = usage.input + usage.cacheWrite + usage.cacheRead;
  const rate = prompt > LONG_PROMPT_TOKENS ? LONG : SHORT;
  const cost =
    rate.input * (usage.input + CACHE_WRITE * usage.cacheWrite + CACHE_READ * usage.cacheRead) +
    rate.output * usage.output;
  return Math.ceil(cost);
}

/** How much the chat may spend, in micro-dollars, in a month and in a day. */
export interface SpendBudget {
  month: number;
  day: number;
}

const DOLLAR = 1_000_000;

// Production's $15 a month is set for now (the owner, until the Console's cap
// is confirmed); previews share one database and one key, and get $1.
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
