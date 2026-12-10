// The one judge every eval shares: Claude Haiku 5.5 at medium effort, grading
// an item against its reference (#339). Measured on the write-up eval's drafts
// against Sonnet 5.5 at medium: both caught every planted false claim, Haiku at
// about 40% less cost; at low effort it flagged a fair paraphrase twice, so
// medium is the floor (and the same effort at which a stronger model's low
// effort once missed rules in long rulebooks). It is the same model as the
// write-up drafter's, which the owner accepted for the cost. Its verdict
// comes back as structured output in the caller's schema, so nothing parses
// PASS or FAIL out of free text. A refusal falls back on the server
// (`fallbacks: "default"`); one that still refuses, or a reply that stopped
// for any reason but its end, is an error, never a FAIL, so a bad judgement
// can't pass as a wrong answer.
//
// The client is built with CLAUDE_MAX_RETRIES (api/_lib/claude.ts) and a
// failure on Anthropic's side gets one immediate retry, with no pause.

import type Anthropic from '@anthropic-ai/sdk';
import { onceMore } from '../api/_lib/claude.ts';

/** The judge's model, for every eval. */
export const JUDGE_MODEL = 'claude-haiku-5-5';

// Room for the judge's thinking (it counts against max_tokens) and its answer.
const JUDGE_MAX_TOKENS = 16384;

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['PASS', 'FAIL'] },
    reason: { type: 'string' },
  },
  required: ['verdict', 'reason'],
  additionalProperties: false,
};

/** The judge's answer to `prompt`, as the JSON text it wrote in `schema`'s shape; throws when it gave none. */
export async function askJudge(client: Anthropic, schema: Record<string, unknown>, prompt: string): Promise<string> {
  const response = await onceMore(() =>
    client.beta.messages.create({
      model: JUDGE_MODEL,
      max_tokens: JUDGE_MAX_TOKENS,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: prompt }],
    }),
  );
  if (response.stop_reason === 'refusal') {
    throw new Error(`the judge refused (${response.stop_details?.category ?? 'no category'})`);
  }
  if (response.stop_reason !== 'end_turn')
    throw new Error(`the judge stopped early (${response.stop_reason ?? 'no reason'})`);
  return response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
}

/** The judge's reply to `prompt` (buildJudgePrompt's) as a PASS or FAIL verdict, as the JSON text it wrote. */
export const judgeAnswer = (client: Anthropic, prompt: string): Promise<string> =>
  askJudge(client, VERDICT_SCHEMA, prompt);
