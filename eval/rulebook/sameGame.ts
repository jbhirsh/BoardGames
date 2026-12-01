// The blind rulebook eval's second look (#391): a found rulebook that isn't
// the stored file word for word is often still the right game's rules (the
// publisher's own PDF, another translation or printing, another layout),
// which is a find the owner would approve. A short Claude call reads the
// start of each text and says whether both are one game's rules. Text
// overlap alone calls those "wrong", and a rate built on it counts a
// correct pick as a miss.

import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MAX_RETRIES } from '../../api/_lib/claude.ts';

const EXCERPT = 3000;

const SYSTEM = `You compare two rulebook texts, A and B, each extracted from a PDF (its start is shown). Say whether both are the rules of the same board or card game, the same base game and not an expansion or a different game. A different printing, translation, layout, publisher edition or reprint of the same game counts as the same game; a different game, an expansion, or a text that isn't game rules does not. Answer with one word: SAME or DIFFERENT.`;

/** The question put to the model: each text's start. */
export const sameGamePrompt = (stored: string, found: string) =>
  `A:\n${stored.slice(0, EXCERPT)}\n\nB:\n${found.slice(0, EXCERPT)}`;

/** The model's answer as a verdict: only a plain SAME counts. */
export const isSameGame = (answer: string) => /^\s*SAME\b/i.test(answer);

/** The real judge: whether the found text is the stored one's game, by a short Claude call. */
export function realJudge(client = new Anthropic({ maxRetries: CLAUDE_MAX_RETRIES })) {
  return async (stored: string, found: string): Promise<boolean> => {
    const response = await client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 10,
      system: SYSTEM,
      messages: [{ role: 'user', content: sameGamePrompt(stored, found) }],
    });
    const block = response.content[0];
    return block?.type === 'text' && isSameGame(block.text);
  };
}
