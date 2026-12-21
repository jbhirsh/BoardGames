// The API's GraphQL server: the SDL (api/_schema.graphql) joined to these
// resolvers on GraphQL Yoga, which api/_api.ts serves as the one Vercel
// function. Each resolver checks what the old endpoint did, in the same
// order (a per-IP limit first, then the input, then the owner's session),
// and runs under guarded() with that endpoint's label and time limit.
//
// CSRF: every POST must be JSON, judged on the request as it arrived
// (jsonOnly below; Vercel parses a form body into an object, which Yoga
// would then read as JSON), Yoga's CSRF prevention refuses a GET without
// its header, a GET carries only queries (limits.ts), CORS is off so no
// preflight is ever answered, and Better Auth's session cookie is
// SameSite=Lax (api/_auth.ts).
// limits.ts also bounds a document's size, aliases and depth.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSchema, createYoga, type Plugin } from 'graphql-yoga';
// Renamed: it is a Yoga plugin, not a React hook.
import { useCSRFPrevention as csrfPrevention } from '@graphql-yoga/plugin-csrf-prevention';
import type { GameDetails, LookupResult } from '../_lib/bgg.js';
import { isJsonRequest, type Headers } from '../_lib/json.js';
import { askRules, type AskRulesInput } from './chat.js';
import { buildContext, limit, requireAdmin, requireJson, type ApiContext, type ApiDeps } from './context.js';
import { guarded } from './errors.js';
import { limits } from './limits.js';
import { timedResolvers } from './timed.js';
import { fillInRun, startFillIn } from './fillIn.js';
import { approveRulebook, rulebookReview, turnDownRulebook } from './rulebookReview.js';
import { listGames } from './games.js';
import { moveGame, type MoveInput } from './moves.js';
import { removeGame } from './removal.js';
import { dismissToolIdea, toolIdeas } from './toolIdeas.js';
import * as suggestions from './suggestions.js';
import { castVote, readVotes } from './votes.js';
import { deletePlay, editPlay, lastPlays, listPlays, logPlay, type PlayEdit, type PlayInput } from './plays.js';
import * as polls from './polls.js';
import { findAwards } from './awards.js';
import { discardGameCard, gameCardsOf, generateGameCards, saveGameCard } from './gameCards.js';
import { discardWriteUp, draftWriteUp, publishWriteUp, writeUpDraft } from './writeUps.js';

// From the working directory, as the rules text is (rulesAssistant.ts), not
// beside this module: the deployed function runs this from a bundle in
// api/_bundle/, and vercel.json's includeFiles ships the file itself.
const typeDefs = readFileSync(join(process.cwd(), 'api/_schema.graphql'), 'utf8');

// The old endpoints' labels and time limits (their maxDuration).
const VOTES = ['votes api error:', 10_000] as const;
const SUGGESTIONS = ['suggestions api error:', 15_000] as const;
const AUTH = ['auth api error:', 15_000] as const;
// A write-up draft waits up to WRITE_UP_TIMEOUT_MS (40 s) for Claude, within
// the 50 s below; the rest is the database's.
const POLLS = ['polls api error:', 15_000] as const;
const WRITE_UP = ['write-up api error:', 50_000] as const;
// A card draft is up to three Claude requests in a row (cardDraft.ts's CARD_TIMEOUT_MS), within the
// function's 300 s (vercel.json).
const GAME_CARDS = ['game-cards api error:', 270_000] as const;
const AWARDS = ['awards api error:', 50_000] as const;
// Two or three requests to GitHub, each ending within 8 s.
const FILL_IN = ['fill-in api error:', 25_000] as const;
const PLAYS = ['plays api error:', 15_000] as const;

interface EmailedParent {
  item: suggestions.Suggestion;
}

/** A lookup as the schema's Preview reads it: details only when it found the game, its honours a list. */
const shown = (d: GameDetails) => ({ ...d, honours: d.honours ?? [] });
const preview = (result: LookupResult) =>
  result.outcome === 'found'
    ? { outcome: result.outcome, details: shown(result.details) }
    : result.outcome === 'ambiguous'
      ? { outcome: result.outcome, matches: result.matches.map(shown) }
      : { outcome: result.outcome };

/** GraphQL leaves an absent argument out and passes null for an explicit null; the services tell the two apart. */
type Maybe<T> = T | null | undefined;

const Query = {
  session: (_: unknown, __: unknown, ctx: ApiContext) => guarded(...AUTH, async () => ({ admin: await ctx.admin() })),

  wishlistVotes: (_: unknown, args: { ids: string[]; anonId?: Maybe<string> }, ctx: ApiContext) =>
    guarded(...VOTES, async () => {
      await limit(ctx, ctx.deps.limiters.votes, 'votes');
      return readVotes(await ctx.deps.db(), args.ids, args.anonId);
    }),

  games: (_: unknown, __: unknown, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, () => listGames(ctx.deps.suggestions, ctx.deps.blobBase)),

  pendingSuggestions: (_: unknown, __: unknown, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx, false);
      return suggestions.pendingList(ctx.deps.suggestions);
    }),

  // The owner's alone and sent as JSON, as the names in it are her friends' (plays.ts).
  plays: (_: unknown, args: { gameId?: Maybe<string> }, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      await requireAdmin(ctx);
      return listPlays(ctx.deps.suggestions, args.gameId);
    }),

  lastPlays: (_: unknown, __: unknown, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      await requireAdmin(ctx);
      return lastPlays(ctx.deps.suggestions);
    }),

  // A read, but it calls BoardGameGeek on the owner's behalf: JSON only, as
  // it was when it was a POST.
  previewGame: (_: unknown, args: { game: string }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return preview(await suggestions.previewGame(ctx.deps.suggestions, args.game));
    }),

  // The covers BoardGameGeek lists for a game, for the box art picker; JSON only, as it calls BoardGameGeek.
  boxArtCovers: (_: unknown, args: { bggId: number }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return suggestions.boxArtCovers(ctx.deps.suggestions, args.bggId);
    }),

  // The same, for the id or link the owner pasted to move a game to.
  previewBggId: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return preview(await suggestions.previewBggId(ctx.deps.suggestions, args.id));
    }),

  // A read, so it can come over GET, but only the owner's: the page shows
  // nothing about a suggestion to anyone else.
  emailedSuggestion: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async (): Promise<EmailedParent> => {
      await requireAdmin(ctx, false);
      return { item: await suggestions.openEmailed(ctx.deps.suggestions, args.id) };
    }),

  // Anyone's, sent as JSON: a poll's id and a voter's never sit in a cacheable, logged URL.
  poll: (_: unknown, args: { id: string; voterId?: Maybe<string> }, ctx: ApiContext) =>
    guarded(...POLLS, async () => {
      requireJson(ctx);
      return polls.readPoll(ctx.deps.polls, args.id, args.voterId);
    }),

  searchPollGames: (_: unknown, args: { query: string }, ctx: ApiContext) =>
    guarded(...POLLS, async () => {
      requireJson(ctx);
      return polls.searchPollGames(ctx.deps.polls, args.query);
    }),

  // The owner's alone and, like every write-up operation, sent as JSON:
  // a draft is never served over GET, where a cache could keep it.
  writeUpDraft: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      return writeUpDraft(ctx.deps.writeUp, args.id);
    }),

  // As above: the owner's alone, a JSON POST.
  toolIdeas: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      return toolIdeas(ctx.deps.writeUp, args.id);
    }),

  // As above: the owner's alone, a JSON POST.
  gameCards: (_: unknown, args: { id: string; part?: string | null }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      return gameCardsOf(ctx.deps.writeUp, args.id, args.part);
    }),

  // As above: a JSON POST, the owner's alone.
  fillInRun: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...FILL_IN, async () => {
      await requireAdmin(ctx);
      return fillInRun({ ...ctx.deps.fillIn, defer: ctx.defer }, args.id);
    }),

  rulebookReview: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...FILL_IN, async () => {
      await requireAdmin(ctx);
      return rulebookReview({ ...ctx.deps.fillIn, defer: ctx.defer }, args.id);
    }),
};

const EmailedSuggestion = {
  suggestion: (parent: EmailedParent) => parent.item,
  preview: (parent: EmailedParent, args: { game?: Maybe<string> }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      const result = await suggestions.previewEmailed(ctx.deps.suggestions, parent.item, args.game);
      return result && preview(result);
    }),
};

const Mutation = {
  vote: (_: unknown, args: { itemId: string; anonId: string; vote: number }, ctx: ApiContext) =>
    guarded(...VOTES, async () => {
      await limit(ctx, ctx.deps.limiters.votes, 'votes');
      return castVote(await ctx.deps.db(), args);
    }),

  // Each new suggestion sends the owner an email, so creation is bounded
  // tightly per IP. Reads and the owner's decisions are unlimited.
  suggestGame: (_: unknown, args: suggestions.SuggestInput, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await limit(ctx, ctx.deps.limiters.suggest, 'suggest');
      return suggestions.suggestGame(ctx.deps.suggestions, args);
    }),

  decideSuggestion: (
    _: unknown,
    args: { id: string; decision: 'approve' | 'deny'; game?: Maybe<string>; details?: unknown; art?: unknown },
    ctx: ApiContext,
  ) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      const game = args.game ?? undefined;
      return suggestions.decideSuggestion(ctx.deps.suggestions, { ...args, game });
    }),

  addGame: (_: unknown, args: suggestions.AddInput, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return suggestions.addGame(ctx.deps.suggestions, args);
    }),

  editGame: (_: unknown, args: suggestions.EditInput, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return suggestions.editGame(ctx.deps.suggestions, args);
    }),

  removeGame: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      await removeGame(ctx.deps.suggestions, args.id);
      return true;
    }),

  logPlay: (_: unknown, args: { play: PlayInput }, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      await requireAdmin(ctx);
      return logPlay(ctx.deps.suggestions, args.play);
    }),

  editPlay: (_: unknown, args: { play: PlayEdit }, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      await requireAdmin(ctx);
      return editPlay(ctx.deps.suggestions, args.play);
    }),

  deletePlay: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      await requireAdmin(ctx);
      return deletePlay(ctx.deps.suggestions, args.id);
    }),

  moveGame: (_: unknown, args: MoveInput, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return moveGame(ctx.deps.suggestions, args);
    }),

  createPoll: (_: unknown, args: polls.CreatePollInput, ctx: ApiContext) =>
    guarded(...POLLS, async () => {
      await requireAdmin(ctx);
      return polls.createPoll(ctx.deps.polls, args);
    }),

  setBallot: (_: unknown, args: polls.SetBallotInput, ctx: ApiContext) =>
    guarded(...POLLS, async () => {
      return polls.setBallot(ctx.deps.polls, args);
    }),

  addPollGame: (_: unknown, args: polls.AddPollGameInput, ctx: ApiContext) =>
    guarded(...POLLS, async () => {
      return polls.addPollGame(ctx.deps.polls, args);
    }),

  draftWriteUp: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      return draftWriteUp(ctx.deps.writeUp, args.id);
    }),

  publishWriteUp: (_: unknown, args: { id: string; sections: { heading: string; body: string }[] }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      return publishWriteUp(ctx.deps.writeUp, args.id, args.sections);
    }),

  discardWriteUp: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      await discardWriteUp(ctx.deps.writeUp, args.id);
      return true;
    }),

  generateGameCards: (
    _: unknown,
    args: { id: string; kinds?: string[] | null; part?: string | null },
    ctx: ApiContext,
  ) =>
    guarded(...GAME_CARDS, async () => {
      await requireAdmin(ctx);
      return generateGameCards(ctx.deps.writeUp, args.id, args.kinds, args.part);
    }),

  saveGameCard: (
    _: unknown,
    args: { id: string; kind: string; body: string; approve: boolean; part?: string | null },
    ctx: ApiContext,
  ) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      return saveGameCard(ctx.deps.writeUp, args.id, args.kind, args.body, args.approve, args.part);
    }),

  discardGameCard: (_: unknown, args: { id: string; kind: string; part?: string | null }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      await discardGameCard(ctx.deps.writeUp, args.id, args.kind, args.part);
      return true;
    }),

  findAwards: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...AWARDS, async () => {
      await requireAdmin(ctx);
      return findAwards(ctx.deps.awards, args.id);
    }),

  dismissToolIdea: (_: unknown, args: { id: string; ideaId: number }, ctx: ApiContext) =>
    guarded(...WRITE_UP, async () => {
      await requireAdmin(ctx);
      await dismissToolIdea(ctx.deps.writeUp, args.id, args.ideaId);
      return true;
    }),

  startFillIn: (_: unknown, args: { id: string; toolsOnly?: boolean | null }, ctx: ApiContext) =>
    guarded(...FILL_IN, async () => {
      await requireAdmin(ctx);
      return startFillIn({ ...ctx.deps.fillIn, defer: ctx.defer }, args.id, args.toolsOnly === true);
    }),

  approveRulebook: (_: unknown, args: { id: string; hash: string }, ctx: ApiContext) =>
    guarded(...FILL_IN, async () => {
      await requireAdmin(ctx);
      return approveRulebook({ ...ctx.deps.fillIn, defer: ctx.defer }, args.id, args.hash);
    }),

  turnDownRulebook: (_: unknown, args: { id: string; hash: string }, ctx: ApiContext) =>
    guarded(...FILL_IN, async () => {
      await requireAdmin(ctx);
      return turnDownRulebook({ ...ctx.deps.fillIn, defer: ctx.defer }, args.id, args.hash);
    }),
};

const Subscription = {
  askRules: {
    subscribe: (_: unknown, args: AskRulesInput, ctx: ApiContext) => askRules(ctx.deps.chat, ctx.ip, args, ctx.defer),
    resolve: (chunk: string) => chunk,
  },
};

// The schema's enums by the values the services use.
const enums = {
  SuggestionStatus: {
    PENDING: 'pending',
    APPROVED: 'approved',
    DENIED: 'denied',
    UNSENT: 'unsent',
    REMOVED: 'removed',
  },
  Source: { FRIEND: 'friend', OWNER: 'owner' },
  GameSource: { CURATED: 'curated', FRIEND: 'friend', OWNER: 'owner' },
  Decision: { APPROVE: 'approve', DENY: 'deny' },
  MoveTarget: { ARRIVING: 'arriving', OWNED: 'owned' },
  LookupOutcome: {
    FOUND: 'found',
    NO_MATCH: 'no-match',
    AMBIGUOUS: 'ambiguous',
    NO_TOKEN: 'no-token',
    REFUSED: 'refused',
    UNAVAILABLE: 'unavailable',
  },
  Role: { USER: 'user', MODEL: 'model' },
  FillInState: { NONE: 'none', RUNNING: 'running', SUCCEEDED: 'succeeded', FAILED: 'failed' },
};

// Each field with a resolver of its own is timed into the request's
// Server-Timing (./timed.ts).
const schema = timedResolvers(
  createSchema<ApiContext>({
    typeDefs,
    resolvers: { Query, Mutation, Subscription, EmailedSuggestion, ...enums },
  }),
);

/** The request's headers as a plain record, as the session and rate-limit helpers read them. */
const headerRecord = (headers: globalThis.Headers): Headers => Object.fromEntries(headers.entries());

/** What Yoga's server context holds when api/_api.ts serves a Node request. */
interface NodeServerContext {
  req?: { headers: Headers; socket?: { remoteAddress?: string } };
}

/**
 * A POST whose body isn't JSON is refused before anything reads it.
 * api/_api.ts makes the same check on the Node request's own headers,
 * which on Vercel are what arrived: Vercel parses a form body into an
 * object, and Yoga's adapter then labels the request JSON.
 */
const jsonOnly: Plugin = {
  onRequest({ request, endResponse }) {
    if (request.method === 'POST' && !isJsonRequest(headerRecord(request.headers))) endResponse(notJson());
  },
};

/** The answer to a POST that isn't JSON. */
export const notJson = () => Response.json({ errors: [{ message: 'Requests must be sent as JSON' }] }, { status: 415 });

/**
 * The API as a Yoga server, its dependencies built on first use (so a
 * missing environment variable fails a request, not the function's load).
 * In `production` the schema can't be introspected.
 */
export function createApi(getDeps: () => ApiDeps, { production = false }: { production?: boolean } = {}) {
  const cookies = new WeakMap<Request, string[]>();
  const setCookies: Plugin = {
    onResponse({ request, response }) {
      for (const value of cookies.get(request) ?? []) response.headers.append('Set-Cookie', value);
      // A query over GET (the games query) is the service worker's to keep,
      // never the CDN's or the browser's: the owner's edits show at once.
      if (request.method === 'GET') response.headers.set('Cache-Control', 'no-store');
    },
  };
  return createYoga<NodeServerContext, ApiContext>({
    schema,
    graphqlEndpoint: '/api/graphql',
    graphiql: false,
    landingPage: false,
    cors: false,
    logging: 'warn',
    plugins: [jsonOnly, csrfPrevention(), limits({ production }), setCookies],
    context: ({ request, req, waitUntil }) =>
      buildContext(getDeps(), {
        method: request.method,
        headers: req?.headers ?? headerRecord(request.headers),
        remoteAddress: req?.socket?.remoteAddress,
        setCookie: (value) => cookies.set(request, [...(cookies.get(request) ?? []), value]),
        defer: (work) => waitUntil(work),
      }),
  });
}
