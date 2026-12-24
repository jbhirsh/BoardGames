// The judge every eval shares: Claude Sonnet 5.6 at medium effort, grading
// against a reference (#339). The same model as the drafters', by the owner's
// choice. Verdicts are structured output, so nothing parses PASS or FAIL from
// text. A refusal falls back server-side. A persisting refusal or truncated
// reply is an error, never a FAIL.
//
// The client uses CLAUDE_MAX_RETRIES, plus one immediate retry on Anthropic
// failures.

import type Anthropic from '@anthropic-ai/sdk';
import { onceMore } from '../api/_lib/claude.ts';

/** The judge's model, for every eval. */
export const JUDGE_MODEL = 'claude-sonnet-5-6';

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
      // Medium effort is the floor: at low effort the previous judge twice flagged a fair paraphrase. A
      // stronger model's low effort once missed rules in long rulebooks.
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
