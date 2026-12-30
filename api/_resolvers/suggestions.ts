// Friends' suggestions and the wishlist (#290). A suggestion is stored `pending` and the owner
// emailed; a failed send marks it `unsent` to retry. Emailed pages only read (scanners follow
// links); only the owner's session decides.

import { suggestions, games } from '../_db/schema.js';
import {
  type GameRowType,
  listedAs,
  alreadyListed,
  ok,
  previewedDetails,
  gameFrom,
  saveInfo,
  normalize,
  validateGame,
  cleanNote,
  NOTE_ERROR,
} from './gameDetails.js';
import type { SuggestionsDeps } from './deps.js';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { LookupResult, LookupOutcome } from '../_lib/bgg.js';
import { type Mail, escapeHtml, mailLayout, button } from '../_lib/mail.js';
import { SLUG_RE, isSuggestionId, slugOfName, freeSlug } from '../_lib/slug.js';
import { ApiError } from './errors.js';
import { eq, inArray, desc, and } from 'drizzle-orm';
import { NAME_RE } from '../_lib/limits.js';
import { randomBytes } from 'node:crypto';
import { lookUp, detailsFor } from './lookups.js';
import { pickOf, artDeadline, pickArt, mainArt, writing } from './artPick.js';
import { checked as row, suggestionRow } from '../_db/validation.js';
import { must } from '../../shared/must.ts';

type SuggestionStatus = (typeof suggestions.$inferSelect)['status'];

const DECIDABLE = ['pending', 'unsent'] as const;

const decidable = (s: SuggestionStatus) => s === 'pending' || s === 'unsent';

/** A suggestion as the API answers it. */
export interface Suggestion {
  id: string;
  game: string;
  name: string;
  note: string;
  status: SuggestionStatus;
  createdAt: number;
  decidedAt?: number;
  /** Who put it on the list: a friend's suggestion, or the owner directly. */
  source: 'friend' | 'owner';
}

/** A wishlist game as the API answers it: its row, with the note of the suggestion it came from. */
export type WishlistGame = GameRowType & { note: string };

const view = (s: typeof suggestions.$inferSelect): Suggestion => ({
  id: s.id,
  game: s.gameName,
  name: s.name,
  note: s.note,
  status: s.status,
  createdAt: s.createdAt,
  ...(s.decidedAt == null ? {} : { decidedAt: s.decidedAt }),
  source: s.source,
});

function approvalMail(s: Suggestion, approveUrl: string, denyUrl: string): Mail {
  const note = s.note ? `<p style="margin:0 0 16px;color:#6E6E73">“${escapeHtml(s.note)}”</p>` : '';
  return {
    subject: `Game suggestion: ${s.game} (from ${s.name})`,
    html: mailLayout(
      `<h2 style="margin:0 0 6px">${escapeHtml(s.game)}</h2>
<p style="margin:0 0 16px;color:#6E6E73">Suggested by <strong>${escapeHtml(s.name)}</strong></p>
${note}
<p style="margin:0 0 20px">Sign in on the site to decide; these links open the page, which asks you to confirm.</p>
${button(approveUrl, 'Approve', '#0071E3')}${button(denyUrl, 'Deny', '#6E6E73')}`,
      'Only the owner, signed in, can decide a suggestion.',
    ),
  };
}

/** A suggestion by id: a malformed id is a 400, a missing one a 404. */
async function loadSuggestion(db: LibSQLDatabase, id: unknown, missing = 'suggestion not found') {
  if (typeof id !== 'string' || !SLUG_RE.test(id) || !isSuggestionId(id)) throw new ApiError(400, 'invalid id');
  const [found] = await db.select().from(suggestions).where(eq(suggestions.id, id));
  if (!found) throw new ApiError(404, missing);
  return found;
}

const NAME_ERROR = 'name must be 1–30 letters, digits, spaces or basic punctuation';

/** The trimmed display name, or null when it doesn't fit NAME_RE; anything but a string fails. */
function checkName(v: unknown): string | null {
  const name = typeof v === 'string' ? v.trim() : '';
  return NAME_RE.test(name) ? name : null;
}

const mintId = (deps: SuggestionsDeps) => (deps.randomId ?? (() => `sug-${randomBytes(6).toString('hex')}`))();

/**
 * A new game's id: its slug, numbered if taken, else `fallback`. A racing duplicate fails on the
 * primary key, never overwrites.
 */
async function mintGameId(db: LibSQLDatabase, game: string, fallback: string): Promise<string> {
  const slug = slugOfName(game);
  if (!slug) return fallback;
  const used = await Promise.all([
    db.select({ id: games.id }).from(games),
    db.select({ id: suggestions.id }).from(suggestions),
  ]);
  return freeSlug(slug, new Set(used.flat().map((r) => r.id)));
}

/** A suggestion or add's cleaned game, name and note; 400 naming the first that fails. */
function entryOf(input: { game: unknown; name: unknown; note?: unknown }): {
  game: string;
  name: string;
  note: string;
} {
  const g = validateGame(input.game);
  if (!g.ok) throw new ApiError(400, g.error);
  const name = checkName(input.name);
  if (name === null) throw new ApiError(400, NAME_ERROR);
  const note = cleanNote(input.note);
  if (note === null) throw new ApiError(400, NOTE_ERROR);
  return { game: g.game, name, note };
}

/** What a decision may bring besides its id: a corrected name and previewed details (null for none). */
export interface ApprovalInput {
  game?: unknown;
  details?: unknown;
  /** The cover picked and framed for the game's box art (BoxArtPick); an approval only. */
  art?: unknown;
}

/** The owner's queue: everything still waiting on a decision, the ones whose email never went out included. */
export async function pendingList(deps: SuggestionsDeps): Promise<Suggestion[]> {
  const db = await deps.db();
  const waiting = await db
    .select()
    .from(suggestions)
    .where(inArray(suggestions.status, [...DECIDABLE]))
    .orderBy(desc(suggestions.createdAt));
  return waiting.map(view);
}

/** The wishlist: written entries first, then site-added newest first, with their suggestion's note. */
export async function wishlist(deps: Pick<SuggestionsDeps, 'db'>): Promise<WishlistGame[]> {
  const db = await deps.db();
  return wishlistOf(...(await db.batch(wishlistReads(db))));
}

/** The two reads the wishlist is made of, unsent, so a caller can batch them with its own. */
export const wishlistReads = (db: LibSQLDatabase) =>
  [
    db.select().from(games).where(eq(games.status, 'wanted')),
    db
      .select({ gameId: suggestions.gameId, note: suggestions.note })
      .from(suggestions)
      .where(eq(suggestions.status, 'approved')),
  ] as const;

/** The wishlist from what `wishlistReads` read, newest first. */
export function wishlistOf(wanted: GameRowType[], notes: { gameId: string | null; note: string }[]): WishlistGame[] {
  const noteOf = new Map(notes.map((n) => [n.gameId, n.note]));
  return wanted
    .sort((a, b) => (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity) || a.name.localeCompare(b.name))
    .map((g) => ({ ...g, note: noteOf.get(g.id) ?? '' }));
}

/** The suggestion behind an emailed link: 400 for a bad id, 404 if missing. */
export async function openEmailed(deps: SuggestionsDeps, id: unknown): Promise<Suggestion> {
  if (typeof id !== 'string' || !SLUG_RE.test(id) || !isSuggestionId(id)) {
    throw new ApiError(400, 'This link is incomplete or mistyped. Open it again from the email.');
  }
  return view(await loadSuggestion(await deps.db(), id, 'There is no suggestion behind this link any more.'));
}

/**
 * What approve and deny pages show: the lookup for the friend's name or a correction in `game`.
 * Changes nothing; null once decided or without lookup.
 */
export async function previewEmailed(
  deps: SuggestionsDeps,
  item: Suggestion,
  game: unknown,
): Promise<LookupResult | null> {
  if (!decidable(item.status)) return null;
  let name = item.game;
  if (game !== undefined && game !== null) {
    const g = validateGame(game);
    if (!g.ok) throw new ApiError(400, `Nothing was looked up: the ${g.error}.`, { code: 'BAD_NAME' });
    name = g.game;
  }
  return lookUp(deps, name);
}

/** A decided suggestion as it now stands, and how its lookup went when one ran. */
export interface Decided {
  item: Suggestion | null;
  lookup?: LookupOutcome;
}

type Db = Awaited<ReturnType<SuggestionsDeps['db']>>;
type SuggestionRow = Awaited<ReturnType<typeof loadSuggestion>>;
type Looked = Awaited<ReturnType<typeof detailsFor>>;

/** The name and details an approval saves: what the owner changed, else what was suggested. */
async function approval(deps: SuggestionsDeps, db: Db, item: SuggestionRow, input: ApprovalInput) {
  let game = item.gameName;
  if (input.game !== undefined) {
    const g = validateGame(input.game);
    if (!g.ok) throw new ApiError(400, g.error);
    game = g.game;
  }
  const dup = await listedAs(db, game, item.id);
  if (dup) throw alreadyListed(dup, 'list');
  const given =
    input.details === undefined ? undefined : input.details === null ? null : ok(previewedDetails(input.details));
  return { game, saved: await detailsFor(deps, game, given) };
}

/** A decision to write: the suggestion, and for an approval the game it becomes. */
interface Decision {
  item: SuggestionRow;
  status: 'approved' | 'denied';
  added: { gameId: string; name: string; saved: Looked; art: Awaited<ReturnType<typeof pickArt>> | null } | null;
  at: number;
}

/** The suggestion as decided, or null if another decision got there first. */
function record(db: Db, { item, status, added, at }: Decision) {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(suggestions)
      .set({ status, decidedAt: at })
      .where(and(eq(suggestions.id, item.id), inArray(suggestions.status, [...DECIDABLE])))
      .returning();
    if (!updated) return null;
    if (!added) return updated;
    const { gameId, name, saved, art } = added;
    // The suggestion keeps its own id (the emailed links name it); the game has its own.
    await tx.insert(games).values(
      gameFrom({
        id: gameId,
        name,
        source: item.source,
        suggestedBy: item.source === 'friend' ? item.name : null,
        details: saved.details,
        at,
        art,
      }),
    );
    await saveInfo(tx, name, saved, at);
    const [linked] = await tx.update(suggestions).set({ gameId }).where(eq(suggestions.id, item.id)).returning();
    return linked;
  });
}

/**
 * Approves or denies a suggestion. Already decided is a 409 with `extensions.status`. Approval
 * may rename (409 onto a listed name). One conditional UPDATE decides once.
 */
export async function decideSuggestion(
  deps: SuggestionsDeps,
  input: ApprovalInput & { id: unknown; decision: 'approve' | 'deny' },
): Promise<Decided> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const pick = input.decision === 'approve' ? pickOf(input.art) : null;
  if (input.decision !== 'approve' && input.art != null) throw new ApiError(400, 'a denial has no box art');
  const deadline = artDeadline(deps, pick, 'the game');
  const mainDeadline = pick ? undefined : deps.art?.deadline();
  const item = await loadSuggestion(db, input.id);
  const already = (status: string) =>
    new ApiError(409, `${item.gameName} was already ${status}`, { code: 'ALREADY_DECIDED', status });
  if (!decidable(item.status)) throw already(item.status);

  const approved = input.decision === 'approve' ? await approval(deps, db, item, input) : null;
  const game = approved?.game ?? item.gameName;
  const saved = approved?.saved ?? null;
  // The game gets a readable id from its name, and its art file is named for it.
  const gameId = saved ? await mintGameId(db, game, item.id) : item.id;
  const picked = !saved
    ? null
    : pick && deadline
      ? await pickArt(deps, { gameId, bggId: saved.details?.bggId, name: game }, pick, deadline)
      : await mainArt(deps, { gameId, bggId: saved.details?.bggId, name: game }, mainDeadline);

  const decision: Decision = {
    item,
    status: approved ? 'approved' : 'denied',
    added: saved && { gameId, name: game, saved, art: picked },
    at: now(),
  };
  const decided = await writing(deps, db, picked, game, async () => {
    const result = await record(db, decision);
    if (!result) {
      const [current] = await db
        .select({ status: suggestions.status })
        .from(suggestions)
        .where(eq(suggestions.id, item.id));
      throw already(current && !decidable(current.status) ? current.status : 'decided');
    }
    return result;
  });
  return { item: view(decided), ...(saved?.lookup ? { lookup: saved.lookup } : {}) };
}

export interface AddInput {
  game: unknown;
  name: unknown;
  note?: unknown;
  details?: unknown;
  /** The cover picked and framed for the game's box art (BoxArtPick). */
  art?: unknown;
}

/** The owner adds to the wishlist, approved, no email; without previewed details it's looked up. */
export async function addGame(deps: SuggestionsDeps, input: AddInput): Promise<Decided> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const { game, name, note } = entryOf(input);
  const pick = pickOf(input.art);
  const deadline = artDeadline(deps, pick, game);
  const mainDeadline = pick ? undefined : deps.art?.deadline();
  const given =
    input.details === undefined ? undefined : input.details === null ? null : ok(previewedDetails(input.details));
  const dup = await listedAs(db, game);
  if (dup) throw alreadyListed(dup, 'list');
  const saved = await detailsFor(deps, game, given);

  const suggestionId = mintId(deps);
  const id = await mintGameId(db, game, suggestionId);
  const at = now();
  // Checked before any art is stored: nothing after the store's write may refuse without dropping it.
  const suggestion = row(
    suggestionRow,
    {
      id: suggestionId,
      gameName: game,
      name,
      note,
      status: 'approved',
      source: 'owner',
      gameId: id,
      createdAt: at,
      decidedAt: at,
    },
    `${game}'s suggestion`,
  );
  const picked =
    pick && deadline
      ? await pickArt(deps, { gameId: id, bggId: saved.details?.bggId, name: game }, pick, deadline)
      : await mainArt(deps, { gameId: id, bggId: saved.details?.bggId, name: game }, mainDeadline);
  await writing(deps, db, picked, game, () =>
    db.transaction(async (tx) => {
      await tx
        .insert(games)
        .values(
          gameFrom({ id, name: game, source: 'owner', suggestedBy: null, details: saved.details, at, art: picked }),
        );
      await tx.insert(suggestions).values(suggestion);
      const info = saveInfo(tx, game, saved, at);
      if (info) await info;
    }),
  );
  const [stored] = await db.select().from(suggestions).where(eq(suggestions.id, suggestionId));
  return { item: view(must(stored)), ...(saved.lookup ? { lookup: saved.lookup } : {}) };
}

export interface SuggestInput {
  game: unknown;
  name: unknown;
  note?: unknown;
}

/** BGG's spelling of `game` when it's only a matter of case, spacing or punctuation; otherwise `game`. */
async function spelt(deps: SuggestionsDeps, game: string): Promise<string> {
  if (!deps.spelling) return game;
  const bgg = await deps.spelling(game);
  return bgg && normalize(bgg) === normalize(game) && validateGame(bgg).ok ? bgg : game;
}

/** A new suggestion from the form, stored and then emailed to the owner. */
export async function suggestGame(deps: SuggestionsDeps, input: SuggestInput): Promise<Suggestion> {
  const { mailer } = deps;
  const now = deps.now ?? (() => Date.now());
  if (!mailer) throw new ApiError(503, 'Suggestions are not open yet');
  const { game: typed, name, note } = entryOf(input);
  const db = await deps.db();

  // Read-then-write: two different people suggesting the same game in the
  // same instant can both get through. Accepted; the owner just sees two
  // emails and approves one. A lock isn't worth it at this traffic.
  const dup = await listedAs(db, typed);
  if (dup) throw alreadyListed(dup, 'wishlist');
  const waiting = await db
    .select()
    .from(suggestions)
    .where(inArray(suggestions.status, [...DECIDABLE]));
  const sameGame = waiting.filter((s) => normalize(s.gameName) === normalize(typed));
  const pending = sameGame.find((s) => s.status === 'pending');
  if (pending) {
    throw new ApiError(409, `${pending.gameName} has already been suggested and is waiting for approval`);
  }
  // Only this person's unsent suggestion can be resent; another's stays beside it.
  const queued = sameGame.find((s) => s.status === 'unsent' && s.name.toLowerCase() === name.toLowerCase());

  const game = await spelt(deps, typed);
  const createdAt = now();
  const fresh = (id: string) =>
    row(
      suggestionRow,
      { id, gameName: game, name, note, status: 'pending', source: 'friend', createdAt },
      `${game}'s suggestion`,
    );

  // Store before emailing so links always resolve; a failed send marks it unsent. Resending keeps
  // the same id, in one transaction so no decision lands between; if already decided, it's new.
  const id = await db.transaction(async (tx) => {
    const taken = queued
      ? await tx
          .delete(suggestions)
          .where(and(eq(suggestions.id, queued.id), eq(suggestions.status, 'unsent')))
          .returning({ id: suggestions.id })
      : [];
    const kept = taken[0]?.id ?? mintId(deps);
    await tx.insert(suggestions).values(fresh(kept));
    return kept;
  });
  const item: Suggestion = { id, game, name, note, status: 'pending', createdAt, source: 'friend' };
  const link = (page: string) => `${deps.baseUrl()}/${page}?id=${encodeURIComponent(id)}`;

  try {
    await mailer.send(approvalMail(item, link('approve'), link('deny')));
  } catch (err) {
    // The owner may decide while the send is still trying, so only a pending record becomes unsent.
    await db
      .update(suggestions)
      .set({ status: 'unsent' })
      .where(and(eq(suggestions.id, id), eq(suggestions.status, 'pending')));
    throw err;
  }
  return item;
}
