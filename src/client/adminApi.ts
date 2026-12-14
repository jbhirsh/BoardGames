// The owner's calls to the API (api/graphql.ts, through client/graphql.ts),
// each a typed document from src/gql/: on the site and on the pages the
// emailed approve and deny links open, signed in. Every failure resolves to a message
// the form can show rather than throwing into React. The API's shapes are
// turned into the ones the admin controls work with: BoardGameGeek's
// outcome in utils/lookupNotice.ts's words, and absent fields undefined
// rather than null.

import {
  AddGameDocument,
  BoxArtCoversDocument,
  CreatePollDocument,
  DecideByLinkDocument,
  DecideSuggestionDocument,
  EmailedSuggestionDocument,
  EditGameDocument,
  FindAwardsDocument,
  MoveGameDocument,
  PendingSuggestionsDocument,
  PreviewGameDocument,
  PreviewBggIdDocument,
  RemoveGameDocument,
  type LookupOutcome as ApiOutcome,
  type PreviewFragment,
  type GameShownFragment,
  type SuggestionStatus,
} from '../gql/graphql';
import type { OwnAward } from '../utils/awards';
import type { LookupOutcome, PreviewDetails } from '../utils/lookupNotice';
import { request, type Result } from './graphql';

export type Outcome<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const OUTCOMES: Record<ApiOutcome, LookupOutcome> = {
  FOUND: 'found',
  AMBIGUOUS: 'ambiguous',
  NO_MATCH: 'no-match',
  NO_TOKEN: 'no-token',
  REFUSED: 'refused',
  UNAVAILABLE: 'unavailable',
};

/** A request's result with its data reshaped, or its error as it came. */
function map<T, U>(result: Result<T>, shape: (data: T) => U): Outcome<U> {
  return result.ok ? { ok: true, data: shape(result.data) } : { ok: false, error: result.error };
}

const done = () => undefined;

/**
 * The parts of a preview an entry keeps, the section it inferred among
 * them: BGG's name for the match was for the owner to see, and its summary
 * and honours the server asks BGG for itself.
 */
const storedDetails = (d: PreviewDetails) => ({
  bggId: d.rpg ? undefined : d.bggId,
  year: d.year,
  min: d.min,
  max: d.max,
  mins: d.mins,
  desc: d.desc,
  kw: d.kw,
  img: d.img,
  section: d.section,
  weight: d.weight,
});

export interface PendingSuggestion {
  id: string;
  game: string;
  name: string;
  note: string;
}

export async function fetchPending(signal?: AbortSignal): Promise<PendingSuggestion[]> {
  const result = await request(PendingSuggestionsDocument, {}, signal);
  if (!result.ok) throw new Error('fetch failed');
  return result.data.pendingSuggestions;
}

/** What an approval answers besides the item: how its BoardGameGeek lookup went. */
export interface LookedUp {
  lookup?: LookupOutcome;
}

const lookedUp = (lookup: ApiOutcome | null): LookedUp => (lookup ? { lookup: OUTCOMES[lookup] } : {});

/**
 * What the owner settled on before approving: a corrected name, and what the
 * preview found for it (null for nothing). Leave `details` out when no
 * preview came back, and the server looks the game up itself.
 */
export interface ApprovalChoice {
  game?: string;
  details?: PreviewDetails | null;
  /** The cover picked and framed for the game's box art, if the owner picked one. */
  art?: BoxArtPick;
}

/** A cover picked from a game's editions and how it is framed in the square (see utils/boxArtPlacement.ts). */
export interface BoxArtPick {
  imageId: number;
  zoom: number;
  x: number;
  y: number;
}

export const decideSuggestion = async (
  id: string,
  decision: 'approve' | 'deny',
  { game, details, art }: ApprovalChoice = {},
): Promise<Outcome<LookedUp>> =>
  map(
    await request(DecideSuggestionDocument, {
      id,
      decision: decision === 'approve' ? 'APPROVE' : 'DENY',
      game,
      ...(details !== undefined ? { details: details && storedDetails(details) } : {}),
      ...(art ? { art } : {}),
    }),
    (data) => lookedUp(data.decideSuggestion.lookup),
  );

export interface Preview {
  outcome: LookupOutcome;
  details?: PreviewDetails;
  /** With `ambiguous`: every game BoardGameGeek has under the name, for the owner to pick from. */
  matches?: PreviewDetails[];
}

const shown = (details: GameShownFragment): PreviewDetails => ({
  ...details,
  year: details.year ?? undefined,
  img: details.img ?? undefined,
  weight: details.weight ?? undefined,
  summary: details.summary ?? undefined,
  rpg: details.rpg ?? undefined,
  honours: details.honours.map((h) => ({ ...h, year: h.year ?? undefined })),
});

/** A preview as the admin controls read it. */
function toPreview({ outcome, details, matches }: PreviewFragment): Preview {
  return {
    outcome: OUTCOMES[outcome],
    ...(details ? { details: shown(details) } : {}),
    ...(matches ? { matches: matches.map(shown) } : {}),
  };
}

/** Looks a game up on BoardGameGeek without storing anything, for the add form and the queue to show. */
export const previewGame = async (game: string, signal?: AbortSignal): Promise<Outcome<Preview>> =>
  map(await request(PreviewGameDocument, { game }, signal), (data) => toPreview(data.previewGame));

/** Looks up the game a pasted BoardGameGeek link or id names, without storing anything. */
export const previewBggId = async (id: string, signal?: AbortSignal): Promise<Outcome<Preview>> =>
  map(await request(PreviewBggIdDocument, { id }, signal), (data) => toPreview(data.previewBggId));

export interface AddGameInput {
  game: string;
  name: string;
  note: string;
  /** What the preview found, or null to add it without details. */
  details: PreviewDetails | null;
  /** The cover picked and framed for its box art, if the owner picked one. */
  art?: BoxArtPick;
}

export const addGame = async ({ game, name, note, details, art }: AddGameInput): Promise<Outcome> =>
  map(
    await request(AddGameDocument, {
      game,
      name,
      note,
      details: details && storedDetails(details),
      ...(art ? { art } : {}),
    }),
    done,
  );

/** One cover the picker offers: an English edition's picture on BoardGameGeek. */
export interface BoxArtCover {
  imageId: number;
  thumbnail: string;
  name: string;
  year?: number;
  /** The game's own main image, which comes first. */
  main: boolean;
}

/** Why there are no covers to pick from, or the covers. */
export type CoversOutcome = 'found' | 'none' | 'no-token' | 'refused' | 'unavailable';

/** The covers BoardGameGeek lists for a game's English editions, for the picker. */
export const fetchCovers = async (
  bggId: number,
  signal?: AbortSignal,
): Promise<Outcome<{ outcome: CoversOutcome; covers: BoxArtCover[] }>> =>
  map(await request(BoxArtCoversDocument, { bggId }, signal), ({ boxArtCovers }) => ({
    outcome: boxArtCovers.outcome as CoversOutcome,
    covers: boxArtCovers.covers.map((c) => ({ ...c, year: c.year ?? undefined })),
  }));

export interface EditGameInput {
  id: string;
  game: string;
  details: {
    /** Players, mins and from are sent only when the owner changed them: a saved hours label stays as it was. */
    min?: number;
    max?: number;
    mins?: number;
    /** The shortest playing time of a range; left out, it follows `mins`. */
    from?: number;
    desc: string;
    /** The line its card shows, when the owner changed it. */
    short?: string;
    kw: string[];
    /** A BoardGameGeek id to move the game to; its details replace the stored ones except any changed here. */
    bgg?: string;
    /** The cover picked and framed for its box art; the art it has stays without one. */
    art?: BoxArtPick;
  };
  /** The day a game on Coming Soon is due ("2026-12-24"); blank clears it. Left out, it stays. */
  arriving?: string;
  /** The owner's own awards, replacing the stored ones. Left out, they stay. */
  awards?: OwnAward[];
}

/** What Generate found for the owner to tick. */
export interface FoundAward extends OwnAward {
  /** The host of the page that says so. */
  source: string;
}

export const editGame = async ({ id, game, details, arriving, awards }: EditGameInput): Promise<Outcome> =>
  map(await request(EditGameDocument, { id, game, details, arriving, awards }), done);

/** Has Claude look the web over for honours the game doesn't show; saves nothing. */
export const findAwards = async (id: string): Promise<Outcome<FoundAward[]>> =>
  map(await request(FindAwardsDocument, { id }), ({ findAwards: found }) => found.awards.map((a) => ({ ...a })));

export const removeGame = async (id: string): Promise<Outcome> => map(await request(RemoveGameDocument, { id }), done);

/** Where the owner can move a game to. */
export type MoveTarget = 'arriving' | 'owned';

const TARGETS = { arriving: 'ARRIVING', owned: 'OWNED' } as const;

/**
 * Moves a game one step: "Coming soon" (to `arriving`, with the group it
 * files under and an optional due label) or "It's arrived" (`owned`, with
 * the group, saved with the move). A refusal comes back as its message.
 */
export const moveGame = async (
  id: string,
  to: MoveTarget,
  { group, arriving }: { group?: string; arriving?: string } = {},
): Promise<Outcome> =>
  map(await request(MoveGameDocument, { id, to: TARGETS[to], group, arriving: arriving?.trim() || null }), done);

/** An emailed link's suggestion, and what BoardGameGeek has for it (or for `game`). */
export interface Emailed {
  game: string;
  name: string;
  note: string;
  /** Lower case, as the pages say it: pending, approved, denied, unsent, removed. */
  status: string;
  /** Still waiting on a decision. */
  open: boolean;
  /** Null once decided, or with no lookup configured. */
  preview: Preview | null;
}

/** Why an emailed link can't be used, or what went wrong: the API's message and code. */
export type LinkOutcome<T> = { ok: true; data: T } | { ok: false; error: string; code?: string; status?: string };

const OPEN: SuggestionStatus[] = ['PENDING', 'UNSENT'];

/** Reads an emailed link's suggestion, for the signed-in owner; changes nothing. */
export async function openEmailed(
  { id, game }: { id: string; game?: string },
  signal?: AbortSignal,
): Promise<LinkOutcome<Emailed>> {
  const result = await request(EmailedSuggestionDocument, { id, game }, signal);
  if (!result.ok) return result;
  const { suggestion, preview } = result.data.emailedSuggestion;
  return {
    ok: true,
    data: {
      game: suggestion.game,
      name: suggestion.name,
      note: suggestion.note,
      status: suggestion.status.toLowerCase(),
      open: OPEN.includes(suggestion.status),
      preview: preview ? toPreview(preview) : null,
    },
  };
}

/** Decides from an emailed link, with what its page showed. */
export async function decideByLink({
  id,
  decision,
  game,
  details,
}: { id: string; decision: 'approve' | 'deny' } & ApprovalChoice): Promise<LinkOutcome<LookedUp>> {
  const result = await request(DecideByLinkDocument, {
    id,
    decision: decision === 'approve' ? 'APPROVE' : 'DENY',
    game,
    ...(details !== undefined ? { details: details && storedDetails(details) } : {}),
  });
  return result.ok ? { ok: true, data: lookedUp(result.data.decideSuggestion.lookup) } : result;
}

/** Starts a game night poll of these shelf games under a title, answering its id (the page is at /poll/<id>). */
export const createPoll = async (title: string, games: string[]): Promise<Outcome<string>> =>
  map(await request(CreatePollDocument, { title, games }), (data) => data.createPoll.id);
