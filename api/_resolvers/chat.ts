// The AI rules assistant (Subscription.askRules, streamed over server-sent
// events). It reads the game's rules text plus the `parts` the rules page
// names (every game in a deck, or just the add-on on screen, since an
// expansion's rules on top of the base game's crowd out the answer), then
// the names alone of the game's other rulebooks, so an answer can point to
// the tab that covers a question (_lib/rulesAssistant.ts, which the eval
// harness calls too), from the database's `rulebook_text` (#384). Sends that
// and the recent history to Claude (#339) and streams the reply back one
// text chunk per event. A game with no text is a 404; the database failing
// is not, and is a 500.
//
// It validates the slug and each part (SLUG_RE, since they name rows),
// the message's length, the history's length and total size, and caps
// the model's output tokens and time. Per-IP rate limited, then capped at
// CHAT_DAILY_LIMIT questions a day and at a spend budget in dollars (the
// month's, with a daily ceiling: _lib/spend.ts) across every caller, both
// checked last so per-IP refusals and bad requests don't spend them. It is
// the only paid API, so those caps alone fail closed. The spend cap set for
// the site in the Claude Console is the backstop; a spent cap or credit
// answers as the daily cap does, so the chat says it's resting.
//
// Every refusal, and a Claude failure before the first chunk, comes before
// the stream starts, so it answers with its status (400, 404, 429, 500,
// 503) and one error event, as the old endpoint answered with a status and
// JSON: askRules waits for the first chunk before handing the stream over.
// A failure on Anthropic's side then gets one immediate retry, with no
// pause (_lib/claude.ts); one once text is flowing ends the answer with a
// note that it was cut off.

import * as Sentry from '@sentry/node';
import { isSpentLimit, isTransient } from '../_lib/claude.js';
import {
  NoRulesText,
  RULES_ANSWER_TOKENS,
  RULES_ASSISTANT_MAX_TOKENS,
  type AnswerChunk,
  type ChatHistoryEntry,
  type StreamRulesAnswerOptions,
} from '../_lib/rulesAssistant.js';
import { countRefusal, rateLimitRefusal, type RateLimiter, type SpendMeter } from '../_lib/rateLimit.js';
import { answerCost, NO_USAGE, type TokenUsage } from '../_lib/spend.js';
import { SLUG_RE } from '../_lib/slug.js';
import { reportError } from '../_lib/sentry.js';
import { ApiError } from './errors.js';

// The most earlier messages a question may bring. The rules chat sends
// fewer (RulesChat's HISTORY_SENT), and a test keeps it within this.
export const MAX_HISTORY = 10;

// Cap total history content, not just entry count, so a caller can't smuggle
// megabytes of prompt through it. Sized to fit a legitimate conversation:
// history is capped at MAX_HISTORY entries and each model reply is bounded by
// the answer's length (~4 chars/token), so a real multi-turn chat stays well
// under this while bulk-stuffing is still blocked. (A flat 4000 would reject
// the message right after one full-length answer got echoed back as history.)
const MAX_HISTORY_CONTENT = RULES_ANSWER_TOKENS * MAX_HISTORY * 4;

// The most rulebooks a request can add: the Card Deck sends all twelve of its
// games' sheets.
const MAX_PARTS = 16;

// Ends a reply that fails or runs out of tokens partway through: a clean end
// would read as a finished answer. The client renders the reply as Markdown.
const CUT_OFF_NOTE = '\n\n_(Answer cut off — please try again.)_';

// Ends (or is) a reply the model declined to give, rendered as the cut-off
// note is.
const REFUSAL_NOTE = "\n\n_(The assistant can't answer that one — the rulebook below still can.)_";

// Vercel ends the function at its maxDuration (60 s, vercel.json). The model
// gets this much of it, shared by both attempts, so a hung stream ends in the
// error path below (a 500, or the cut-off note) rather than the platform's
// kill. The budget starts after the rate-limit checks, and the 15 s left over
// covers them and Sentry's flush after.
const MODEL_BUDGET_MS = 45_000;

/** How many questions a day every caller shares; see api/_api.ts, which builds the limiter. */
export const CHAT_DAILY_LIMIT = 500;

// The client keys its notice on the code; the message reads sensibly on its own.
const DAILY_LIMIT_REFUSAL = {
  error: 'The rules assistant has reached its limit for today. The rulebook still works.',
  code: 'DAILY_LIMIT',
};

export interface ChatDeps {
  /** Per IP, failing open. */
  limiter: RateLimiter | null;
  /** The shared daily count of questions, failing closed. */
  dailyLimiter: RateLimiter | null;
  /** The shared spend budget, failing closed; null where no database is configured (local dev, tests). */
  spend: SpendMeter | null;
  assembleRulesText: (slug: string, parts?: string[]) => Promise<string>;
  /** Opens an answer, on a client the API builds (api/_api.ts). */
  streamRulesAnswer: (options: StreamRulesAnswerOptions) => Promise<AsyncIterable<AnswerChunk>>;
  /** Test seam for the model's share of the time. */
  budgetMs?: number;
}

export interface AskRulesInput {
  slug: string;
  message: string;
  history?: readonly unknown[] | null;
  parts?: readonly unknown[] | null;
}

/** Distinct rulebook names, each shaped like a slug, at most MAX_PARTS of them. */
function isRulebookList(list: readonly unknown[]): list is string[] {
  return (
    list.length <= MAX_PARTS &&
    list.every((p) => typeof p === 'string' && SLUG_RE.test(p)) &&
    new Set(list).size === list.length
  );
}

/** A history entry as the rules page sends one: a role and its text. */
function isHistoryEntry(v: unknown): v is ChatHistoryEntry {
  if (typeof v !== 'object' || v === null) return false;
  const { role, content }: { role?: unknown; content?: unknown } = v;
  return (role === 'user' || role === 'model') && typeof content === 'string';
}

/** The history checked entry by entry and in total, or the 400 it gets. */
function checkHistory(sent: readonly unknown[] | null | undefined): ChatHistoryEntry[] | undefined {
  if (!sent) return undefined;
  if (sent.length > MAX_HISTORY) throw new ApiError(400, `history must be an array of ${MAX_HISTORY} or fewer entries`);
  const history: ChatHistoryEntry[] = [];
  let total = 0;
  for (const entry of sent) {
    if (!isHistoryEntry(entry)) throw new ApiError(400, 'each history entry needs a valid role and string content');
    history.push(entry);
    total += entry.content.length;
  }
  if (total > MAX_HISTORY_CONTENT) throw new ApiError(400, 'history content is too long');
  return history;
}

const refuse = (refusal: { status: number; error: string; code?: string }) =>
  new ApiError(refusal.status, refusal.error, refusal.code ? { code: refusal.code } : {});

/**
 * Checks a question and opens Claude's answer, resolving once its first
 * chunk is in (or the answer turns out empty) to the stream of text chunks.
 * Every refusal before that throws an ApiError; so does a Claude failure,
 * after one immediate retry when it failed for a moment. A spent Console cap
 * or credit is refused as the daily cap is. A failure once chunks are
 * flowing ends the stream with CUT_OFF_NOTE, and an answer that ran out of
 * tokens or was declined ends with its note.
 */
export async function askRules(
  deps: ChatDeps,
  ip: string,
  input: AskRulesInput,
  defer?: (work: Promise<void>) => void,
): Promise<AsyncGenerator<string>> {
  // The per-IP limit fails open like every other endpoint's: in an outage the
  // daily check below refuses anyway, and while the database is merely slow, failing
  // closed here too would only double the chance of a 503.
  const perIp = await rateLimitRefusal(deps.limiter, ip, { defer, name: 'chat-per-ip' });
  if (perIp) throw refuse(perIp);

  const { slug, message } = input;
  if (!SLUG_RE.test(slug)) throw new ApiError(400, 'slug is required');

  // The rulebooks of games inside this one to read alongside it. Each picks
  // a row, so it gets the same shape check as slug; a repeat would only
  // resend the same rulebook to a paid model, so none are allowed.
  const sentParts = input.parts ?? undefined;
  if (sentParts !== undefined && !isRulebookList(sentParts)) {
    throw new ApiError(400, 'parts must be a list of rulebook names');
  }
  const parts = sentParts;

  if (!message.trim()) throw new ApiError(400, 'message is required');
  if (message.length > 500) throw new ApiError(400, 'message must be 500 characters or less');
  const history = checkHistory(input.history);

  let rulesText: string;
  try {
    rulesText = await deps.assembleRulesText(slug, parts);
  } catch (err) {
    if (err instanceof NoRulesText) throw new ApiError(404, 'Rules not found for this game');
    // The database failing is not a game without rules: report it, and answer 500.
    await reportError('Rules text error:', err);
    throw new ApiError(500, 'Failed to load the rules');
  }

  // The daily budgets are checked last, after the per-IP limit and every 400
  // or 404, so they count only questions that will reach the model: one
  // abuser's per-IP refusals, or malformed requests, can't burn everyone's
  // budget. If the database can't answer, nothing would cap spend, so both
  // fail closed.
  const daily = await rateLimitRefusal(deps.dailyLimiter, 'global', {
    refusal: DAILY_LIMIT_REFUSAL,
    failClosed: true,
    defer,
    name: 'chat-daily',
  });
  if (daily) throw refuse(daily);
  await checkSpend(deps.spend);

  Sentry.setTag('game_slug', slug);
  Sentry.setContext('chat', { slug, messageLength: message.length, historyLength: history?.length ?? 0 });

  const deadline = Date.now() + (deps.budgetMs ?? MODEL_BUDGET_MS);
  let retried = false;
  for (;;) {
    const answered = new Answered(deps.spend, defer);
    try {
      const response = await deps.streamRulesAnswer({
        rulesText,
        message,
        history,
        timeoutMs: Math.max(0, deadline - Date.now()),
      });
      const chunks = response[Symbol.asyncIterator]();
      // Nothing is on the wire until the first chunk: a failure before it
      // can still be retried, or answered with a status.
      for (;;) {
        const next = await chunks.next();
        if (next.done) {
          answered.charge();
          return ending(answered.stop);
        }
        answered.take(next.value);
        if (next.value.text) return answer(next.value.text, chunks, answered);
      }
    } catch (err) {
      answered.charge();
      if (!retried && isTransient(err)) {
        retried = true;
        continue;
      }
      if (isSpentLimit(err)) {
        // Not a fault in the code: the Console's cap or the credit is spent.
        Sentry.captureMessage('rules chat: the Claude spend cap or credit is spent', 'warning');
        throw refuse({ status: 429, ...DAILY_LIMIT_REFUSAL });
      }
      await reportError('Claude API error:', err);
      throw new ApiError(500, 'Failed to generate response');
    }
  }
}

/**
 * Refuses a question once the month's or the day's spend is reached, and
 * fails closed: a meter that can't answer refuses with a 503. No meter (no
 * database configured: local dev, tests) allows it.
 */
async function checkSpend(spend: SpendMeter | null): Promise<void> {
  if (!spend) return;
  let allowed: boolean;
  try {
    allowed = await spend.allowed();
  } catch (err) {
    // As rateLimitRefusal does: reported, not awaited, as this runs only
    // while the database is unhealthy, a stream of requests.
    Sentry.captureException(err);
    throw new ApiError(503, 'Temporarily unavailable. Please try again later.');
  }
  if (!allowed) {
    countRefusal('chat-spend');
    throw refuse({ status: 429, ...DAILY_LIMIT_REFUSAL });
  }
}

/**
 * One attempt's answer as far as it has come: the tokens it has used and why
 * it stopped. Charged to the spend budget once, whether the answer finished,
 * failed or its reader went away, as the input is billed either way.
 */
class Answered {
  usage: TokenUsage = NO_USAGE;
  stop: string | undefined;
  refusal: string | null = null;
  private charged = false;
  private readonly spend: SpendMeter | null;
  private readonly defer: ((work: Promise<void>) => void) | undefined;

  constructor(spend: SpendMeter | null, defer?: (work: Promise<void>) => void) {
    this.spend = spend;
    this.defer = defer;
  }

  take(chunk: AnswerChunk): void {
    if (chunk.usage) this.usage = chunk.usage;
    if (chunk.stop !== undefined) {
      this.stop = chunk.stop;
      this.refusal = chunk.refusal ?? null;
      if (chunk.stop === 'refusal') {
        Sentry.captureMessage('rules chat: the model declined to answer', {
          level: 'warning',
          tags: { refusal_category: this.refusal ?? 'none' },
        });
      }
    }
  }

  charge(): void {
    if (this.charged || !this.spend) return;
    this.charged = true;
    // An answer that never said why it stopped (its reader left, or it
    // failed) may have written up to the cap already, which is billed, while
    // its usage still holds message_start's count: charge the cap, failing
    // closed, once its input is known.
    const usage =
      this.stop === undefined && this.usage.input > 0
        ? { ...this.usage, output: Math.max(this.usage.output, RULES_ASSISTANT_MAX_TOKENS) }
        : this.usage;
    const cost = answerCost(usage);
    if (cost === 0) return;
    const adding = this.spend.add(cost).catch((err: unknown) => void Sentry.captureException(err));
    if (this.defer) this.defer(adding);
    else void adding;
  }
}

/** What an answer that stopped says after its text, by the stop reason: a note, or nothing for a finished one. */
function noteFor(stop: string | undefined): string | null {
  if (stop === 'max_tokens') return CUT_OFF_NOTE;
  if (stop === 'refusal') return REFUSAL_NOTE;
  return null;
}

/** The stream for an answer that ended before any text: its note alone, or nothing. */
async function* ending(stop: string | undefined): AsyncGenerator<string> {
  const note = noteFor(stop);
  if (note) yield note.trimStart();
}

/**
 * The answer from its first chunk on, with a note after it when it ran out of
 * tokens or was declined; a failure partway ends it with the cut-off note.
 * Its spend is charged when it ends, however it ends.
 */
function answer(first: string, rest: AsyncIterator<AnswerChunk>, answered: Answered): AsyncGenerator<string> {
  const body = answerBody(first, rest, answered);
  const next = body.next.bind(body);
  const end = body.return.bind(body);
  let started = false;
  body.next = (...args: [] | [unknown]) => {
    started = true;
    return next(...args);
  };
  // A generator ended before its first next() never runs its finally, so the
  // model's stream would stay open and its spend uncharged: do both here.
  body.return = async (value: unknown) => {
    if (!started) {
      await rest.return?.();
      answered.charge();
    }
    return end(value);
  };
  return body;
}

async function* answerBody(
  first: string,
  rest: AsyncIterator<AnswerChunk>,
  answered: Answered,
): AsyncGenerator<string> {
  try {
    yield first;
    for (;;) {
      const next = await rest.next();
      if (next.done) break;
      answered.take(next.value);
      if (next.value.text) yield next.value.text;
    }
    const note = noteFor(answered.stop);
    if (note) yield note;
  } catch (err) {
    await reportError('Claude API error:', err);
    yield CUT_OFF_NOTE;
  } finally {
    // The reader went away (Yoga ends the stream early): stop the model too.
    await rest.return?.();
    answered.charge();
  }
}
