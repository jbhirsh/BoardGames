// The blind rulebook eval's second look (#391): a found rulebook that isn't
// the stored file word for word is often still the right game's rules (the
// publisher's own PDF, another translation or printing, another layout),
// which is a find the owner would approve. A short Claude call reads the
// start of each text and says whether both are one game's rules. Text
// overlap alone calls those "wrong", and a rate built on it counts a
// correct pick as a miss.

import Anthropic from '@anthropic-ai/sdk';

const EXCERPT = 3000;

const SYSTEM = `You are given a game's name and two rulebook texts, A and B, each extracted from a PDF (the start of each is shown, and the layout may be jumbled). A is known to be the owner's rulebook for that game. Say whether B is also the rules of that same game: the same base game, not an expansion, a variant sold as its own game, or a different game. A different printing, translation, layout, publisher edition or reprint counts as the same game. A text that isn't game rules (a catalogue, a web page's menu) does not. Answer with one word: SAME or DIFFERENT.`;

/** The question put to the model: each text's start. */
export const sameGamePrompt = (name: string, stored: string, found: string) =>
  `Game: ${name}\n\nA:\n${stored.slice(0, EXCERPT)}\n\nB:\n${found.slice(0, EXCERPT)}`;

/** The model's answer as a verdict: only a plain SAME counts. */
export const isSameGame = (answer: string) => /^\s*SAME\b/i.test(answer);

/** The real judge: whether the found text is the stored one's game, by a short Claude call. */
export function realJudge(client: Anthropic) {
  return async (name: string, stored: string, found: string): Promise<boolean> => {
    const response = await client.messages.create({
      model: 'claude-sonnet-5-6',
      // Room for Sonnet's thinking, which counts toward the limit, and the one word.
      max_tokens: 2048,
      output_config: { effort: 'low' },
      system: SYSTEM,
      messages: [{ role: 'user', content: sameGamePrompt(name, stored, found) }],
    });
    const block = response.content.find((b) => b.type === 'text');
    return block?.type === 'text' && isSameGame(block.text);
  };
}
