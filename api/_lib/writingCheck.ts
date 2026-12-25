// The writing check Generate gives Claude as a tool (#696, #697): which sentences are over our
// limits. The limits are proseRules.ts, part of jbhirsh/ci's own file. A rule card's lines
// (cardWriting.ts) and a write-up's sections (writeUp.ts) are held to it the same way. What is over
// is noted for the owner, never refused.

import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { paragraphFindings } from './proseRules.ts';

/** What a row opens with to be a step or a bullet (src/utils/howtoLayout.ts reads the same marks). */
const ROW_MARK = /^(?:\d{1,2}[.)]|[-•])\s/;

/** The pieces of a text read alone: opening words, steps, bullets and table cells, without marks. */
export const piecesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((row) => row.trim())
    .flatMap((row) => (row.startsWith('|') ? row.split('|') : [row.replace(ROW_MARK, '')]))
    .map((piece) => piece.replace(/\*\*|[{}]/g, ''));

/** What is wrong with a text's writing, in the rule's words, and what to do. Empty when nothing is. */
export const writingProblems = (text: string): string[] =>
  piecesOf(text).flatMap((piece) => paragraphFindings(piece, { doc: false }).map((found) => found.problem));

/** What is over a limit in a text, each once, as the owner's sheet says it: "28 words, over 20". */
export function writingNotes(text: string): string[] {
  // The rule says what is over, then, past the colon, what a writer does about it.
  const notes = writingProblems(text).map((problem) => problem.replace(/:.*/s, ''));
  return [...new Set(notes)].map((note) => note.charAt(0).toUpperCase() + note.slice(1));
}

/** How many times Claude may have its lines checked before it answers. */
export const CHECKS_MAX = 2;

/** The check's name as a tool, in every request that has it. */
export const CHECK_NAME = 'check_writing';

/** The check as a tool, with what `use` says it is for. */
export const checkTool = (use: string): Anthropic.Tool => ({
  name: CHECK_NAME,
  description: `Says which of the lines given have a sentence over the writing limits, and what to do about each. ${use}`,
  input_schema: {
    type: 'object',
    properties: { lines: { type: 'array', items: { type: 'string' } } },
    required: ['lines'],
    additionalProperties: false,
  },
  strict: true,
});

const checkShape = z.object({ lines: z.array(z.string()) });

/** Each line over a writing limit and what is wrong with it, as Claude reads it; '' for none. */
export const writingReport = (lines: readonly string[]): string =>
  lines.flatMap((line) => writingProblems(line).map((problem) => `- "${line}": ${problem}`)).join('\n');

/** The answer to one call of the check, with `left` more to come. */
function checked(call: Anthropic.ToolUseBlock, left: number, finish: string): Anthropic.ToolResultBlockParam {
  const { data } = checkShape.safeParse(call.input);
  const said = data
    ? writingReport(data.lines) || 'Every sentence is inside the limits.'
    : 'Give the lines as a list of texts.';
  return {
    type: 'tool_result',
    tool_use_id: call.id,
    content: `${said}\n\n${left > 0 ? `You can check once more, or ${finish}.` : `That was the last check: ${finish} now.`}`,
  };
}

/**
 * Claude's reply once it is done checking. `send` sends `messages`, and each check and its answer
 * join them. `finish` is what Claude is told to do after.
 */
export async function afterChecks(
  messages: Anthropic.MessageParam[],
  send: () => Promise<Anthropic.Message>,
  finish: string,
): Promise<Anthropic.Message> {
  let response = await send();
  for (let left = CHECKS_MAX - 1; left >= 0; left -= 1) {
    const calls = response.content.filter((block) => block.type === 'tool_use');
    if (response.stop_reason !== 'tool_use' || calls.some((call) => call.name !== CHECK_NAME)) break;
    // The conversation only grows, as Claude's own turns (its thinking too) must go back as they came.
    messages.push(
      { role: 'assistant', content: response.content },
      { role: 'user', content: calls.map((call) => checked(call, left, finish)) },
    );
    response = await send();
  }
  return response;
}
