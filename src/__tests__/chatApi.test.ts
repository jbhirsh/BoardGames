// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@sentry/node', () => ({
  init: vi.fn(),
  setTag: vi.fn(),
  setContext: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  logger: { info: vi.fn() },
  flush: vi.fn(async () => true),
}));

import * as Sentry from '@sentry/node';
import { NoRulesText, RULES_ANSWER_TOKENS, RULES_ASSISTANT_MAX_TOKENS } from '../../api/_lib/rulesAssistant';
import type { AnswerChunk } from '../../api/_lib/rulesAssistant';
import { askRules, MAX_HISTORY, type ChatDeps } from '../../api/_resolvers/chat';
import { answerCost } from '../../api/_lib/spend';
import { ApiError } from '../../api/_resolvers/errors';
import type { RateLimiter } from '../../api/_lib/rateLimit';
import { HISTORY_SENT } from '../components/RulesChat';
import { refusing, sseEvents, testApi, type GqlError, type TestApi } from './helpers/api';

const ASK =
  'subscription Ask($slug: String!, $message: String!, $history: [HistoryEntry!], $parts: [String!]) { askRules(slug: $slug, message: $message, history: $history, parts: $parts) }';

async function* fakeStream(...texts: (string | undefined)[]) {
  for (const text of texts) yield { text };
}

interface Event {
  data?: { askRules?: string } | null;
  errors?: GqlError[];
}

function chatApi(chat: Partial<ChatDeps> = {}) {
  const streamRulesAnswer = vi.fn<ChatDeps['streamRulesAnswer']>(async () => fakeStream('Hello'));
  const assembleRulesText = vi.fn<ChatDeps['assembleRulesText']>(async () => 'the rules');
  const api = testApi((d) => ({ chat: { ...d.chat, streamRulesAnswer, assembleRulesText, ...chat } }));
  return { api, streamRulesAnswer, assembleRulesText };
}

/** Asks over server-sent events, as the rules chat does: the status, the text chunks and any error. */
async function ask(api: TestApi, variables: Record<string, unknown>, ip = '1.2.3.4') {
  const res = await api.fetch('/api/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'text/event-stream', 'x-real-ip': ip },
    body: JSON.stringify({ query: ASK, variables }),
  });
  const text = await res.text();
  const events = sseEvents(text) as Event[];
  return {
    status: res.status,
    contentType: res.headers.get('content-type'),
    chunks: events.flatMap((e) => (e.data?.askRules !== undefined ? [e.data.askRules] : [])),
    error: events.flatMap((e) => e.errors ?? [])[0],
    complete: text.includes('event: complete'),
  };
}

const question = { slug: 'catan', message: 'hi' };

describe('askRules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('streams the answer one chunk per event, skipping empty ones, then completes', async () => {
    const { api, streamRulesAnswer } = chatApi();
    streamRulesAnswer.mockResolvedValue(fakeStream('2-4 ', undefined, 'players'));
    const res = await ask(api, { slug: 'catan', message: 'How many players?' });
    expect(res.status).toBe(200);
    expect(res.contentType).toContain('text/event-stream');
    expect(res.chunks).toEqual(['2-4 ', 'players']);
    expect(res.complete).toBe(true);
    expect(streamRulesAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ rulesText: 'the rules', message: 'How many players?' }),
    );
  });

  it('completes with no chunks when the answer is empty', async () => {
    const { api, streamRulesAnswer } = chatApi();
    streamRulesAnswer.mockResolvedValue(fakeStream(undefined, ''));
    const res = await ask(api, question);
    expect(res.status).toBe(200);
    expect(res.chunks).toEqual([]);
    expect(res.complete).toBe(true);
  });

  it('stops with no further work when rate limited', async () => {
    const { api, streamRulesAnswer } = chatApi({ limiter: refusing() });
    const res = await ask(api, question);
    expect(res.status).toBe(429);
    expect(res.error).toMatchObject({
      message: 'Too many requests. Please slow down.',
      extensions: { code: 'RATE_LIMITED' },
    });
    expect(streamRulesAnswer).not.toHaveBeenCalled();
    expect(Sentry.logger.info).toHaveBeenCalledExactlyOnceWith('rate limit refused', { limiter: 'chat-per-ip' });
  });

  it('rejects a slug that is not a clean identifier (path traversal guard), or none', async () => {
    const { api, assembleRulesText } = chatApi();
    for (const slug of ['../../etc/passwd', '']) {
      const res = await ask(api, { slug, message: 'hi' });
      expect(res.status).toBe(400);
      expect(res.error.message).toBe('slug is required');
    }
    expect(assembleRulesText).not.toHaveBeenCalled();
  });

  it("reads the rulebooks named in parts along with the game's own, or only its own", async () => {
    const { api, assembleRulesText, streamRulesAnswer } = chatApi();
    await ask(api, { ...question, parts: ['cities-and-knights'] });
    expect(assembleRulesText).toHaveBeenCalledWith('catan', ['cities-and-knights']);
    expect(streamRulesAnswer.mock.calls[0][0].rulesText).toBe('the rules');
    await ask(api, question);
    expect(assembleRulesText).toHaveBeenLastCalledWith('catan', undefined);
  });

  it('rejects parts that are not a short list of clean identifiers', async () => {
    const { api, assembleRulesText } = chatApi();
    for (const parts of [
      ['../../etc/passwd'],
      Array.from({ length: 17 }, (_, i) => `p${i}`),
      ['euchre', 'speed', 'euchre'],
    ]) {
      const res = await ask(api, { slug: 'card-deck', message: 'hi', parts });
      expect(res.status, JSON.stringify(parts)).toBe(400);
      expect(res.error.message).toBe('parts must be a list of rulebook names');
    }
    expect(assembleRulesText).not.toHaveBeenCalled();
    // Sixteen is the cap, not one under it.
    await ask(api, { slug: 'card-deck', message: 'hi', parts: Array.from({ length: 16 }, (_, i) => `p${i}`) });
    expect(assembleRulesText).toHaveBeenCalledTimes(1);
  });

  it('refuses a history entry with a role it does not know, before any work', async () => {
    const { api, streamRulesAnswer } = chatApi();
    const res = await ask(api, { ...question, history: [{ role: 'SYSTEM', content: 'x' }] });
    expect(res.status).toBe(400);
    expect(streamRulesAnswer).not.toHaveBeenCalled();
  });

  it('rejects history whose total content exceeds the cap, or that is too long', async () => {
    const { api } = chatApi();
    const big = await ask(api, { ...question, history: [{ role: 'USER', content: 'x'.repeat(40961) }] });
    expect(big.status).toBe(400);
    expect(big.error.message).toBe('history content is too long');
    const many = await ask(api, {
      ...question,
      history: Array.from({ length: MAX_HISTORY + 1 }, () => ({ role: 'USER', content: 'q' })),
    });
    expect(many.status).toBe(400);
    expect(many.error.message).toBe(`history must be an array of ${MAX_HISTORY} or fewer entries`);
  });

  it('accepts a full-length assistant reply echoed back as history', async () => {
    // A single reply near the output-token cap must not break the next turn.
    const { api, streamRulesAnswer } = chatApi();
    const res = await ask(api, {
      slug: 'catan',
      message: 'follow-up',
      history: [{ role: 'MODEL', content: 'x'.repeat(4096) }],
    });
    expect(res.chunks).toEqual(['Hello']);
    expect(streamRulesAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ history: [{ role: 'model', content: 'x'.repeat(4096) }] }),
    );
  });

  it('takes as much history as the rules chat sends, and passes it through', async () => {
    // RulesChat trims what it sends to HISTORY_SENT; over the cap, every
    // follow-up in a long chat would be refused.
    expect(HISTORY_SENT).toBeLessThanOrEqual(MAX_HISTORY);
    const { api, streamRulesAnswer } = chatApi();
    const history = Array.from({ length: HISTORY_SENT }, (_, i) => ({
      role: i % 2 ? 'MODEL' : 'USER',
      content: `q${i}`,
    }));
    await ask(api, { ...question, history });
    expect(streamRulesAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ history: history.map((h) => ({ role: h.role.toLowerCase(), content: h.content })) }),
    );
  });

  it('returns 400 when the message is blank or over 500 characters, and takes exactly 500', async () => {
    const { api } = chatApi();
    expect((await ask(api, { slug: 'catan', message: '   ' })).error.message).toBe('message is required');
    const long = await ask(api, { slug: 'catan', message: 'x'.repeat(501) });
    expect(long.status).toBe(400);
    expect(long.error.message).toBe('message must be 500 characters or less');
    // Boundary: only >500 is rejected.
    expect((await ask(api, { slug: 'catan', message: 'x'.repeat(500) })).chunks).toEqual(['Hello']);
  });

  it('returns 404 when no rules text exists for the slug', async () => {
    const { api, assembleRulesText } = chatApi();
    assembleRulesText.mockRejectedValue(new NoRulesText('unknown-game'));
    const res = await ask(api, { slug: 'unknown-game', message: 'hi' });
    expect(res.status).toBe(404);
    expect(res.error).toMatchObject({ message: 'Rules not found for this game', extensions: { code: 'NOT_FOUND' } });
    expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
  });

  it('returns 500, and reports it, when the rules text cannot be read: a database error is no missing game', async () => {
    const boom = new Error('database is down');
    const { api, assembleRulesText, streamRulesAnswer } = chatApi();
    assembleRulesText.mockRejectedValue(boom);
    const res = await ask(api, { slug: 'catan', message: 'hi' });
    expect(res.status).toBe(500);
    expect(res.error).toMatchObject({ message: 'Failed to load the rules' });
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
    expect(streamRulesAnswer).not.toHaveBeenCalled();
  });

  it('returns 500 and reports to Sentry when the pipeline fails', async () => {
    const boom = new Error('claude down');
    const { api, streamRulesAnswer } = chatApi();
    streamRulesAnswer.mockRejectedValue(boom);
    const res = await ask(api, question);
    expect(res.status).toBe(500);
    expect(res.error.message).toBe('Failed to generate response');
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
  });

  // Anthropic failing for a moment (a 529 is overloaded, or any other 5xx,
  // or a dropped connection) gets one retry, at once, with no pause: the
  // shared rules ban a wait, and the SDK's own retries (which pause) are off.
  describe('when Anthropic fails for a moment', () => {
    const overloaded = Object.assign(new Error('Overloaded'), { status: 529, type: 'overloaded_error' });

    it('retries once at once and streams the answer', async () => {
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockRejectedValueOnce(overloaded).mockResolvedValueOnce(fakeStream('Hello'));
      const res = await ask(api, question);
      expect(streamRulesAnswer).toHaveBeenCalledTimes(2);
      expect(res.chunks).toEqual(['Hello']);
      expect(res.status).toBe(200);
      expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
    });

    it("gives both attempts one shared time budget, under the function's 60 s limit", async () => {
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockRejectedValueOnce(overloaded).mockResolvedValueOnce(fakeStream('Hello'));
      await ask(api, question);
      const [first, second] = streamRulesAnswer.mock.calls.map(([o]) => o.timeoutMs ?? 0);
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThanOrEqual(45_000);
      expect(second).toBeLessThanOrEqual(first);
    });

    it('returns 500 and reports once when the retry fails too', async () => {
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockRejectedValue(overloaded);
      const res = await ask(api, question);
      expect(streamRulesAnswer).toHaveBeenCalledTimes(2);
      expect(res.status).toBe(500);
      expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(overloaded);
    });

    it('does not retry other errors, a timeout, or a rejection that is not an error object', async () => {
      for (const rejection of [
        Object.assign(new Error('bad request'), { status: 400, type: 'invalid_request_error' }),
        Object.assign(new Error('rate limited'), { status: 429, type: 'rate_limit_error' }),
        Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' }),
        undefined,
      ]) {
        const { api, streamRulesAnswer } = chatApi();
        streamRulesAnswer.mockRejectedValue(rejection);
        const res = await ask(api, question);
        expect(streamRulesAnswer).toHaveBeenCalledTimes(1);
        expect(res.status).toBe(500);
        expect(vi.mocked(Sentry.captureException)).toHaveBeenLastCalledWith(rejection);
      }
    });

    it('retries a stream that fails overloaded before its first chunk', async () => {
      async function* failing(): AsyncGenerator<{ text: string }> {
        yield* [];
        throw overloaded;
      }
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockResolvedValueOnce(failing()).mockResolvedValueOnce(fakeStream('Hello'));
      expect((await ask(api, question)).chunks).toEqual(['Hello']);
    });

    it('does not retry once the answer has started', async () => {
      async function* failing() {
        yield { text: 'Each player ' };
        throw overloaded;
      }
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockResolvedValue(failing());
      const res = await ask(api, question);
      expect(streamRulesAnswer).toHaveBeenCalledTimes(1);
      expect(res.chunks).toEqual(['Each player ', '\n\n_(Answer cut off — please try again.)_']);
    });
  });

  // A spent cap or credit is money, not a fault: the chat says it's resting,
  // as at its own daily cap, matched on the error's type and code.
  it('answers a spent spend cap or credit as the daily cap, reported as a warning, not an error', async () => {
    for (const spent of [
      Object.assign(new Error('billing'), { status: 402, type: 'billing_error' }),
      Object.assign(new Error('tier cap'), {
        status: 429,
        type: 'rate_limit_error',
        errorCode: 'enforced_spend_limit_reached',
      }),
      Object.assign(new Error('contract'), { status: 429, errorCode: 'contract_spend_limit_reached' }),
      Object.assign(new Error('linked'), { status: 402, errorCode: 'linked_organization_spend_limit_reached' }),
    ]) {
      vi.clearAllMocks();
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockRejectedValue(spent);
      const res = await ask(api, question);
      expect(res.status).toBe(429);
      expect(res.error).toMatchObject({ extensions: { code: 'DAILY_LIMIT' } });
      expect(streamRulesAnswer).toHaveBeenCalledTimes(1);
      expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
      expect(vi.mocked(Sentry.captureMessage)).toHaveBeenCalledWith(
        'rules chat: the Claude spend cap or credit is spent',
        'warning',
      );
    }
  });

  describe('when the answer stops short', () => {
    const CUT_OFF = '\n\n_(Answer cut off — please try again.)_';
    const DECLINED = "\n\n_(The assistant can't answer that one — the rulebook below still can.)_";

    it('ends an answer that ran out of tokens with the cut-off note', async () => {
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockResolvedValue(
        (async function* () {
          yield { text: 'Each player ' };
          yield { stop: 'max_tokens' };
        })(),
      );
      expect((await ask(api, question)).chunks).toEqual(['Each player ', CUT_OFF]);
    });

    it('ends a declined answer with its note, reporting the category as a warning', async () => {
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockResolvedValue(
        (async function* () {
          yield { text: 'Well, ' };
          yield { stop: 'refusal', refusal: 'cyber' };
        })(),
      );
      expect((await ask(api, question)).chunks).toEqual(['Well, ', DECLINED]);
      expect(vi.mocked(Sentry.captureMessage)).toHaveBeenCalledWith('rules chat: the model declined to answer', {
        level: 'warning',
        tags: { refusal_category: 'cyber' },
      });
    });

    it('answers with the note alone when it stopped before any text', async () => {
      for (const [stop, note] of [
        ['max_tokens', CUT_OFF],
        ['refusal', DECLINED],
      ] as const) {
        const { api, streamRulesAnswer } = chatApi();
        streamRulesAnswer.mockResolvedValue(
          (async function* () {
            yield { stop };
          })(),
        );
        const res = await ask(api, question);
        expect(res.status).toBe(200);
        expect(res.chunks).toEqual([note.trimStart()]);
      }
    });

    it('adds nothing after an answer that finished', async () => {
      const { api, streamRulesAnswer } = chatApi();
      streamRulesAnswer.mockResolvedValue(
        (async function* () {
          yield { text: 'Done.' };
          yield { stop: 'end_turn' };
        })(),
      );
      expect((await ask(api, question)).chunks).toEqual(['Done.']);
    });
  });

  // Once the first chunk is out the 200 and its headers are sent, so a
  // status can no longer be set; the stream ends with a note instead, so
  // the partial reply doesn't read as a finished answer.
  it('ends a reply already streaming with a cut-off note when the pipeline fails mid-stream', async () => {
    const boom = new Error('stream reset');
    async function* failing() {
      yield { text: 'Each player ' };
      throw boom;
    }
    const { api, streamRulesAnswer } = chatApi();
    streamRulesAnswer.mockResolvedValue(failing());
    const res = await ask(api, question);
    expect(res.status).toBe(200);
    expect(res.chunks).toEqual(['Each player ', '\n\n_(Answer cut off — please try again.)_']);
    expect(res.error).toBeUndefined();
    expect(res.complete).toBe(true);
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
  });

  it('still returns 500 when the stream fails before its first chunk', async () => {
    const boom = new Error('blocked');
    async function* failing(): AsyncGenerator<{ text: string }> {
      yield* [];
      throw boom;
    }
    const { api, streamRulesAnswer } = chatApi();
    streamRulesAnswer.mockResolvedValue(failing());
    const res = await ask(api, question);
    expect(res.status).toBe(500);
    expect(res.error.message).toBe('Failed to generate response');
    expect(res.chunks).toEqual([]);
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(boom);
  });

  it('stops reading the model when the reader goes away', async () => {
    const closed = vi.fn();
    async function* endless() {
      try {
        for (;;) {
          yield { text: 'more ' };
          // A turn of the event loop between chunks, not a wait.
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      } finally {
        closed();
      }
    }
    const { api, streamRulesAnswer } = chatApi();
    streamRulesAnswer.mockResolvedValue(endless());
    const res = await api.fetch('/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({ query: ASK, variables: question }),
    });
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    await vi.waitFor(() => expect(closed).toHaveBeenCalled());
  });
});

describe('the rules assistant daily cap', () => {
  // The limiters' counters, faked in memory: each (name, key) bucket allows
  // its budget and doesn't count a refused request. A name in `down` makes
  // that limiter's limit() calls throw, as an unreachable database does.
  const down = new Set<string>();
  const counts = new Map<string, number>();
  const limiter = (name: string, requests: number): RateLimiter => ({
    async limit(key: string) {
      if (down.has(name)) throw new Error('database down');
      const bucket = `${name}:${key}`;
      const used = counts.get(bucket) ?? 0;
      if (used >= requests) return { success: false };
      counts.set(bucket, used + 1);
      return { success: true };
    },
  });
  const capped = () => chatApi({ limiter: limiter('chat', 10), dailyLimiter: limiter('chat-global', 500) });

  beforeEach(() => {
    down.clear();
    counts.clear();
    vi.clearAllMocks();
  });

  it('trips after the budget is spent, across different IPs', async () => {
    const { api, streamRulesAnswer } = capped();
    for (let i = 0; i < 500; i++) {
      expect((await ask(api, question, `10.0.${i >> 8}.${i & 255}`)).status).toBe(200);
    }
    const res = await ask(api, question, '192.168.1.1');
    expect(res.status).toBe(429);
    expect(res.error).toMatchObject({
      message: 'The rules assistant has reached its limit for today. The rulebook still works.',
      extensions: { code: 'DAILY_LIMIT' },
    });
    expect(streamRulesAnswer).toHaveBeenCalledTimes(500);
  });

  it('still limits each IP per minute, and those refusals spend none of the daily budget', async () => {
    const { api } = capped();
    for (let i = 0; i < 10; i++) expect((await ask(api, question)).status).toBe(200);
    const res = await ask(api, question);
    expect(res.status).toBe(429);
    expect(res.error).toMatchObject({
      message: 'Too many requests. Please slow down.',
      extensions: { code: 'RATE_LIMITED' },
    });
    expect(counts.get('chat-global:global')).toBe(10);
    expect((await ask(api, question, '5.6.7.8')).status).toBe(200);
  });

  it('spends none of the budget on a malformed request, or a game with no rules', async () => {
    const { api, assembleRulesText } = capped();
    expect((await ask(api, { slug: 'catan', message: '' })).status).toBe(400);
    assembleRulesText.mockRejectedValueOnce(new NoRulesText('catan'));
    expect((await ask(api, question)).status).toBe(404);
    expect(counts.has('chat-global:global')).toBe(false);
  });

  it('refuses chat when the database is down, without asking the model', async () => {
    const { api, streamRulesAnswer } = capped();
    down.add('chat').add('chat-global');
    const res = await ask(api, question);
    expect(res.status).toBe(503);
    expect(res.error).toMatchObject({ extensions: { code: 'UNAVAILABLE' } });
    expect(streamRulesAnswer).not.toHaveBeenCalled();
  });

  it('fails open at the per-IP check, leaving the daily check to refuse', async () => {
    const { api, streamRulesAnswer } = capped();
    down.add('chat');
    expect((await ask(api, question)).status).toBe(200);
    expect(streamRulesAnswer).toHaveBeenCalledTimes(1);
  });

  it('fails closed at the daily check, even when the per-IP check answered', async () => {
    const { api, streamRulesAnswer } = capped();
    down.add('chat-global');
    expect((await ask(api, question)).status).toBe(503);
    expect(streamRulesAnswer).not.toHaveBeenCalled();
  });

  it('lets votes and suggestions through when the database is down', async () => {
    const broken = limiter('down', 1);
    down.add('down');
    const api = testApi((d) => ({
      limiters: { votes: broken, suggest: broken },
      suggestions: { ...d.suggestions, mailer: null },
    }));
    // Each answer is the resolver's own, past the limiter.
    expect((await api.run('{ wishlistVotes(ids: []) { myVotes } }')).errors[0].message).toBe('ids is required');
    expect((await api.run('mutation { suggestGame(game: "Azul", name: "Sam") { id } }')).errors[0].message).toBe(
      'Suggestions are not open yet',
    );
  });
});

describe('the rules assistant spend budget', () => {
  /** A meter faked in memory: it allows until `spent` reaches `budget`, and records each charge. */
  function meter(budget = Infinity, opts: { down?: boolean } = {}) {
    const added: number[] = [];
    const spend = {
      spent: 0,
      allowed: vi.fn(async () => {
        if (opts.down) throw new Error('database down');
        return spend.spent < budget;
      }),
      add: vi.fn(async (micros: number) => {
        added.push(micros);
        spend.spent += micros;
      }),
    };
    return { spend, added };
  }

  const usage = (input: number, output: number) => ({ input, cacheWrite: 0, cacheRead: 0, output });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("charges an answer's cost, from its usage, once it ends", async () => {
    const { spend, added } = meter();
    const { api, streamRulesAnswer } = chatApi({ spend });
    streamRulesAnswer.mockResolvedValue(
      (async function* () {
        yield { usage: usage(10_000, 1) };
        yield { text: 'Seven.' };
        yield { usage: usage(10_000, 200), stop: 'end_turn' };
      })(),
    );
    await ask(api, question);
    // 10,000 input at $2 and 200 output at $10 a million tokens, in micro-dollars.
    await vi.waitFor(() => expect(added).toEqual([22_000]));
    expect(api.deferred.length).toBeGreaterThan(0);
  });

  it('refuses once the budget is spent, as the daily cap does, without asking the model', async () => {
    const { spend } = meter(1000);
    spend.spent = 1000;
    const { api, streamRulesAnswer } = chatApi({ spend });
    const res = await ask(api, question);
    expect(res.status).toBe(429);
    expect(res.error).toMatchObject({ extensions: { code: 'DAILY_LIMIT' } });
    expect(streamRulesAnswer).not.toHaveBeenCalled();
    expect(Sentry.logger.info).toHaveBeenCalledExactlyOnceWith('rate limit refused', { limiter: 'chat-spend' });
  });

  it('fails closed when the meter cannot answer', async () => {
    const { spend } = meter(Infinity, { down: true });
    const { api, streamRulesAnswer } = chatApi({ spend });
    const res = await ask(api, question);
    expect(res.status).toBe(503);
    expect(streamRulesAnswer).not.toHaveBeenCalled();
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalled();
  });

  it('charges the input and the output cap when the reader goes away before the end, failing closed', async () => {
    const { spend, added } = meter();
    async function* endless() {
      yield { usage: usage(20_000, 1) };
      for (;;) {
        yield { text: 'more ' };
        // A turn of the event loop between chunks, not a wait.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    const { api, streamRulesAnswer } = chatApi({ spend });
    streamRulesAnswer.mockResolvedValue(endless());
    const res = await api.fetch('/api/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({ query: ASK, variables: question }),
    });
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    // 20,000 input at $2 and the 4096-token cap at $10 a million, in micro-dollars.
    await vi.waitFor(() => expect(added).toEqual([80_960]));
  });

  it('charges each attempt, the failed one at its output cap and the retry as it used', async () => {
    const { spend, added } = meter();
    const overloaded = Object.assign(new Error('Overloaded'), { status: 529 });
    async function* failing() {
      yield { usage: usage(1000, 0) };
      throw overloaded;
    }
    const { api, streamRulesAnswer } = chatApi({ spend });
    streamRulesAnswer.mockResolvedValueOnce(failing()).mockResolvedValueOnce(
      (async function* () {
        yield { usage: usage(1000, 0) };
        yield { text: 'Hi' };
        yield { usage: usage(1000, 10), stop: 'end_turn' };
      })(),
    );
    expect((await ask(api, question)).chunks).toEqual(['Hi']);
    await vi.waitFor(() => expect(added).toEqual([42_960, 2100]));
  });

  it('reports a charge that fails, and still answers', async () => {
    const { spend } = meter();
    const failed = new Error('write failed');
    spend.add.mockRejectedValue(failed);
    const { api, streamRulesAnswer } = chatApi({ spend });
    streamRulesAnswer.mockResolvedValue(
      (async function* () {
        yield { usage: usage(1000, 0) };
        yield { text: 'Hello' };
      })(),
    );
    expect((await ask(api, question)).chunks).toEqual(['Hello']);
    await vi.waitFor(() => expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(failed));
  });

  it('charges nothing for an answer that used no tokens', async () => {
    const { spend } = meter();
    const { api } = chatApi({ spend });
    await ask(api, question);
    expect(spend.add).not.toHaveBeenCalled();
  });
});

// askRules called as the resolver calls it, so what the API's own typed
// arguments keep out (a history entry that is not an object, a part that is
// not a string) and what it adds (a deferred charge) can be seen.
describe('askRules called directly', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const usage = (input: number, output: number) => ({ input, cacheWrite: 0, cacheRead: 0, output });

  function direct(
    chunks: AnswerChunk[] | (() => AsyncIterable<AnswerChunk>) = [{ text: 'Hello' }],
    over: Partial<ChatDeps> = {},
  ) {
    const streamRulesAnswer = vi.fn<ChatDeps['streamRulesAnswer']>(async () =>
      typeof chunks === 'function'
        ? chunks()
        : (async function* () {
            yield* chunks;
          })(),
    );
    const deps: ChatDeps = {
      limiter: null,
      dailyLimiter: null,
      spend: null,
      assembleRulesText: async () => 'the rules',
      streamRulesAnswer,
      ...over,
    };
    return { deps, streamRulesAnswer };
  }

  async function collect(stream: Promise<AsyncGenerator<string>>) {
    const out: string[] = [];
    for await (const chunk of await stream) out.push(chunk);
    return out;
  }

  const refusal = (promise: Promise<unknown>) =>
    promise.then(
      () => {
        throw new Error('expected a refusal');
      },
      (err: unknown) => {
        if (err instanceof ApiError) return [err.status, err.message];
        throw err;
      },
    );

  it('refuses a history entry that is not an object, or has a bad role or content, whatever the others are', async () => {
    const { deps, streamRulesAnswer } = direct();
    const bad: unknown[] = [
      null,
      undefined,
      'user',
      5,
      { role: 'system', content: 'x' },
      { role: 'user', content: 5 },
      { role: 'user' },
      { content: 'x' },
    ];
    for (const entry of bad) {
      const history = [{ role: 'user', content: 'fine' }, entry];
      expect(
        await refusal(askRules(deps, 'ip', { slug: 'catan', message: 'hi', history })),
        JSON.stringify(entry) ?? 'undefined',
      ).toEqual([400, 'each history entry needs a valid role and string content']);
    }
    expect(streamRulesAnswer).not.toHaveBeenCalled();
  });

  it('takes both roles, exactly MAX_HISTORY entries, and exactly the most content a history may hold', async () => {
    const { deps, streamRulesAnswer } = direct();
    const most = RULES_ANSWER_TOKENS * MAX_HISTORY * 4;
    const history = Array.from({ length: MAX_HISTORY }, (_, i) => ({
      role: i % 2 ? 'model' : 'user',
      content: 'x'.repeat(most / MAX_HISTORY),
    }));
    await collect(askRules(deps, 'ip', { slug: 'catan', message: 'hi', history }));
    expect(streamRulesAnswer.mock.calls[0][0].history).toEqual(history);
    expect(
      await refusal(
        askRules(deps, 'ip', {
          slug: 'catan',
          message: 'hi',
          history: [...history.slice(1), { role: 'user', content: 'x'.repeat(most / MAX_HISTORY + 1) }],
        }),
      ),
    ).toEqual([400, 'history content is too long']);
  });

  it('refuses a list of parts when any one is not a rulebook name, or not a string at all', async () => {
    const { deps } = direct();
    for (const parts of [['catan', '../bad'], ['../bad', 'catan'], ['catan', 5], [5]]) {
      expect(await refusal(askRules(deps, 'ip', { slug: 'catan', message: 'hi', parts }))).toEqual([
        400,
        'parts must be a list of rulebook names',
      ]);
    }
  });

  it('hands the limiter the request’s defer, and tells Sentry the game and the question’s size', async () => {
    const limiter = { limit: vi.fn(async () => ({ success: true })) };
    const { deps } = direct([{ text: 'Hi' }], { limiter });
    const defer = vi.fn();
    const history = [
      { role: 'user', content: 'a' },
      { role: 'model', content: 'b' },
    ];
    await collect(askRules(deps, 'ip', { slug: 'catan', message: 'How many?', history }, defer));
    expect(limiter.limit).toHaveBeenCalledWith('ip', defer);
    expect(Sentry.setTag).toHaveBeenCalledWith('game_slug', 'catan');
    expect(Sentry.setContext).toHaveBeenCalledWith('chat', { slug: 'catan', messageLength: 9, historyLength: 2 });
    await collect(askRules(deps, 'ip', { slug: 'catan', message: 'hi' }, defer));
    expect(Sentry.setContext).toHaveBeenLastCalledWith('chat', { slug: 'catan', messageLength: 2, historyLength: 0 });
  });

  it('yields only the text, whatever comes between it and the end, and the note after a stop a later chunk does not unsay', async () => {
    const { deps } = direct([
      { text: 'a' },
      { text: undefined },
      { text: '' },
      { stop: 'max_tokens' },
      { usage: usage(1, 1) },
      { text: 'b' },
    ]);
    expect(await collect(askRules(deps, 'ip', { slug: 'catan', message: 'hi' }))).toEqual([
      'a',
      'b',
      '\n\n_(Answer cut off — please try again.)_',
    ]);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('yields nothing at all for an answer with no text that finished or never said why it stopped', async () => {
    for (const chunks of [[], [{ stop: 'end_turn' }], [{ text: '' }]]) {
      const { deps } = direct(chunks);
      expect(await collect(askRules(deps, 'ip', { slug: 'catan', message: 'hi' }))).toEqual([]);
    }
  });

  it('charges with no defer to hand it to, and with no meter to charge at all, and ends a stream that cannot be returned', async () => {
    const added: number[] = [];
    const spend = { allowed: async () => true, add: vi.fn(async (micros: number) => void added.push(micros)) };
    const chunks = [{ usage: usage(10_000, 1) }, { text: 'Seven.' }, { usage: usage(10_000, 200), stop: 'end_turn' }];
    expect(await collect(askRules(direct(chunks, { spend }).deps, 'ip', { slug: 'catan', message: 'hi' }))).toEqual([
      'Seven.',
    ]);
    await vi.waitFor(() => expect(added).toEqual([22_000]));
    // No meter: the same answer is simply not charged.
    expect(await collect(askRules(direct(chunks).deps, 'ip', { slug: 'catan', message: 'hi' }))).toEqual(['Seven.']);
    // A stream with no `return`, as a plain iterator has none.
    const plain = () => {
      const queue = [{ text: 'Plain' }];
      return {
        [Symbol.asyncIterator]: () => ({
          next: async () =>
            queue.length ? { done: false as const, value: queue.shift()! } : { done: true as const, value: undefined },
        }),
      };
    };
    expect(await collect(askRules(direct(plain).deps, 'ip', { slug: 'catan', message: 'hi' }))).toEqual(['Plain']);
  });

  it('charges an answer that ended with no text at all, as it used', async () => {
    const added: number[] = [];
    const spend = { allowed: async () => true, add: vi.fn(async (micros: number) => void added.push(micros)) };
    const { deps } = direct([{ usage: usage(10_000, 200), stop: 'end_turn' }], { spend });
    const defer = vi.fn();
    expect(await collect(askRules(deps, 'ip', { slug: 'catan', message: 'hi' }, defer))).toEqual([]);
    expect(added).toEqual([22_000]);
    expect(defer).toHaveBeenCalledTimes(1);
  });

  it('charges the output it used, when over the cap, for an answer that never said why it stopped', async () => {
    const added: number[] = [];
    const spend = { allowed: async () => true, add: vi.fn(async (micros: number) => void added.push(micros)) };
    const { deps } = direct([{ usage: usage(20_000, RULES_ASSISTANT_MAX_TOKENS + 10) }], { spend });
    await collect(askRules(deps, 'ip', { slug: 'catan', message: 'hi' }));
    expect(added).toEqual([answerCost(usage(20_000, RULES_ASSISTANT_MAX_TOKENS + 10))]);
  });
  it('closes the model stream and charges what it used when the reader ends the answer before reading any of it', async () => {
    const added: number[] = [];
    const spend = { allowed: async () => true, add: vi.fn(async (micros: number) => void added.push(micros)) };
    const closed = vi.fn();
    const stream = () => {
      const queue: AnswerChunk[] = [{ usage: usage(10_000, 1) }, { text: 'Seven.' }];
      return {
        [Symbol.asyncIterator]: () => ({
          next: async () =>
            queue.length ? { done: false as const, value: queue.shift()! } : { done: true as const, value: undefined },
          return: async () => {
            closed();
            return { done: true as const, value: undefined };
          },
        }),
      };
    };
    const answer = await askRules(direct(stream, { spend }).deps, 'ip', { slug: 'catan', message: 'hi' });
    // Yoga ending the stream (a client that went away) before its first pull.
    expect(await answer.return(undefined)).toEqual({ done: true, value: undefined });
    expect(closed).toHaveBeenCalledTimes(1);
    expect(added).toEqual([answerCost(usage(10_000, RULES_ASSISTANT_MAX_TOKENS))]);
  });
});
