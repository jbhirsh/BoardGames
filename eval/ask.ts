// The complete ask-a-question pipeline, for the eval: the grounding text, read
// from the database as the chat reads it, and the prompt production sends
// (api/_lib/rulesAssistant.ts), on the run's one
// client (run-eval.ts builds it: plan.ts's, on the owner's plan first, the
// API's sign-in used only past its limit, with the SDK's retries off), with the reply collected
// into one string. A failure on Anthropic's side gets one immediate retry, as
// in the chat. A refusal throws, so the eval counts it as an error, not a
// wrong answer.

import type Anthropic from '@anthropic-ai/sdk';
import { onceMore } from '../api/_lib/claude.ts';
import type { TokenUsage } from '../api/_lib/spend.ts';
import {
  assembleRulesText,
  streamRulesAnswer,
  type ChatHistoryEntry,
  type RulesTextReader,
} from '../api/_lib/rulesAssistant.ts';

export interface AskRulesAssistantOptions {
  slug: string;
  /** Extra rulebooks to read with the game's own, as assembleRulesText takes them. */
  parts?: string[];
  /** Where the rules text is read from. */
  reader: RulesTextReader;
  message: string;
  history?: ChatHistoryEntry[];
  /** Told the tokens the answer used (as the API counted them), once it is in: how the eval learns what a run cost and whether the cache was read. */
  onUsage?: (usage: TokenUsage) => void;
}

/** The assistant's answer to one question, as the chat would stream it, in one string. */
export async function askRulesAssistant(client: Anthropic, options: AskRulesAssistantOptions): Promise<string> {
  const rulesText = await assembleRulesText(options.reader, options.slug, options.parts);
  return onceMore(async () => {
    const chunks = await streamRulesAnswer(client, { rulesText, message: options.message, history: options.history });
    let answer = '';
    let usage: TokenUsage | undefined;
    for await (const chunk of chunks) {
      if (chunk.usage) usage = chunk.usage;
      if (chunk.text) answer += chunk.text;
      if (chunk.stop === 'refusal') throw new Error(`the assistant refused (${chunk.refusal ?? 'no category'})`);
    }
    if (usage) options.onUsage?.(usage);
    return answer;
  });
}
