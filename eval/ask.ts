// The eval's whole ask-a-question pipeline. It reads grounding text from the database, as the
// chat does. It sends production's prompt (api/_lib/rulesAssistant.ts) on the run's one client,
// built by run-eval.ts, with SDK retries off. An Anthropic failure gets one immediate retry, as
// in chat. A refusal throws, counting as an error, not a wrong answer.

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
  /** Told the answer's tokens, as the API counted them: how the eval learns cost and cache reads. */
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
