// The eval's judge: Claude Sonnet 5.5 grading one answer against its
// reference (#339). It is a stronger model than the one answering, and a
// different one, so it doesn't grade its own answers. Its verdict comes back
// as structured output ({verdict, reason}), so nothing parses PASS or FAIL
// out of free text. A refusal on Sonnet 5.5 falls back on the server
// (`fallbacks: "default"`); one that still refuses, a reply that stopped for
// any reason but its end, or one that isn't the verdict (run-eval.ts) is an
// error, never a FAIL, so a bad judgement can't pass as a wrong answer.
//
// The client is built with CLAUDE_MAX_RETRIES (api/_lib/claude.ts) and a
// failure on Anthropic's side gets one immediate retry, with no pause.

import type Anthropic from '@anthropic-ai/sdk';
import { onceMore } from '../api/_lib/claude.ts';

/** The judge's model. */
export const JUDGE_MODEL = 'claude-sonnet-5-5';

// Room for the judge's thinking (it counts against max_tokens) and a
// one-line reason.
const JUDGE_MAX_TOKENS = 4096;

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['PASS', 'FAIL'] },
    reason: { type: 'string' },
  },
  required: ['verdict', 'reason'],
  additionalProperties: false,
};

/** The judge's reply to `prompt` (buildJudgePrompt's), as the JSON text it wrote; throws when it has none. */
export async function judgeAnswer(client: Anthropic, prompt: string): Promise<string> {
  const response = await onceMore(() =>
    client.beta.messages.create({
      model: JUDGE_MODEL,
      max_tokens: JUDGE_MAX_TOKENS,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: VERDICT_SCHEMA } },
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
