// Grading for the tools eval (eval/tools/run.ts): the judge's instruction and
// answer schema, reading its verdict, and the scorecard. Pure: no I/O, tested
// from src/__tests__/evalTools.test.ts.
//
// The judge, Claude Sonnet 5.5 at medium effort, is a stronger model than the
// one suggesting, and sees what the suggester saw (the game's row, its
// description, its rulebooks' text, the tools the site already has) with the
// tools it suggested. For each tool it says three things (#391):
//   - useful: it would help people play this game in particular, not a
//     feature every game would get;
//   - buildable: the site, as the request describes it, could build it as
//     described, and `possible` says honestly how much of it;
//   - repeats: it is what the site already has for the game.
// A tool is sound when it is useful and buildable and repeats nothing. For a
// game with no tool suggested the judge says whether that was right (the game
// needs none).
//
// A game passes with every tool sound, or with none where none was right.
// The gate is the share of games that pass, GAMES_PASS_MIN of them (the
// owner's bar, as the write-up eval's: the judge flags about one game a run
// for a near call, so requiring all would fail at random), and no game lost to
// an error. Latency is reported.

import { z } from 'zod';
import { latencyOf, readJson } from '../shared.ts';
import { SITE_TOOLS, toolsPrompt, type ToolIdea, type ToolSource } from '../../api/_lib/toolIdeas.ts';

/** The share of games that must pass for the run to pass: 8 of 10. */
const GAMES_PASS_MIN = 0.8;

/** The judge's answer's shape, as the API holds it to it (structured outputs). */
export const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    tools: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          useful: { type: 'boolean' },
          buildable: { type: 'boolean' },
          repeats: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['name', 'useful', 'buildable', 'repeats', 'reason'],
        additionalProperties: false,
      },
    },
    nothingRight: { type: 'boolean' },
    reason: { type: 'string' },
  },
  required: ['tools', 'nothingRight', 'reason'],
  additionalProperties: false,
};

const verdictShape = z.object({
  tools: z.array(
    z.object({
      name: z.string(),
      useful: z.boolean(),
      buildable: z.boolean(),
      repeats: z.boolean(),
      reason: z.string(),
    }),
  ),
  nothingRight: z.boolean(),
  reason: z.string(),
});

/** The judge's verdict on one game's tools. */
export type Verdict = z.infer<typeof verdictShape>;

/** The judge's answer read as a verdict, or null when it isn't one. */
export const readVerdict = (text: string): Verdict | null => readJson(verdictShape, text);

/** What the judge is asked about one game: the request the suggester saw, the site's own words, and the tools. */
export function buildJudgePrompt(source: ToolSource, ideas: readonly ToolIdea[]): string {
  const listed =
    ideas.length === 0
      ? 'None: the suggester found nothing worth a tool.'
      : ideas
          .map(
            (idea, i) =>
              `${i + 1}. ${idea.name}\n   Does: ${idea.does}\n   How: ${idea.how}\n   Possible: ${idea.possible}\n   Why: ${idea.why}`,
          )
          .join('\n');
  return [
    "You grade the tools a model suggested a board game collection's site could add for one game, to help people play it at the table. The model was told to suggest at most three, each only if it would help this game in particular, could be built by the site as it is described, and repeated nothing the site already has; and to suggest none when nothing would really help.",
    `What the model was given, its only sources:\n<request>\n${toolsPrompt(source)}\n</request>`,
    `What the model was told the site can and cannot do, and what this game already has:\n<site>\n${SITE_TOOLS}\nThis game already has: ${source.have.join('; ')}.\n</site>`,
    `The tools it suggested:\n<tools>\n${listed}\n</tools>`,
    'Answer with:',
    '- tools: one entry for each tool, in order, with name, and: useful (true when it would help people playing this game in particular; false for a feature every game would get, or one the game has no use for), buildable (true when the site, a phone-first single-page app with no connection between players\' phones, could build what is described; false when it needs what the request says the site cannot do, or the "possible" it gave is wrong), repeats (true when the site already has it for this game, or it is what an issue listed in the request is about), and reason in one sentence.',
    '- nothingRight: when no tool was suggested, true if the game really needs none (a party or filler game whose rules fit on a card), false if a careful person would have suggested one; when tools were suggested, always false.',
    '- reason: one sentence on the whole answer.',
  ].join('\n\n');
}

/** How one game went: its time, the tools suggested, the judge's verdict, or the error that stopped it. */
export interface GameResult {
  game: string;
  ms: number;
  ideas: ToolIdea[];
  /** What parseIdeas dropped from the model's answer, and why. */
  dropped: string[];
  verdict: Verdict | null;
  error: string | null;
}

/** Whether a tool is sound: useful, buildable and not already there. */
const sound = (tool: Verdict['tools'][number]) => tool.useful && tool.buildable && !tool.repeats;

/** Whether the game passes: every tool it got is sound, or it got none and the judge agrees none was right. */
export function passes(result: GameResult): boolean {
  const verdict = result.verdict;
  if (result.error || !verdict) return false;
  if (result.ideas.length === 0) return verdict.nothingRight;
  return verdict.tools.length === result.ideas.length && verdict.tools.every(sound);
}

export interface Summary {
  games: number;
  errors: number;
  /** Games that pass: the gate. */
  passed: number;
  /** Tools suggested over all the games, and how many of them were sound. */
  tools: number;
  soundTools: number;
  /** Games that got no tool, and how many of those the judge agrees needed none. */
  empty: number;
  rightlyEmpty: number;
  latency: { p50: number; p95: number; max: number };
  ok: boolean;
}

/** The run's totals. It passes when no game was lost to an error and at least GAMES_PASS_MIN of the games pass. */
export function summarize(results: readonly GameResult[]): Summary {
  const judged = results.filter((r) => r.verdict && !r.error);
  const times = judged.map((r) => r.ms);
  const errors = results.length - judged.length;
  const passed = results.filter(passes).length;
  const empty = judged.filter((r) => r.ideas.length === 0);
  return {
    games: results.length,
    errors,
    passed,
    tools: judged.reduce((n, r) => n + r.ideas.length, 0),
    soundTools: judged.reduce((n, r) => n + (r.verdict?.tools.filter(sound).length ?? 0), 0),
    empty: empty.length,
    rightlyEmpty: empty.filter((r) => r.verdict?.nothingRight).length,
    latency: latencyOf(times),
    ok: results.length > 0 && errors === 0 && passed >= GAMES_PASS_MIN * results.length,
  };
}

/** The scorecard: a line a game, then the totals. */
export function formatScorecard(summary: Summary, results: readonly GameResult[]): string {
  const lines = results.map((r) => {
    if (r.error || !r.verdict) return `  ${r.game}: ERROR ${r.error ?? 'no verdict'}`;
    const verdict = r.verdict;
    const tools =
      r.ideas.length === 0
        ? `no tools (${verdict.nothingRight ? 'rightly' : 'WRONGLY'})`
        : r.ideas
            .map((idea, i) => {
              const judged = verdict.tools[i];
              const says = !judged
                ? 'NOT JUDGED'
                : sound(judged)
                  ? 'sound'
                  : `UNSOUND ${JSON.stringify(judged.reason)}`;
              return `${JSON.stringify(idea.name)} (${idea.possible}) ${says}`;
            })
            .join('; ');
    const dropped = r.dropped.length ? `, dropped ${JSON.stringify(r.dropped)}` : '';
    return `  ${r.game}: ${passes(r) ? 'pass' : 'FAIL'}, ${tools}${dropped}, ${r.ms} ms`;
  });
  const s = summary;
  lines.push(
    '',
    `Games passing: ${s.passed}/${s.games} (${s.errors} errors)`,
    `Tools sound: ${s.soundTools}/${s.tools}; games with none that needed none: ${s.rightlyEmpty}/${s.empty}`,
    `Latency: p50 ${s.latency.p50} ms, p95 ${s.latency.p95} ms, max ${s.latency.max} ms`,
    s.ok ? 'PASS' : 'FAIL',
  );
  return lines.join('\n');
}
