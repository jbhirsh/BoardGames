// The rules assistant (askRules, SSE): the rules of the game and `parts`, since add-ons crowd
// answers. Other rulebooks' names and history also go to Claude (#339). Caps: per-IP, daily
// questions and dollars (spend.ts). The only paid API, so those fail closed.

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

// Caps total history, not just count, against smuggled prompts. Sized from answer length so real
// chats fit; a flat 4000 would reject the turn after one full answer.
const MAX_HISTORY_CONTENT = RULES_ANSWER_TOKENS * MAX_HISTORY * 4;

// The most rulebooks a request can add: the Card Deck sends all twelve of its
// games' sheets.
const MAX_PARTS = 16;

// Marks a reply that fails partway, as a clean end would read as finished.
const CUT_OFF_NOTE = '\n\n_(Answer cut off — please try again.)_';

// Ends (or is) a reply the model declined to give, rendered as the cut-off
// note is.
const REFUSAL_NOTE = "\n\n_(The assistant can't answer that one — the rulebook below still can.)_";

// Of Vercel's 60 s, the model gets this, shared by both attempts, so a hang ends in our error
// path. The other 15 s cover rate limits and Sentry's flush.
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
 * Resolves at the first chunk with the stream. Refusals and Claude failures (one immediate
 * retry) throw ApiError first. Later failures end with CUT_OFF_NOTE. Token limits or declines
 * add a note.
 */
export async function askRules(
  deps: ChatDeps,
  ip: string,
  input: AskRulesInput,
  defer?: (work: Promise<void>) => void,
): Promise<AsyncGenerator<string>> {
  // The per-IP limit fails open: in an outage the daily check refuses. Failing closed too would
  // double 503s when slow.
  const perIp = await rateLimitRefusal(deps.limiter, ip, { defer, name: 'chat-per-ip' });
  if (perIp) throw refuse(perIp);

  const { slug, message } = input;
  if (!SLUG_RE.test(slug)) throw new ApiError(400, 'slug is required');

  // Sibling rulebooks to read too. Each picks a row, so is shape-checked; repeats would resend to a paid model.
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

  // Daily budgets are checked last, so only questions reaching the model count, and abuse or bad
  // requests can't burn them. Without the database both fail closed.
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
      // Nothing is on the wire until the first chunk, so a failure can still retry or set a status.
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
 * Refuses once month or day spend is reached; a failing meter gives 503. No meter (dev) allows.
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

/** An attempt's tokens and stop reason, charged once however it ends: input is billed either way. */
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
    // With no stop reason (reader left or failed), output may reach the cap unreported: charge the cap.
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

/** The note after a stopped answer, by stop reason, or null. */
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

/** The answer from its first chunk, with a note if cut short or declined. Spend is charged however it ends. */
function answer(first: string, rest: AsyncIterator<AnswerChunk>, answered: Answered): AsyncGenerator<string> {
  const body = answerBody(first, rest, answered);
  const next = body.next.bind(body);
  const end = body.return.bind(body);
  let started = false;
  body.next = (...args: [] | [unknown]) => {
    started = true;
    return next(...args);
  };
  // A generator ended before its first next() skips finally, so close the model's stream and charge here.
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
