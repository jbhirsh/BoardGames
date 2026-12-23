// The awards search (the owner's Generate in the edit sheet): one Claude
// conversation, with its web search tool, looks for honours a game won or was
// nominated for that BoardGameGeek doesn't list (hall-of-fame inductions, the
// Origins Awards, UK Games Expo, national toy and games halls), then reports
// them through one tool, each with the page that says so. Our code keeps only
// what a model shouldn't decide: a plain name, a whole year, one of four
// results, an https source, no repeat of an honour the game already shows
// (`keepAwards`). Nothing is written here: the owner ticks what to add and
// Save stores it.
//
// Imports only what Node loads as it stands (types of the SDK, its siblings by
// their `.ts` names), as rulebookSearch.ts does.

import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { httpsHost, plain } from './rulebookFind.ts';

/** The results an honour can have, as BoardGameGeek words them. */
export const AWARD_RESULTS = ['Winner', 'Nominee', 'Finalist', 'Inductee'] as const;
export type AwardResult = (typeof AWARD_RESULTS)[number];

/** What the model is asked about. */
export interface AwardsWanted {
  name: string;
  bggId: number;
  /** The year it was published, when known. */
  year: number | null;
  /** The honours the game already shows, so the model skips them. */
  known: readonly KnownAward[];
}

/** An honour the game already shows. */
export interface KnownAward {
  name: string;
  year: number | null;
  result: string;
}

/** One honour put up for the owner's tick. */
export interface AwardCandidate {
  name: string;
  year: number;
  result: AwardResult;
  /** The host of the page that says so. */
  source: string;
}

const AWARDS_MODEL = 'claude-sonnet-5-6';
// Room for Sonnet's thinking between searches and the report.
const AWARDS_MAX_TOKENS = 16_000;
/** At most this many searches, from the plan. */
const MAX_SEARCHES = 6;
/** How many turns the conversation may take (pauses for the server tool included). */
const MAX_TURNS = 6;
/** How many candidates are kept. */
export const CANDIDATES_MAX = 12;
/** The whole search's limit, short of the endpoint's; it only ends a hang. */
export const AWARDS_SEARCH_MS = 120_000;

const NAME_MAX = 200;

/** The report tool's input, which the model is held to (strict). */
export const REPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['awards'],
  properties: {
    awards: {
      type: 'array',
      description: `At most ${CANDIDATES_MAX} honours, the most certain first.`,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'year', 'result', 'url'],
        properties: {
          name: {
            type: 'string',
            description: 'The award as its own site names it, with its category, e.g. "Games Magazine Hall of Fame".',
          },
          year: { type: 'integer', description: 'The year of the honour.' },
          result: { type: 'string', enum: [...AWARD_RESULTS] },
          url: { type: 'string', description: 'The https page that says this game got this honour that year.' },
        },
      },
    },
  },
} as const;

const reportShape = z.object({
  awards: z.array(z.object({ name: z.string(), year: z.number(), result: z.string(), url: z.string() })),
});

/** An honour's identity: its name's letters and digits and its year. */
export const awardKey = (name: string, year: number | null): string =>
  `${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')}|${year ?? ''}`;

/**
 * What the model reported, kept: a plain name of 1 to 200 characters, a whole
 * year from 1900 to `thisYear`, a result of the four, an https source with no
 * credentials, and none the game already shows or an earlier one repeats; at
 * most CANDIDATES_MAX. Never throws.
 */
export function keepAwards(reported: unknown, known: readonly KnownAward[], thisYear: number): AwardCandidate[] {
  const shaped = reportShape.safeParse(reported);
  if (!shaped.success) return [];
  const seen = new Set(known.map((k) => awardKey(k.name, k.year)));
  const out: AwardCandidate[] = [];
  for (const a of shaped.data.awards) {
    const name = plain(a.name).slice(0, NAME_MAX).trimEnd();
    const source = httpsHost(a.url);
    const result = AWARD_RESULTS.find((r) => r === a.result);
    if (name === '' || source === null || result === undefined) continue;
    if (!Number.isInteger(a.year) || a.year < 1900 || a.year > thisYear) continue;
    const key = awardKey(name, a.year);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, year: a.year, result, source });
    if (out.length === CANDIDATES_MAX) break;
  }
  return out;
}

const AWARDS_SYSTEM = `You find honours a board game won or was nominated for, for the owner of a personal collection to tick.
BoardGameGeek already lists most awards: the owner wants the ones it misses, such as hall-of-fame inductions (National Toy Hall of Fame, Games Hall of Fame, Origins Hall of Fame), the Origins Awards, UK Games Expo Awards, Dice Tower Awards and regional prizes. Wikipedia's lists of winners are good sources.
Report an honour only when a page you found says this exact game got it in that year (the game, not another edition or an expansion). Never guess a year. Skip any honour in the "already shown" list. Each honour has one result: Winner, Nominee, Finalist or Inductee.
When you are done, call report_awards once, last, with the honours (none if you found none). Names are short plain text with no links or markup.`;

const awardsPrompt = (w: AwardsWanted) =>
  `Find honours for "${w.name}" (BoardGameGeek id ${w.bggId}${w.year === null ? '' : `, published ${w.year}`}).\nAlready shown, skip these:\n${
    w.known.length === 0
      ? '(none)'
      : w.known.map((k) => `- ${k.name}${k.year === null ? '' : `, ${k.year}`} (${k.result})`).join('\n')
  }`;

/** The real search: Claude with its web search and the one report tool, as `client` is signed in. */
export function realAwardSearch(client: Anthropic, model: string = AWARDS_MODEL) {
  return async (wanted: AwardsWanted, timeoutMs: number = AWARDS_SEARCH_MS): Promise<unknown> => {
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: awardsPrompt(wanted) }];
    const signal = AbortSignal.timeout(timeoutMs);
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const response = await client.messages.create(
        {
          model,
          max_tokens: AWARDS_MAX_TOKENS,
          system: AWARDS_SYSTEM,
          output_config: { effort: 'low' },
          tools: [
            { type: 'web_search_20260209', name: 'web_search', max_uses: MAX_SEARCHES },
            {
              name: 'report_awards',
              description: 'Report the honours you found, with a source page each. Call it once, last.',
              strict: true,
              input_schema: REPORT_SCHEMA as unknown as Anthropic.Tool.InputSchema,
            },
          ],
          messages,
        },
        { signal },
      );
      const report = response.content.find((b) => b.type === 'tool_use' && b.name === 'report_awards');
      if (report?.type === 'tool_use') return report.input;
      if (response.stop_reason !== 'pause_turn') return null;
      messages.push({ role: 'assistant', content: response.content });
    }
    return null;
  };
}
