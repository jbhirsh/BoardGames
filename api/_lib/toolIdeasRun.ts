// A request for tool ideas and what it comes to (#391), the tools job's side
// of what writeUpRun.ts is for drafts: Claude's reply to a game's sources
// (api/_lib/toolIdeas.ts), retried once at once if it failed for a moment,
// each failure a ToolsRefused whose `line` is the one line the run's result
// step carries ("No ideas: …"). Imports no Sentry, as the script loads it
// under plain Node, so its siblings come by their `.ts` names.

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
 * The ideas for `source`, asked of Claude through `ask`. Throws a
 * ToolsRefused for a game with neither a rulebook nor a description, a spent
 * spend cap, a model that declined or took too long, or an answer that is cut
 * off or isn't a list of ideas; an answer with no idea worth keeping is a
 * result, not a refusal. Any other failure passes through.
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
