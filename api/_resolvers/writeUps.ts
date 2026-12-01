// A collection game's write-up, drafted by Claude for the owner to check
// (#391): Mutation.draftWriteUp drafts one and saves it, Query.writeUpDraft
// reads it back, Mutation.publishWriteUp writes the owner's edit of it into
// `games.detail` and Mutation.discardWriteUp throws it away. Every one is the
// owner's alone, sent as JSON, and only for a game on Coming Soon or in the
// collection. Removing a game deletes its draft with its other rows
// (removal.ts).
//
// A draft is written from the game's row, the text of every rulebook it has
// (`rulebook_text`) and its description (api/_lib/writeUp.ts says how).
// It is saved in `write_up_drafts`, never in `games`, so the games answer
// never carries it. There is no daily cap (the owner's decision): the spend
// cap set for the site in the Claude Console is the limit.
//
// Refusals, each with its own `extensions.code`:
//   - NO_SOURCES (409): neither a rulebook's text nor a description;
//   - SPEND_LIMIT (429): the Console's spend cap or the credit is spent;
//   - MODEL_REFUSED (502): Claude declined to write it;
//   - DRAFT_UNUSABLE (502): its answer was cut off, or isn't a write-up;
//   - MODEL_TIMEOUT (504): it took longer than WRITE_UP_TIMEOUT_MS;
//   - NOT_IN_COLLECTION (409): the game isn't on Coming Soon or the shelf;
//   - INVALID_WRITE_UP (400): a published write-up breaks the section rules;
//   - FORBIDDEN (403, context.ts's requireAdmin): not the owner, or not JSON.
// A failure on Anthropic's side gets one immediate retry, within the same
// time budget (api/_lib/claude.ts).

import * as Sentry from '@sentry/node';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { writeUpRuleProblems } from '../_db/collectionRules.js';
import { games, rulebooks, rulebookText, writeUpDrafts } from '../_db/schema.js';
import { isSpentLimit, onceMore } from '../_lib/claude.js';
import { SLUG_RE } from '../_lib/slug.js';
import {
  hasSources,
  isTimedOut,
  parseDraft,
  sectionsProblem,
  trimmed,
  ungrounded,
  writeUpSource,
  WRITE_UP_TIMEOUT_MS,
  type DraftReply,
  type Section,
  type WriteUpSource,
} from '../_lib/writeUp.js';
import { ApiError } from './errors.js';
import { PLACES } from './suggestions.js';

export interface WriteUpDeps {
  db: () => Promise<LibSQLDatabase>;
  /** One draft request, on a client the API builds (api/_api.ts), timing out after `timeoutMs`. */
  draft: (source: WriteUpSource, timeoutMs: number) => Promise<DraftReply>;
  /** The clock, in ms: a draft's time, and the deadline its retry shares. */
  now?: () => number;
  /** Test seam for the time the model gets, its retry included. */
  budgetMs?: number;
}

/** A draft as the owner's sheet reads it: each section with what in it is in none of the sources. */
export interface DraftAnswer {
  gameId: string;
  sections: (Section & { unsourced: string[] })[];
  createdAt: number;
}

type GameRow = typeof games.$inferSelect;
const COLLECTION = ['owned', 'arriving'] as const;

/** The game `id` names, if it is on Coming Soon or the shelf; refused otherwise. */
async function collectionGame(db: LibSQLDatabase, id: unknown): Promise<GameRow> {
  if (typeof id !== 'string' || !SLUG_RE.test(id)) throw new ApiError(400, 'invalid id');
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) throw new ApiError(404, 'game not found');
  if (game.status !== 'owned' && game.status !== 'arriving') {
    throw new ApiError(409, `${game.name} is ${PLACES[game.status]}, so it has no write-up here`, {
      code: 'NOT_IN_COLLECTION',
    });
  }
  return game;
}

/**
 * What a draft of `game` is written from: its row, its description and every
 * rulebook's text in its tabs' order (`rulebooks.position`), its own first,
 * put together by writeUpSource() as the eval puts it together.
 */
async function sourceOf(db: LibSQLDatabase, game: GameRow): Promise<WriteUpSource> {
  const rows = await db
    .select({ key: rulebooks.key, text: rulebookText.text })
    .from(rulebooks)
    .leftJoin(rulebookText, eq(rulebookText.key, rulebooks.key))
    .where(eq(rulebooks.gameId, game.id))
    .orderBy(asc(rulebooks.position));
  const texts = new Map(rows.flatMap((row) => (row.text === null ? [] : [[row.key, row.text] as const])));
  return writeUpSource(
    game,
    rows.map((row) => row.key),
    texts,
  );
}

const answerOf = (row: typeof writeUpDrafts.$inferSelect): DraftAnswer => ({
  gameId: row.gameId,
  sections: row.sections.map((s, i) => ({ ...s, unsourced: row.unsourced[i] ?? [] })),
  createdAt: row.createdAt,
});

/** Claude's answer for `source`, retried once at once if it failed for a moment; each failure refused as the header says. */
async function askClaude(deps: WriteUpDeps, source: WriteUpSource): Promise<DraftReply> {
  const now = deps.now ?? Date.now;
  const deadline = now() + (deps.budgetMs ?? WRITE_UP_TIMEOUT_MS);
  try {
    return await onceMore(() => deps.draft(source, Math.max(0, deadline - now())));
  } catch (err) {
    if (isSpentLimit(err)) {
      Sentry.captureMessage('write-up: the Claude spend cap or credit is spent', 'warning');
      throw new ApiError(429, "Claude's spend cap is reached, so there are no drafts until it resets.", {
        code: 'SPEND_LIMIT',
      });
    }
    if (isTimedOut(err)) {
      throw new ApiError(504, 'Claude took too long to draft the write-up. Try again.', { code: 'MODEL_TIMEOUT' });
    }
    throw err;
  }
}

/** The sections of Claude's answer, or the refusal it gets. */
function sectionsOf(reply: DraftReply, name: string): Section[] {
  if (reply.stop === 'refusal') {
    Sentry.captureMessage('write-up: the model declined to draft', {
      level: 'warning',
      tags: { refusal_category: reply.refusal ?? 'none' },
    });
    throw new ApiError(502, `Claude declined to draft a write-up for ${name}. Write one yourself, or try again.`, {
      code: 'MODEL_REFUSED',
    });
  }
  const parsed = reply.stop === 'end_turn' ? parseDraft(reply.text) : { refused: `it stopped early (${reply.stop})` };
  if ('refused' in parsed) {
    const message = `Claude's draft for ${name} couldn't be used (${parsed.refused}). Draft again.`;
    throw new ApiError(502, message, { code: 'DRAFT_UNUSABLE' }, new Error(parsed.refused));
  }
  return parsed.sections;
}

/** Drafts the game's write-up and saves it, replacing any earlier draft; answers the draft. */
export async function draftWriteUp(deps: WriteUpDeps, id: unknown): Promise<DraftAnswer> {
  const db = await deps.db();
  const game = await collectionGame(db, id);
  const source = await sourceOf(db, game);
  if (!hasSources(source)) {
    throw new ApiError(
      409,
      `${game.name} has neither a rulebook nor a description to draft from: add a description with Change details, or find its rulebook first.`,
      { code: 'NO_SOURCES' },
    );
  }
  const sections = sectionsOf(await askClaude(deps, source), game.name);
  const row = {
    gameId: game.id,
    sections,
    unsourced: ungrounded(sections, source),
    createdAt: (deps.now ?? Date.now)(),
  };
  // The game may have been removed or moved while Claude drafted: one
  // INSERT … SELECT writes the draft only if the game is still on Coming
  // Soon or the shelf as it runs.
  const saved = await db
    .insert(writeUpDrafts)
    .select(
      db
        .select({
          gameId: games.id,
          sections: sql`${JSON.stringify(row.sections)}`.as('sections'),
          unsourced: sql`${JSON.stringify(row.unsourced)}`.as('unsourced'),
          createdAt: sql`${row.createdAt}`.as('created_at'),
        })
        .from(games)
        .where(and(eq(games.id, game.id), inArray(games.status, [...COLLECTION]))),
    )
    .onConflictDoUpdate({
      target: writeUpDrafts.gameId,
      set: {
        sections: sql`excluded.sections`,
        unsourced: sql`excluded.unsourced`,
        createdAt: sql`excluded.created_at`,
      },
    })
    .returning({ gameId: writeUpDrafts.gameId });
  if (saved.length === 0) throw new ApiError(409, `${game.name} was moved just now: look again`);
  return answerOf(row);
}

/** The game's saved draft, or null. */
export async function writeUpDraft(deps: Pick<WriteUpDeps, 'db'>, id: unknown): Promise<DraftAnswer | null> {
  const db = await deps.db();
  const game = await collectionGame(db, id);
  const [row] = await db.select().from(writeUpDrafts).where(eq(writeUpDrafts.gameId, game.id));
  return row ? answerOf(row) : null;
}

/**
 * Publishes the owner's write-up as the game's `detail`, trimmed, once it
 * keeps the section rules (collectionRules.ts's, and writeUp.ts's count and
 * lengths), and deletes the draft; answers the sections as written.
 */
export async function publishWriteUp(
  deps: Pick<WriteUpDeps, 'db'>,
  id: unknown,
  sent: readonly Section[],
): Promise<Section[]> {
  const db = await deps.db();
  const game = await collectionGame(db, id);
  const sections = trimmed(sent);
  const problem = writeUpRuleProblems(sections)[0] ?? sectionsProblem(sections);
  if (problem) throw new ApiError(400, `The write-up can't be published: ${problem}.`, { code: 'INVALID_WRITE_UP' });
  await db.transaction(async (tx) => {
    const written = await tx
      .update(games)
      .set({ detail: sections })
      .where(and(eq(games.id, game.id), inArray(games.status, [...COLLECTION])))
      .returning({ id: games.id });
    if (written.length === 0) throw new ApiError(409, `${game.name} was moved just now: look again`);
    await tx.delete(writeUpDrafts).where(eq(writeUpDrafts.gameId, game.id));
  });
  return sections;
}

/** Deletes the game's draft, if it has one. */
export async function discardWriteUp(deps: Pick<WriteUpDeps, 'db'>, id: unknown): Promise<void> {
  const db = await deps.db();
  const game = await collectionGame(db, id);
  await db.delete(writeUpDrafts).where(eq(writeUpDrafts.gameId, game.id));
}
