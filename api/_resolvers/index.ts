// The GraphQL server: api/_schema.graphql on Yoga. Resolvers check per-IP limit, input, then
// owner session, under guarded().
//
// CSRF: POSTs must be JSON, judged as arrived, as Vercel parses forms into objects Yoga would
// read as JSON. GETs carry only queries, CORS is off, cookies SameSite=Lax. limits.ts bounds documents.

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
import { approvedCards, listGames, listCampaignPictures, listKingdomPictures, listRulePictures } from './games.js';
import { moveGame, type MoveInput } from './moves.js';
import { removeGame } from './removal.js';
import { dismissToolIdea, toolIdeas } from './toolIdeas.js';
import * as edits from './editGame.js';
import * as lookups from './lookups.js';
import * as suggestions from './suggestions.js';
import { castVote, readVotes } from './votes.js';
import {
  campaignStart,
  deletePlay,
  editPlay,
  listPlays,
  publicPlays,
  logPlay,
  startCampaign,
  type PlayEdit,
  type PlayInput,
} from './plays.js';
import * as polls from './polls.js';
import { findAwards } from './awards.js';
import { discardGameCard, gameCardsOf, generateGameCards, saveGameCard } from './gameCards.js';
import { discardWriteUp, draftWriteUp, publishWriteUp, writeUpDraft } from './writeUps.js';

// From the working directory, not beside this module, which runs from a bundle; vercel.json's
// includeFiles ships it.
const typeDefs = readFileSync(join(process.cwd(), 'api/_schema.graphql'), 'utf8');

// The old endpoints' labels and time limits (their maxDuration).
const VOTES = ['votes api error:', 10_000] as const;
const SUGGESTIONS = ['suggestions api error:', 15_000] as const;
const AUTH = ['auth api error:', 15_000] as const;
// A draft waits up to WRITE_UP_TIMEOUT_MS (90 s) within the 100 s below; the rest is the database's.
const POLLS = ['polls api error:', 15_000] as const;
const WRITE_UP = ['write-up api error:', 100_000] as const;
// A card draft shares one deadline across its Claude requests (cardDraft.ts's CARD_TIMEOUT_MS), within the
// function's 300 s (vercel.json).
const GAME_CARDS = ['game-cards api error:', 270_000] as const;
// An awards search waits up to AWARDS_SEARCH_MS (120 s) for Claude's searches, within the 130 s below.
const AWARDS = ['awards api error:', 130_000] as const;
// Two or three requests to GitHub, each ending within 8 s.
const FILL_IN = ['fill-in api error:', 25_000] as const;
const PLAYS = ['plays api error:', 15_000] as const;

/** `Games.cards`, read only for an old page that still asks for it. */
const Games = {
  cards: (_: unknown, __: unknown, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, () => approvedCards(ctx.deps.suggestions)),
};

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

  // Over GET and the same for every caller, as games is.
  approvedCards: (_: unknown, __: unknown, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, () => approvedCards(ctx.deps.suggestions)),

  kingdomPictures: (_: unknown, { whole }: { whole: boolean }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, () => listKingdomPictures(ctx.deps.suggestions, whole)),

  campaignPictures: (_: unknown, { scene }: { scene: string }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, () => listCampaignPictures(ctx.deps.suggestions, scene)),

  rulePictures: (_: unknown, args: { names: string[] }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, () => listRulePictures(ctx.deps.suggestions, args.names)),

  pendingSuggestions: (_: unknown, __: unknown, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx, false);
      return suggestions.pendingList(ctx.deps.suggestions);
    }),

  // Anyone's to read, the names too (the owner's choice), and only as JSON. Changing it is the owner's.
  plays: (_: unknown, args: { gameId?: Maybe<string> }, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      requireJson(ctx);
      const list = await listPlays(ctx.deps.suggestions, args.gameId);
      return (await ctx.admin()) ? list : publicPlays(list);
    }),

  campaignStart: (_: unknown, args: { gameId: string }, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      await requireAdmin(ctx);
      return campaignStart(ctx.deps.suggestions, args.gameId);
    }),

  // A read, but it calls BoardGameGeek on the owner's behalf: JSON only, as
  // it was when it was a POST.
  previewGame: (_: unknown, args: { game: string }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return preview(await lookups.previewGame(ctx.deps.suggestions, args.game));
    }),

  // The covers BoardGameGeek lists for a game, for the box art picker; JSON only, as it calls BoardGameGeek.
  boxArtCovers: (_: unknown, args: { bggId: number }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return lookups.boxArtCovers(ctx.deps.suggestions, args.bggId);
    }),

  // The same, for the id or link the owner pasted to move a game to.
  previewBggId: (_: unknown, args: { id: string }, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return preview(await lookups.previewBggId(ctx.deps.suggestions, args.id));
    }),

  // A read, so GET is fine, but owner only.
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

  // Owner only and JSON: a draft is never served over GET, where a cache could keep it.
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

  editGame: (_: unknown, args: edits.EditInput, ctx: ApiContext) =>
    guarded(...SUGGESTIONS, async () => {
      await requireAdmin(ctx);
      return edits.editGame(ctx.deps.suggestions, args);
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

  startCampaign: (_: unknown, args: { gameId: string }, ctx: ApiContext) =>
    guarded(...PLAYS, async () => {
      await requireAdmin(ctx);
      return startCampaign(ctx.deps.suggestions, args.gameId);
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
      return saveGameCard(ctx.deps.writeUp, args.id, args);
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
    resolvers: { Query, Mutation, Subscription, EmailedSuggestion, Games, ...enums },
  }),
);

/** The request's headers as a plain record, as the session and rate-limit helpers read them. */
const headerRecord = (headers: globalThis.Headers): Headers => Object.fromEntries(headers.entries());

/** What Yoga's server context holds when api/_api.ts serves a Node request. */
interface NodeServerContext {
  req?: { headers: Headers; socket?: { remoteAddress?: string } };
}

/**
 * Refuses non-JSON POSTs first. api/_api.ts checks the raw headers too, as Vercel parses forms
 * into objects Yoga labels JSON.
 */
const jsonOnly: Plugin = {
  onRequest(event) {
    const { request } = event;
    if (request.method === 'POST' && !isJsonRequest(headerRecord(request.headers))) event.endResponse(notJson());
  },
};

/** The answer to a POST that isn't JSON. */
export const notJson = () => Response.json({ errors: [{ message: 'Requests must be sent as JSON' }] }, { status: 415 });

/**
 * The Yoga server, dependencies built on first use so a missing variable fails a request, not
 * load. `production` blocks introspection.
 */
export function createApi(getDeps: () => ApiDeps, { production = false }: { production?: boolean } = {}) {
  const cookies = new WeakMap<Request, string[]>();
  const setCookies: Plugin = {
    onResponse({ request, response }) {
      for (const value of cookies.get(request) ?? []) response.headers.append('Set-Cookie', value);
      // A GET query (games) is the service worker's to keep, never the CDN's or browser's, so edits show at once.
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
