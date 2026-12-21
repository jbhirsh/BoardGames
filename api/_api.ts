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
import { lazyOwnerSession } from './_session.js';

initSentry();

// The whole API: one Vercel function serving GraphQL (Yoga) at /api/graphql,
// the schema in _schema.graphql and the resolvers in _resolvers/, and the
// owner's sign-in (Better Auth, _auth.ts) at /api/auth/*, which vercel.json
// rewrites here. This file only wires in the real services: the database,
// Resend, BoardGameGeek, Claude, the Blob store, the rate limiters and the
// owner check.
// The function Vercel deploys is api/graphql.ts, which re-exports this
// bundled with its packages (vite.config.ts's `api` environment).
// vercel.json gives it the chat's 60 s, which the rules chat reads its text
// from the database for (api/_db/rulesText.ts);
// every other operation keeps its own, tighter limit in its resolver.

// Per IP, each failing open: votes (reads and writes, so a loop can't
// inflate counts or grow storage), new suggestions (each sends an email),
// the rules chat (a paid AI call).
const limiters = {
  votes: getLimiter('votes', 30, 60),
  suggest: getLimiter('suggestions', 5, 3600),
};
const chatLimiter = getLimiter('chat', 10, 60);

// Per-IP limits alone don't cap a day's spend (many IPs), so every caller
// also shares one daily budget, set well above a busy game night.
// Hard-coded: changing an env var on Vercel needs a redeploy anyway. It
// alone fails closed, so it alone carries the spend guarantee: a database
// that doesn't answer within 2 s refuses the question, and so does a
// production deployment with no database (getLimiter). Its window is a UTC
// day, so the budget frees at midnight UTC.
const chatDailyLimiter = getLimiter('chat-global', CHAT_DAILY_LIMIT, 86400, { timeoutMs: 2000, failClosed: true });

// A day's questions can still cost more than the chat should spend, so it
// also has a budget in dollars (#339): the month's, with a daily ceiling of
// a quarter of it, production's and the previews' apart (_lib/spend.ts).
// It fails closed like the daily count, within the same 2 s.
const chatSpend = getSpendMeter('chat-spend', spendBudget(process.env.VERCEL_ENV), { timeoutMs: 2000 });

/**
 * A module loaded on first use, that load timed as the phase `name`; later
 * calls reuse it, untimed. A failed load isn't kept here, so the next call
 * tries again (though Node keeps a module's own error as it ran).
 * Sign-in and the Anthropic SDK load this way: each is a chunk of the bundle that a
 * cold start doesn't compile (#385).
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
 * A Claude client for one call, traced (instrumentClaude), on the chat's key,
 * with the SDK's own retries off: they pause between tries, so the callers
 * retry at once instead (api/_lib/claude.ts).
 */
async function claudeClient(apiKey = process.env.ANTHROPIC_API_KEY) {
  const { default: Claude } = await claudeCode();
  return instrumentClaude(new Claude({ apiKey: apiKey ?? '', maxRetries: CLAUDE_MAX_RETRIES }));
}

// Only a move of a game with no box art in the store needs these, and Blob's client a removal too.
const sharpCode = onFirstUse('sharp.load', async () => (await import('sharp')).default);
const blobCode = onFirstUse('blob.load', () => import('@vercel/blob'));

/** How long the store has to take a picture, at most, within the art step's deadline (ART_BUDGET_MS). */
const BLOB_PUT_MS = 4000;

/**
 * Fetching a moved game's box art into the store (api/_lib/boxArt.ts), each
 * outside call a phase; null with no store token, which refuses such a move.
 * The store's client retries a failed write ten times, pausing longer each
 * time, unless VERCEL_BLOB_RETRIES says otherwise: it is set to none here, so
 * a failure answers the owner at once (they try again) rather than after a
 * wait. The write may overwrite: the path names its contents' hash, so what
 * is there already is the same picture (an earlier try's, or a double tap's).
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
 * Deleting a removed game's files from the store (api/_resolvers/removal.ts),
 * each call a phase; null with no store token, and on any deployment but
 * production. The store is shared by production and every preview, whose
 * databases name the same imported rulebooks and pictures, so a removal on a
 * preview deletes nothing: production's database still names the files. As
 * for a move's art, the client's retries, which pause between tries, are
 * off.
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

// Every call out of the function (BoardGameGeek, Resend, the limiters'
// counts, Claude for the chat and the write-ups, the fill-in run's search and store, a
// moved game's box art, a removed game's files and the store) is a phase here, where it's injected,
// so each is a span and a Server-Timing entry of its own (#354); the
// services themselves stay free of Sentry, as the build's scripts and the
// eval load some of them.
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

/** The answer to a body that isn't valid JSON. */
const badJson = () => Response.json({ errors: [{ message: 'Requests must be valid JSON' }] }, { status: 400 });

/**
 * Hands a sign-in request to Better Auth, which reads its own body and
 * checks its own requests' origin (Google's callback is a GET, and a
 * passkey's steps aren't GraphQL). A body Vercel's getter can't parse is a
 * plain 400, as below; anything else that throws on the way (a missing
 * setting, the database out of reach) is reported and answered with a
 * plain error.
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

// How long the handler waits for its response to close before flushing
// anyway: only ends a hang, never the usual path.
const CLOSE_WAIT_MS = 2000;

/**
 * The Node-style handler Vercel calls. Sign-in goes to Better Auth, ahead
 * of the rest. A POST that isn't JSON, or whose JSON doesn't parse, is
 * refused here. It resolves only once work left running after the answer (a
 * suggestion's email) has finished, and what Sentry holds of the request
 * has been sent, so the function isn't frozen with either half done.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  tagSynthetic(req.headers);
  try {
    await timeRequest((timing) => {
      withServerTiming(res, timing);
      return answer(req, res);
    });
  } finally {
    // The request's own span ends on the response's close, a tick or more
    // after it was ended: flushed before then, it would wait behind the
    // SDK's 5 s timer, which a frozen instance may never reach. The wait
    // is bounded only so a socket that never closes can't hold the
    // function: the flush goes ahead either way.
    // The limit's timer neither keeps the process up nor outlives the wait:
    // aborted once the close wins, its rejection settles the finished race.
    if (res.writableEnded && !res.closed) {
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
 * Has the response carry its request's `Server-Timing` (api/_lib/timing.ts),
 * read when its headers go out: Node sends them through writeHead, called
 * by every way of answering here (refuse(), Better Auth, Yoga) or implicitly
 * by the first write. A streamed answer's header holds the phases before
 * its stream began.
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
  // Every POST must be JSON, judged on the headers as they arrived (see
  // jsonOnly in _resolvers/index.ts for why Yoga's own view isn't enough).
  if (req.method === 'POST' && !isJsonRequest(req.headers)) return refuse(res, notJson());
  // On Vercel `req.body` is a getter that parses the JSON, and throws on a
  // malformed body; Yoga's adapter would answer that with a 500 carrying the
  // stack. Read it once here, so a bad body is a plain 400.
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
