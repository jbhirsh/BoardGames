// A write-up draft's request and result, for site and tools job (#391), with the owner's
// message and a run's `line`. DraftRefused carries HTTP status and Sentry notice. No Sentry
// import: plain Node loads it.

import { isSpentLimit, onceMore } from './claude.ts';
import {
  hasSources,
  isTimedOut,
  parseDraft,
  ungrounded,
  WRITE_UP_TIMEOUT_MS,
  type DraftReply,
  type Section,
  type WriteUpSource,
} from './writeUp.ts';

/** The refusals a draft can come to, each with its own `extensions.code` in the site's answer. */
export type RefusalCode = 'NO_SOURCES' | 'SPEND_LIMIT' | 'MODEL_REFUSED' | 'DRAFT_UNUSABLE' | 'MODEL_TIMEOUT';

/** What Sentry is told of a refusal that is worth a look, as captureMessage takes it. */
export interface Notice {
  message: string;
  tags?: Record<string, string>;
}

/** A draft that wasn't written, and why. */
export class DraftRefused extends Error {
  readonly code: RefusalCode;
  /** The HTTP status the site answers with. */
  readonly status: 409 | 429 | 502 | 504;
  /** The same in one line, for a run's result: "No draft: …". */
  readonly line: string;
  readonly notice?: Notice;
  constructor(
    code: RefusalCode,
    status: 409 | 429 | 502 | 504,
    message: string,
    line: string,
    extra: { notice?: Notice; cause?: unknown } = {},
  ) {
    super(message, extra.cause === undefined ? undefined : { cause: extra.cause });
    this.name = 'DraftRefused';
    this.code = code;
    this.status = status;
    this.line = line;
    this.notice = extra.notice;
  }
}

/** A draft: its sections, and for each what in it is in none of its sources. */
export interface Drafted {
  sections: Section[];
  /** The one-line description, when Claude's keeps the rules; else null, and `shortNote` says why. */
  short: string | null;
  shortNote: string | null;
  unsourced: string[][];
}

/** How a draft is asked for: Claude's reply to `source`, within `timeoutMs`. */
export type Ask = (source: WriteUpSource, timeoutMs: number) => Promise<DraftReply>;

/** The clock and the time Claude gets, each a seam for a test. */
export interface RunOptions {
  now?: () => number;
  budgetMs?: number;
}

/** Claude's reply for `source`, retried once at once if it failed for a moment, each failure a refusal. */
async function askClaude(
  ask: Ask,
  source: WriteUpSource,
  { now = Date.now, budgetMs }: RunOptions,
): Promise<DraftReply> {
  const deadline = now() + (budgetMs ?? WRITE_UP_TIMEOUT_MS);
  try {
    return await onceMore(() => ask(source, Math.max(0, deadline - now())));
  } catch (err) {
    if (isSpentLimit(err)) {
      throw new DraftRefused(
        'SPEND_LIMIT',
        429,
        "Claude's spend cap is reached, so there are no drafts until it resets.",
        "No draft: Claude's spend cap is reached.",
        { notice: { message: 'write-up: the Claude spend cap or credit is spent' } },
      );
    }
    if (isTimedOut(err)) {
      throw new DraftRefused(
        'MODEL_TIMEOUT',
        504,
        'Claude took too long to draft the write-up. Try again.',
        'No draft: Claude took too long.',
      );
    }
    throw err;
  }
}

/** The sections of Claude's reply, with its one-line description, or the refusal it gets. */
function sectionsOf(reply: DraftReply, name: string) {
  if (reply.stop === 'refusal') {
    throw new DraftRefused(
      'MODEL_REFUSED',
      502,
      `Claude declined to draft a write-up for ${name}. Write one yourself, or try again.`,
      'No draft: Claude declined to write one.',
      {
        notice: {
          message: 'write-up: the model declined to draft',
          tags: { refusal_category: reply.refusal ?? 'none' },
        },
      },
    );
  }
  const parsed = reply.stop === 'end_turn' ? parseDraft(reply.text) : { refused: `it stopped early (${reply.stop})` };
  if ('refused' in parsed) {
    throw new DraftRefused(
      'DRAFT_UNUSABLE',
      502,
      `Claude's draft for ${name} couldn't be used (${parsed.refused}). Draft again.`,
      `No draft: Claude's answer couldn't be used (${parsed.refused}).`,
      { cause: new Error(parsed.refused) },
    );
  }
  return parsed;
}

/**
 * The draft of `source` via `ask`. Throws DraftRefused for no sources, spent cap, refusal,
 * timeout or a bad answer; other errors pass.
 */
export async function draftFrom(ask: Ask, source: WriteUpSource, options: RunOptions = {}): Promise<Drafted> {
  if (!hasSources(source)) {
    throw new DraftRefused(
      'NO_SOURCES',
      409,
      `${source.name} has neither a rulebook nor a description to draft from: add a description with Edit, or find its rulebook first.`,
      'No draft: the game has neither a rulebook nor a description.',
    );
  }
  const { sections, short, shortNote } = sectionsOf(await askClaude(ask, source, options), source.name);
  return { sections, short, shortNote, unsourced: ungrounded(sections, source) };
}
