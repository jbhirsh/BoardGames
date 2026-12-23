// The rulebook search (#391, #503): one Claude conversation, with its web
// search and web fetch tools, looks for a game's rulebook PDF, reads each
// likely one itself and judges it (this game, its edition, English, the full
// rules), then reports its pick and up to two runners-up through one tool. Our
// code keeps only what a model shouldn't decide (rulebookFind.ts): https only,
// no blocked host, the ranking (the publisher's own site first), plain text
// fields. It runs in the site's function (api/_resolvers/fillIn.ts) and in the
// find-rulebook eval; a game that already has a rulebook is not searched.
// Nothing is written to any store here.
//
// Imports only what Node loads as it stands (types of the SDK, its
// siblings by their `.ts` names): the eval runs it under Node.

import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type Anthropic from '@anthropic-ai/sdk';
import { games, rulebooks } from '../_db/schema.ts';
import { WRITE_UP_PLACES } from '../_db/writeUpStore.ts';
import { pick, rank, REPORT_SCHEMA, SOURCE_WORDS, type Candidate, type Sources } from './rulebookFind.ts';
import sources from '../../scripts/rulebook-sources.json' with { type: 'json' };

/** What the model is asked about. */
export interface Wanted {
  name: string;
  bggId: number | null;
  players: string;
  description: string;
}

/** What the search reaches outside itself: Claude, as one call that answers the tool's raw input. */
export interface FindDeps {
  db: LibSQLDatabase;
  /** Runs the conversation and answers what the report tool was given, or null if it never reported. */
  search: (wanted: Wanted) => Promise<unknown>;
  sources?: Sources;
}

export interface Found {
  found: boolean;
  line: string;
  candidates: Candidate[];
}

const FIND_MODEL = 'claude-sonnet-5-6';
const FIND_MAX_TOKENS = 16_000;
/** Search and fetch limits, from the plan: at most 5 searches and 4 PDFs. */
const MAX_SEARCHES = 5;
const MAX_FETCHES = 4;
/** How many turns the conversation may take (pauses for the server tools included). */
const MAX_TURNS = 8;

const FIND_SYSTEM = `You find a board game's rulebook PDF on the web, for the owner of a personal collection to approve.
Search for the game's official English rulebook. Prefer the publisher's own site; a copy from elsewhere (BoardGameGeek's Files included) is acceptable when the publisher has none.
Read each likely PDF yourself before you judge it. If a PDF can't be opened (the fetch is refused, it is too large or it won't read), still report it when its listing says it is this game, set unreadable to true and say so in the notes: the owner will look at its pages. A rulebook you did read passes only if it is: this game; the edition the owner has; in English; and the full rules, not a summary, a quick-start sheet, a fan-made sheet or a score sheet.
When you have judged what you found, call report_candidates once with your pick first and up to two runners-up. Report a candidate you rejected with ok false and a short plain reason in its note. Report no candidates if nothing is right. Fields are short plain sentences with no links, no markup and no @names.`;

/** The game's request to the model. */
const findPrompt = (w: Wanted) =>
  `Find the rulebook for "${w.name}"${w.bggId === null ? '' : ` (BoardGameGeek id ${w.bggId})`}, for ${w.players} players.\nThe owner's description of it: ${w.description}`;

/** Searches for the game's rulebook and answers what was kept. A refusal to search is an outcome, not a throw. */
export async function findRulebook(deps: FindDeps, id: string): Promise<Found> {
  const { db } = deps;
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) return { found: false, line: 'No search: the game is no longer on the site.', candidates: [] };
  if (!(WRITE_UP_PLACES as readonly string[]).includes(game.status))
    return { found: false, line: 'No search: the game was taken off the list.', candidates: [] };
  const has = await db.select({ key: rulebooks.key }).from(rulebooks).where(eq(rulebooks.gameId, id));
  if (has.length > 0) return { found: false, line: 'No search: the game already has a rulebook.', candidates: [] };

  const reported = await deps.search({
    name: game.name,
    bggId: game.bggId,
    players: game.players ?? `${game.minPlayers} to ${game.maxPlayers}`,
    description: game.description ?? '',
  });
  const candidates = rank(reported, deps.sources ?? (sources as Sources));
  const best = pick(candidates);
  if (best === null) {
    return {
      found: false,
      line:
        candidates.length === 0
          ? 'Nothing found: no rulebook turned up.'
          : 'Nothing right found: no copy passed its checks.',
      candidates,
    };
  }
  return { found: true, line: `Found: ${best.host}, ${SOURCE_WORDS[best.source].toLowerCase()}`, candidates };
}

/** One turn of the Find conversation: the user's or the model's. */
type Turn = { role: 'user' | 'assistant'; content: string | Anthropic.ContentBlockParam[] };

/**
 * `messages` with a cache breakpoint on the last block of the last message, so
 * what a request sends is read back from cache (a tenth of the price) by the
 * next request that starts with the same text: the next turn of a growing
 * conversation, or the next try of the same request. The breakpoint
 * must sit after all the stable text, so it goes last; a string becomes a text
 * block to carry it. Returns copies and leaves `messages` alone.
 */
export function cacheLastBlock(messages: Turn[]): Turn[] {
  const last = messages.at(-1);
  if (last === undefined) return messages;
  const blocks: Anthropic.ContentBlockParam[] =
    typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : [...last.content];
  const end = blocks.at(-1);
  if (end === undefined || end.type === 'thinking' || end.type === 'redacted_thinking') return messages;
  // The API refuses a breakpoint on an empty text block.
  if (end.type === 'text' && end.text === '') return messages;
  blocks[blocks.length - 1] = { ...end, cache_control: { type: 'ephemeral' } };
  return [...messages.slice(0, -1), { ...last, content: blocks }];
}

/** The search's whole limit, short of the function's, so a slow one is written as a failure; it only ends a hang. */
const SEARCH_MS = 200_000;

/** The real search: Claude with its web tools and the one report tool, as `client` is signed in. */
export function realSearch(client: Anthropic, sourcesIn: Sources = sources as Sources) {
  return async (wanted: Wanted): Promise<unknown> => {
    const messages: Turn[] = [{ role: 'user', content: findPrompt(wanted) }];
    // One limit for every turn, leaving the PDF fetch and the store write after it room inside the function's own.
    const signal = AbortSignal.timeout(SEARCH_MS);
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const response = await client.messages.create(
        {
          model: FIND_MODEL,
          max_tokens: FIND_MAX_TOKENS,
          system: FIND_SYSTEM,
          output_config: { effort: 'low' },
          tools: [
            {
              type: 'web_search_20260209',
              name: 'web_search',
              max_uses: MAX_SEARCHES,
              blocked_domains: sourcesIn.blocked,
            },
            {
              type: 'web_fetch_20260209',
              name: 'web_fetch',
              max_uses: MAX_FETCHES,
              blocked_domains: sourcesIn.blocked,
              max_content_tokens: 15000,
            },
            {
              name: 'report_candidates',
              description: 'Report the rulebooks you found and judged, the best first. Call it once, last.',
              strict: true,
              input_schema: REPORT_SCHEMA as unknown as Anthropic.Tool.InputSchema,
            },
          ],
          // Each turn resends the whole conversation, web pages and all: cache it, so the next turn reads it back.
          messages: cacheLastBlock(messages),
        },
        { signal },
      );
      const report = response.content.find((b) => b.type === 'tool_use' && b.name === 'report_candidates');
      if (report?.type === 'tool_use') return report.input;
      if (response.stop_reason !== 'pause_turn') {
        console.warn(`No report: the model stopped on ${response.stop_reason} after ${turn + 1} turn(s).`);
        return null;
      }
      messages.push({ role: 'assistant', content: response.content });
    }
    return null;
  };
}
