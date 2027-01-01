import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ART_MAX_AGE, blobBaseUrl, type FileStoreDeps } from './_lib/blobFiles.js';
import { fetchCovers } from './_lib/editions.js';
import { ART_BUDGET_MS, downloadArt, locateArt, storeFailure, toBoxArt, type ArtDeps } from './_lib/boxArt.js';
import { bggSpelling, fetchBggItem, lookupById, lookupGame, lookupRpgFamily, searchGames } from './_lib/bgg.js';
import { isJsonRequest } from './_lib/json.js';
import { ownerEmail, baseUrl, resendMailer, type Mailer } from './_lib/mail.js';
import { CLAUDE_MAX_RETRIES } from './_lib/claude.js';
import { getLimiter, getSpendMeter, type RateLimiter, type SpendMeter } from './_lib/rateLimit.js';
import { database } from './_db/client.js';
import { rulesTextReader } from './_db/rulesText.js';
import { assembleRulesText, loadClaude, streamRulesAnswer } from './_lib/rulesAssistant.js';
import { requestCards } from './_lib/cardDraft.js';
import { requestBacks } from './_lib/cardBacks.js';
import { requestDraft } from './_lib/writeUp.js';
import { fillInWork } from './_fillInServer.js';
import { realAwardSearch } from './_lib/awardSearch.js';
import { flushSentry, initSentry, instrumentClaude, reportError, tagSynthetic } from './_lib/sentry.js';
import { spendBudget } from './_lib/spend.js';
import { markLoaded, phase, phaseSync, serverTimingHeader, timeRequest, type Timing } from './_lib/timing.js';
import { CHAT_DAILY_LIMIT } from './_resolvers/chat.js';
import type { ApiDeps } from './_resolvers/context.js';
import { createApi, notJson } from './_resolvers/index.js';
import { IMAGE_PATH, PREVIEW_PATH, pollPage, pollPicture, type PreviewAnswer } from './_resolvers/pollPreview.js';
import { lazyOwnerSession } from './_session.js';

initSentry();

// The one Vercel function: GraphQL (Yoga) and sign-in (_auth.ts). This file only wires in real
// services; api/graphql.ts re-exports it bundled.
//
// vercel.json allows the function 300 s; slow outside calls set their own, shorter limits.

// Per IP, failing open: votes (so loops can't inflate them), suggestions (each
// sends an email) and the rules chat (paid).
const limiters = {
  votes: getLimiter('votes', 30, 60),
  suggest: getLimiter('suggestions', 5, 3600),
};
// Its count gives up after 2 s, failing open, so a slow database doesn't hold the question.
const chatLimiter = getLimiter('chat', 10, 60, { timeoutMs: 2000 });

// One daily budget for all callers, as per-IP limits don't cap spend. It fails closed: no database
// answer in 2 s, or no database in production, refuses. Resets at midnight UTC.
// Hard-coded: env changes need a redeploy anyway.
const chatDailyLimiter = getLimiter('chat-global', CHAT_DAILY_LIMIT, 86400, { timeoutMs: 2000, failClosed: true });

// Also a dollar budget (#339): monthly, a quarter of it daily, production and previews apart
// (_lib/spend.ts). Fails closed within 2 s too.
const chatSpend = getSpendMeter('chat-spend', spendBudget(process.env.VERCEL_ENV), { timeoutMs: 2000 });

/**
 * Loads a module on first use, timed as phase `name`. A failed load isn't kept, so the next
 * call retries. Sign-in and the Anthropic SDK load so a cold start skips compiling them (#385).
 */
function onFirstUse<T>(name: string, load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | undefined;
  return () =>
    (loaded ??= phase(name, load).catch((err: unknown) => {
      loaded = undefined;
      throw err;
    }));
}

const signInCode = onFirstUse('auth.load', () => import('./_auth.js'));
const claudeCode = onFirstUse('claude.load', loadClaude);

/**
 * A traced Claude client for one call, on the chat's key. SDK retries are off: they pause,
 * so callers retry at once (api/_lib/claude.ts).
 */
async function claudeClient(apiKey = process.env.ANTHROPIC_API_KEY) {
  const { default: Claude } = await claudeCode();
  return instrumentClaude(new Claude({ apiKey: apiKey ?? '', maxRetries: CLAUDE_MAX_RETRIES }));
}

// Only moving a game with no stored box art needs these (Blob's client also serves removal).
const sharpCode = onFirstUse('sharp.load', async () => (await import('sharp')).default);
const blobCode = onFirstUse('blob.load', () => import('@vercel/blob'));

/** How long the store has to take a picture, at most, within the art step's deadline (ART_BUDGET_MS). */
const BLOB_PUT_MS = 4000;

/**
 * Fetches a moved game's box art into the store; null without a token. The client's retries are
 * off, as their pauses grow, so failures answer at once. Overwriting is safe: the path names the
 * content's hash.
 */
function boxArtDeps(token: string | undefined): ArtDeps | null {
  if (!token) return null;
  process.env.VERCEL_BLOB_RETRIES = '0';
  return {
    deadline: () => AbortSignal.timeout(ART_BUDGET_MS),
    locate: (source, deadline) =>
      phase('bgg.image', () => locateArt(source, fetch, deadline, process.env.BGG_API_TOKEN)),
    download: (url, deadline) => phase('art.download', () => downloadArt(url, fetch, deadline)),
    convert: async (bytes, place) => {
      const sharp = await sharpCode();
      return phase('art.convert', () => toBoxArt(bytes, sharp, place));
    },
    put: async (path, bytes, deadline) => {
      const blob = await blobCode();
      await phase('blob.put', () =>
        blob.put(path, Buffer.from(bytes), {
          access: 'public',
          token,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'image/webp',
          cacheControlMaxAge: ART_MAX_AGE,
          abortSignal: AbortSignal.any([deadline, AbortSignal.timeout(BLOB_PUT_MS)]),
        }),
      ).catch((err: unknown) => {
        throw storeFailure(err, blob);
      });
    },
  };
}

/** How long the store has to answer a removal's listing or its delete, at most, each. */
const BLOB_REMOVE_MS = 4000;

/**
 * Deletes a removed game's files, production only: previews share the store, and production's
 * database still names them. Null without a token. The client's pausing retries are off.
 */
function fileDeps(token: string | undefined, environment: string | undefined): FileStoreDeps | null {
  if (!token || environment !== 'production') return null;
  process.env.VERCEL_BLOB_RETRIES = '0';
  const abortSignal = () => AbortSignal.timeout(BLOB_REMOVE_MS);
  return {
    list: async (prefix) => {
      const blob = await blobCode();
      return phase('blob.list', async () => {
        const paths: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await blob.list({ prefix, token, cursor, abortSignal: abortSignal() });
          paths.push(...page.blobs.map((b) => b.pathname));
          cursor = page.hasMore ? page.cursor : undefined;
        } while (cursor);
        return paths;
      });
    },
    del: async (paths) => {
      const blob = await blobCode();
      await phase('blob.del', () => blob.del(paths, { token, abortSignal: abortSignal() }));
    },
  };
}

let deps: ApiDeps | undefined;

// Built on the first request, not at load, so a missing setting fails a
// request (a 500), not the function. The database opens on first use.
function realDeps(): ApiDeps {
  return (deps ??= phaseSync('deps', buildDeps));
}

/** A limiter whose every count is the phase `limit.<name>`. */
function timedLimiter(name: string, limiter: RateLimiter | null): RateLimiter | null {
  return limiter && { limit: (key, defer) => phase(`limit.${name}`, () => limiter.limit(key, defer)) };
}

/** The spend meter, each read and charge the phase `spend.check` or `spend.add`. */
function timedSpend(meter: SpendMeter | null): SpendMeter | null {
  return (
    meter && {
      allowed: () => phase('spend.check', () => meter.allowed()),
      add: (micros) => phase('spend.add', () => meter.add(micros)),
    }
  );
}

/** The mailer, each send the phase `mail.send`. */
function timedMailer(mailer: Mailer | null): Mailer | null {
  return mailer && { send: (mail) => phase('mail.send', () => mailer.send(mail)) };
}

// Outside calls are phases here, at injection, so each gets a span and Server-Timing entry
// (#354). Services stay free of Sentry, as build scripts and the eval load some.
function buildDeps(): ApiDeps {
  const mailer = timedMailer(resendMailer());
  const db = () => database();
  return {
    db,
    suggestions: {
      db,
      mailer,
      baseUrl,
      lookup: (name, similar) =>
        phase('bgg.lookup', () => lookupGame(name, process.env.BGG_API_TOKEN, fetch, 6000, similar)),
      lookupById: (bggId, rpg) =>
        phase('bgg.lookup-by-id', () => lookupById(bggId, process.env.BGG_API_TOKEN, fetch, 6000, rpg)),
      lookupFamily: (id) =>
        phase('bgg.lookup-family', () => lookupRpgFamily(id, process.env.BGG_API_TOKEN, fetch, 6000)),
      spelling: (name) => phase('bgg.spelling', () => bggSpelling(name, process.env.BGG_API_TOKEN, fetch, 3000)),
      item: (bggId) => phase('bgg.item', () => fetchBggItem(bggId, fetch, 4000)),
      art: boxArtDeps(process.env.BLOB_READ_WRITE_TOKEN),
      covers: (bggId, signal) =>
        phase('bgg.covers', () => fetchCovers(bggId, process.env.BGG_API_TOKEN, fetch, signal)),
      files: fileDeps(process.env.BLOB_READ_WRITE_TOKEN, process.env.VERCEL_ENV),
    },
    chat: {
      limiter: timedLimiter('chat', chatLimiter),
      dailyLimiter: timedLimiter('chat-global', chatDailyLimiter),
      spend: timedSpend(chatSpend),
      assembleRulesText: (slug, parts) =>
        phase('rules.text', async () => assembleRulesText(rulesTextReader(await db()), slug, parts)),
      // Until Claude's answer starts; the `gen_ai` span instrumentClaude
      // adds runs on to the stream's end. chat.ts retries at once.
      streamRulesAnswer: async (options) => {
        const client = await claudeClient();
        return phase('claude', () => streamRulesAnswer(client, options));
      },
    },
    polls: {
      db,
      search: (query) => phase('bgg.poll-search', () => searchGames(query, process.env.BGG_API_TOKEN, fetch, 6000)),
      lookupById: (bggId) =>
        phase('bgg.poll-lookup-by-id', () => lookupById(bggId, process.env.BGG_API_TOKEN, fetch, 6000)),
    },
    writeUp: {
      db,
      // writeUps.ts retries at once, within the same budget.
      draft: async (source, timeoutMs) => {
        const client = await claudeClient();
        return phase('claude.write-up', () => requestDraft(client, source, { timeoutMs }));
      },
      // gameCards.ts retries at once, within the same budget.
      draftCards: async (source, kinds, timeoutMs, draft, coverage) => {
        const client = await claudeClient();
        return phase('claude.cards', () => requestCards(client, source, kinds, { timeoutMs, draft, coverage }));
      },
      // cardDraft.ts keeps the draft as it is when this fails.
      draftBacks: async (claims, timeoutMs) => {
        const client = await claudeClient();
        return phase('claude.card-quotes', () => requestBacks(client, claims, { timeoutMs }));
      },
    },
    awards: {
      db,
      // awards.ts retries at once, within the search's own limit.
      search: async (wanted, timeoutMs) => {
        const client = await claudeClient();
        return phase('claude.awards', () => realAwardSearch(client)(wanted, timeoutMs));
      },
    },
    fillIn: {
      db,
      blobBase: blobBaseUrl(process.env.BLOB_READ_WRITE_TOKEN),
      work: fillInWork(
        {
          db,
          claude: () => claudeClient(process.env.ANTHROPIC_FIND_API_KEY),
          blob: blobCode,
          token: process.env.BLOB_READ_WRITE_TOKEN ?? '',
          phase,
        },
        process.env.VERCEL_ENV,
        process.env.ANTHROPIC_FIND_API_KEY,
      ),
    },
    blobBase: blobBaseUrl(process.env.BLOB_READ_WRITE_TOKEN),
    limiters: { votes: timedLimiter('votes', limiters.votes), suggest: timedLimiter('suggestions', limiters.suggest) },
    ownerSession: lazyOwnerSession(
      async () => {
        const { auth, ownerSessionReader } = await signInCode();
        return ownerSessionReader(auth, ownerEmail);
      },
      (err) => reportError('auth: the session could not be read', err),
    ),
  };
}

const yoga = createApi(realDeps, { production: process.env.VERCEL_ENV === 'production' });

/** Answers with a status and a GraphQL-shaped error, before Yoga sees the request. */
async function refuse(res: ServerResponse, answer: Response): Promise<void> {
  res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(await answer.text());
}

/** Whether a request is for Better Auth: its path, as it arrived, starts /api/auth/. */
const isAuthRequest = (req: IncomingMessage) => (req.url ?? '').startsWith('/api/auth/');

/** A poll link's preview, or null for any other request. */
async function preview(req: IncomingMessage): Promise<PreviewAnswer | null> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  const url = req.url ?? '';
  const image = IMAGE_PATH.exec(url)?.[1];
  if (image) return pollPicture(realDeps().polls, image);
  const page = PREVIEW_PATH.exec(url)?.[1];
  return page ? pollPage(realDeps().polls, page, baseUrl()) : null;
}

/** The answer to a body that isn't valid JSON. */
const badJson = () => Response.json({ errors: [{ message: 'Requests must be valid JSON' }] }, { status: 400 });

/**
 * Hands sign-in to Better Auth, which reads its own body and checks origin. An unparsable
 * body is a 400; other failures are reported and answered plainly.
 */
async function signIn(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const { auth, toNodeHandler } = await signInCode();
    const route = toNodeHandler(await phase('auth-init', () => auth()));
    await phase('auth.route', () => route(req, res));
  } catch (err) {
    if (err instanceof SyntaxError && !res.headersSent) return refuse(res, badJson());
    await reportError('auth api error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: 'Sign-in failed' }));
    }
  }
}

// Only ends a hang waiting for the response to close before flushing.
const CLOSE_WAIT_MS = 2000;

/**
 * The handler Vercel calls: sign-in first, then bad JSON is refused. Resolves only once
 * work after the answer and Sentry's flush finish, so the function isn't frozen midway.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  tagSynthetic(req.headers);
  try {
    await timeRequest((timing) => {
      withServerTiming(res, timing);
      return answer(req, res);
    });
  } finally {
    // The request's span ends on close, after end(). Flushed sooner, it waits on the SDK's 5 s timer,
    // which a frozen instance may never reach. The limit only guards a socket that never closes.
    if (res.writableEnded && !res.closed) {
      // The timer neither keeps the process up nor outlives the wait; aborting settles the race.
      const limit = new AbortController();
      await Promise.race([
        once(res, 'close').catch(() => {}),
        delay(CLOSE_WAIT_MS, undefined, { ref: false, signal: limit.signal }),
      ]);
      limit.abort();
    }
    await flushSentry();
  }
}

/**
 * Adds `Server-Timing` to the response when headers go out: all answers pass writeHead. A
 * stream's header holds only phases before it began.
 */
function withServerTiming(res: ServerResponse, timing: () => Timing): void {
  const writeHead = res.writeHead.bind(res);
  res.writeHead = ((...args: Parameters<typeof writeHead>) => {
    if (!res.headersSent) res.setHeader('Server-Timing', serverTimingHeader(timing()));
    return writeHead(...args);
  }) as typeof res.writeHead;
}

async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (isAuthRequest(req)) return signIn(req, res);
  const shown = await preview(req);
  if (shown) {
    res.writeHead(shown.status, shown.headers).end(shown.body);
    return;
  }
  // Every POST must be JSON, judged on headers as they arrived (see jsonOnly in _resolvers/index.ts).
  if (req.method === 'POST' && !isJsonRequest(req.headers)) return refuse(res, notJson());
  // `req.body` is a Vercel getter that throws on bad JSON, which Yoga would answer with a 500
  // and stack. Read it once for a plain 400.
  if (req.method === 'POST') {
    try {
      const body: unknown = Reflect.get(req, 'body');
      void body;
    } catch {
      return refuse(res, badJson());
    }
  }
  const pending: Promise<void>[] = [];
  await yoga(req, res, {
    waitUntil: (work) => {
      if (work) pending.push(work);
    },
  });
  await Promise.allSettled(pending);
}

// Last, so the time it notes covers loading every module above.
markLoaded();
