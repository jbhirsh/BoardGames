// Asks for tool ideas (#391), like writeUpRun.ts: retried once if transient; failures are
// ToolsRefused with a `line` for the result. No Sentry; `.ts` imports.

import { isSpentLimit, onceMore } from './claude.ts';
import { parseIdeas, TOOLS_TIMEOUT_MS, type ToolIdea, type ToolSource } from './toolIdeas.ts';
import { isTimedOut, type DraftReply } from './writeUp.ts';

/** A request that came to nothing, and why, in a line. */
export class ToolsRefused extends Error {
  /** The same in one line, for a run's result: "No ideas: …". */
  readonly line: string;
  constructor(line: string, options?: { cause?: unknown }) {
    super(line, options);
    this.name = 'ToolsRefused';
    this.line = line;
  }
}

/** The ideas Claude gave, and why it gave no more (what was dropped, for the log). */
export interface Suggested {
  ideas: ToolIdea[];
  dropped: string[];
}

/** How ideas are asked for: Claude's reply to `source`, within `timeoutMs`. */
export type AskIdeas = (source: ToolSource, timeoutMs: number) => Promise<DraftReply>;

/** The clock and the time Claude gets, each a seam for a test. */
export interface RunOptions {
  now?: () => number;
  budgetMs?: number;
}

/** The reply, retried once at once if it failed for a moment, each failure a refusal. */
async function askClaude(ask: AskIdeas, source: ToolSource, { now = Date.now, budgetMs }: RunOptions) {
  const deadline = now() + (budgetMs ?? TOOLS_TIMEOUT_MS);
  try {
    return await onceMore(() => ask(source, Math.max(0, deadline - now())));
  } catch (err) {
    if (isSpentLimit(err)) throw new ToolsRefused("No ideas: Claude's spend cap is reached.");
    if (isTimedOut(err)) throw new ToolsRefused('No ideas: Claude took too long.');
    throw err;
  }
}

/**
 * Ideas for `source` via `ask`. Throws ToolsRefused for no sources, spent cap, refusal,
 * timeout or bad answer; none worth keeping is a result.
 */
export async function suggestFrom(ask: AskIdeas, source: ToolSource, options: RunOptions = {}): Promise<Suggested> {
  const hasBook = source.rulebooks.some((text) => text.trim() !== '');
  if (!hasBook && source.description.trim() === '') {
    throw new ToolsRefused('No ideas: the game has neither a rulebook nor a description.');
  }
  const reply = await askClaude(ask, source, options);
  if (reply.stop === 'refusal') throw new ToolsRefused('No ideas: Claude declined.');
  const parsed =
    reply.stop === 'end_turn' ? parseIdeas(reply.text, source.seen) : { refused: `it stopped early (${reply.stop})` };
  if ('refused' in parsed) {
    throw new ToolsRefused(`No ideas: Claude's answer couldn't be used (${parsed.refused}).`, {
      cause: new Error(parsed.refused),
    });
  }
  return parsed;
}
