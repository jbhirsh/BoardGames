/* eslint-disable */
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** One of the owner's own awards, as an edit sends it: the result is Winner, Nominee, Finalist or Inductee. */
export type AwardInput = {
  name: string;
  result: string;
  year: number;
};

/** A cover chosen from boxArtCovers and how it is framed in the square; every field is required. */
export type BoxArtPick = {
  /** BoardGameGeek's image id of the cover, one of boxArtCovers' for the game. */
  imageId: number;
  /** Where the cover sits along an axis it overflows, from 0 (its start shows) to 1 (its end). */
  x: number;
  y: number;
  /** 0 shows the whole cover inside the square, 0.5 fills it, 1 is twice that. */
  zoom: number;
};

/** Where a collection game is: on the shelf, or bought and on its way. */
export type CollectionStatus =
  | 'ARRIVING'
  | 'OWNED';

export type Decision =
  | 'APPROVE'
  | 'DENY';

/** The owner's edits; a field left out keeps what is stored, and `type: null` files it under "Suggested by friends". */
export type DetailsEdit = {
  /** A cover picked and framed for the game's box art, replacing the one it has; without it the art stays as it is. */
  art?: BoxArtPick | null | undefined;
  /** A BoardGameGeek game link or id to move the game to: its details replace the stored ones, except any changed in this same edit. */
  bgg?: string | null | undefined;
  desc?: string | null | undefined;
  /** The shortest playing time of a range ("30" in "30–45 min"); left out, it follows `mins`. */
  from?: number | null | undefined;
  kw?: Array<string> | null | undefined;
  max?: number | null | undefined;
  min?: number | null | undefined;
  mins?: number | null | undefined;
  /** The one line its card shows; saved as written, and then no longer replaced by BoardGameGeek's summary. */
  short?: string | null | undefined;
  type?: string | null | undefined;
};

/** Details previewed before an approval or an add, sent back so the game isn't looked up twice. */
export type DetailsInput = {
  bggId?: number | null | undefined;
  desc?: string | null | undefined;
  img?: string | null | undefined;
  kw?: Array<string> | null | undefined;
  max?: number | null | undefined;
  min?: number | null | undefined;
  mins?: number | null | undefined;
  /** The section the preview inferred. */
  section?: string | null | undefined;
  /** BoardGameGeek's weight, as the preview found it. */
  weight?: number | null | undefined;
  year?: number | null | undefined;
};

/** Where a fill-in run, or one of its jobs, stands. NONE: no run. */
export type FillInState =
  | 'FAILED'
  | 'NONE'
  | 'RUNNING'
  | 'SUCCEEDED';

export type GameSource =
  /** Written into the site's code before it moved to the database. */
  | 'CURATED'
  | 'FRIEND'
  | 'OWNER';

export type HistoryEntry = {
  content: string;
  role: Role;
};

/** How a BoardGameGeek lookup went. */
export type LookupOutcome =
  /** Several games have the name; `Preview.matches` lists them for the owner to pick from. */
  | 'AMBIGUOUS'
  | 'FOUND'
  | 'NO_MATCH'
  /** BGG_API_TOKEN isn't set, so BoardGameGeek wasn't asked. */
  | 'NO_TOKEN'
  /** BoardGameGeek refused the token. */
  | 'REFUSED'
  | 'UNAVAILABLE';

/** Where the owner can move a game to, and where a moved game is now. */
export type MoveTarget =
  | 'ARRIVING'
  | 'OWNED';

/** A logged play's new date, part and players; its campaign game and house rules are kept when left out. */
export type PlayEdit = {
  chapter?: string | null | undefined;
  houseRules?: Array<string> | null | undefined;
  id: string;
  part?: string | null | undefined;
  playedOn: string;
  players: Array<PlayPlayerInput>;
};

/** A play to log; part left out is the game itself. */
export type PlayInput = {
  chapter?: string | null | undefined;
  gameId: string;
  houseRules?: Array<string> | null | undefined;
  id: string;
  part?: string | null | undefined;
  playedOn: string;
  players: Array<PlayPlayerInput>;
};

/** One player of a play to log: a name of 1 to 24 characters, a total or none, and whether they won. */
export type PlayPlayerInput = {
  name: string;
  score?: number | null | undefined;
  won: boolean;
};

export type PollFiltersInput = {
  exactMins: number;
  keywords: Array<string>;
  maxMins: number;
  players: number;
  search: string;
};

export type Role =
  | 'MODEL'
  | 'USER';

/** One section of a write-up the owner publishes. */
export type SectionInput = {
  body: string;
  heading: string;
};

export type SuggestionStatus =
  | 'APPROVED'
  | 'DENIED'
  | 'PENDING'
  /** The owner removed its game, which is deleted: the suggestion stays so its emailed links can say so. */
  | 'REMOVED'
  /** Stored, but the email to the owner failed: off the active list, still in the owner's queue. */
  | 'UNSENT';

export type PendingSuggestionsQueryVariables = Exact<{ [key: string]: never; }>;


export type PendingSuggestionsQuery = { pendingSuggestions: Array<{ id: string, game: string, name: string, note: string }> };

export type PreviewGameQueryVariables = Exact<{
  game: string;
}>;


export type PreviewGameQuery = { previewGame: { outcome: LookupOutcome, details: { bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> } | null, matches: Array<{ bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> }> | null } };

export type PreviewBggIdQueryVariables = Exact<{
  id: string;
}>;


export type PreviewBggIdQuery = { previewBggId: { outcome: LookupOutcome, details: { bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> } | null, matches: Array<{ bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> }> | null } };

export type BoxArtCoversQueryVariables = Exact<{
  bggId: number;
}>;


export type BoxArtCoversQuery = { boxArtCovers: { outcome: string, covers: Array<{ imageId: number, thumbnail: string, name: string, year: number | null, main: boolean }> } };

export type DecideSuggestionMutationVariables = Exact<{
  id: string;
  decision: Decision;
  game?: string | null | undefined;
  details?: DetailsInput | null | undefined;
  art?: BoxArtPick | null | undefined;
}>;


export type DecideSuggestionMutation = { decideSuggestion: { lookup: LookupOutcome | null } };

export type AddGameMutationVariables = Exact<{
  game: string;
  name: string;
  note?: string | null | undefined;
  details?: DetailsInput | null | undefined;
  art?: BoxArtPick | null | undefined;
}>;


export type AddGameMutation = { addGame: { lookup: LookupOutcome | null } };

export type EditGameMutationVariables = Exact<{
  id: string;
  game?: string | null | undefined;
  details?: DetailsEdit | null | undefined;
  arriving?: string | null | undefined;
  awards?: Array<AwardInput> | AwardInput | null | undefined;
}>;


export type EditGameMutation = { editGame: { id: string } | null };

export type RemoveGameMutationVariables = Exact<{
  id: string;
}>;


export type RemoveGameMutation = { removeGame: boolean };

export type MoveGameMutationVariables = Exact<{
  id: string;
  to: MoveTarget;
  group?: string | null | undefined;
  arriving?: string | null | undefined;
}>;


export type MoveGameMutation = { moveGame: { id: string, status: MoveTarget } };

export type PreviewFragment = { outcome: LookupOutcome, details: { bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> } | null, matches: Array<{ bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> }> | null };

export type GameShownFragment = { bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> };

export type FindAwardsMutationVariables = Exact<{
  id: string;
}>;


export type FindAwardsMutation = { findAwards: { awards: Array<{ name: string, year: number, result: string, source: string }> } };

export type SessionQueryVariables = Exact<{ [key: string]: never; }>;


export type SessionQuery = { session: { admin: boolean } };

export type CampaignPicturesQueryVariables = Exact<{
  scene: string;
}>;


export type CampaignPicturesQuery = { campaignPictures: Array<{ name: string, image: string }> };

export type FillInRunQueryVariables = Exact<{
  id: string;
}>;


export type FillInRunQuery = { fillInRun: { available: boolean, state: FillInState, url: string | null, jobs: Array<{ name: string, state: FillInState, summary: string | null }> } };

export type StartFillInMutationVariables = Exact<{
  id: string;
  toolsOnly?: boolean | null | undefined;
}>;


export type StartFillInMutation = { startFillIn: { available: boolean, state: FillInState, url: string | null, jobs: Array<{ name: string, state: FillInState, summary: string | null }> } };

export type RulebookReviewQueryVariables = Exact<{
  id: string;
}>;


export type RulebookReviewQuery = { rulebookReview: { waiting: boolean, url: string | null, host: string | null, publisher: string | null, sourceWords: string | null, size: number | null, hash: string | null, pdfUrl: string | null, checks: Array<{ label: string, ok: boolean, note: string }> } };

export type ApproveRulebookMutationVariables = Exact<{
  id: string;
  hash: string;
}>;


export type ApproveRulebookMutation = { approveRulebook: { available: boolean, state: FillInState, url: string | null, jobs: Array<{ name: string, state: FillInState, summary: string | null }> } };

export type TurnDownRulebookMutationVariables = Exact<{
  id: string;
  hash: string;
}>;


export type TurnDownRulebookMutation = { turnDownRulebook: { available: boolean, state: FillInState, url: string | null, jobs: Array<{ name: string, state: FillInState, summary: string | null }> } };

export type RunFragment = { available: boolean, state: FillInState, url: string | null, jobs: Array<{ name: string, state: FillInState, summary: string | null }> };

export type GameCardsQueryVariables = Exact<{
  id: string;
  part?: string | null | undefined;
}>;


export type GameCardsQuery = { gameCards: Array<{ kind: string, status: string, body: string, updatedAt: number, tooLong: Array<{ line: string, note: string }> }> };

export type GenerateGameCardsMutationVariables = Exact<{
  id: string;
  kinds?: Array<string> | string | null | undefined;
  part?: string | null | undefined;
}>;


export type GenerateGameCardsMutation = { generateGameCards: { kept: Array<string>, notStored: Array<string>, cards: Array<{ kind: string, status: string, body: string, updatedAt: number, tooLong: Array<{ line: string, note: string }> }>, unsourced: Array<{ kind: string, text: string, reason: string }> } };

export type SaveGameCardMutationVariables = Exact<{
  id: string;
  kind: string;
  body: string;
  approve: boolean;
  part?: string | null | undefined;
}>;


export type SaveGameCardMutation = { saveGameCard: { kind: string, status: string, body: string, updatedAt: number, tooLong: Array<{ line: string, note: string }> } };

export type DiscardGameCardMutationVariables = Exact<{
  id: string;
  kind: string;
  part?: string | null | undefined;
}>;


export type DiscardGameCardMutation = { discardGameCard: boolean };

export type OwnerCardFragment = { kind: string, status: string, body: string, updatedAt: number, tooLong: Array<{ line: string, note: string }> };

export type KingdomPicturesQueryVariables = Exact<{
  whole: boolean;
}>;


export type KingdomPicturesQuery = { kingdomPictures: Array<{ name: string, image: string }> };

export type EmailedSuggestionQueryVariables = Exact<{
  id: string;
  game?: string | null | undefined;
}>;


export type EmailedSuggestionQuery = { emailedSuggestion: { suggestion: { game: string, name: string, note: string, status: SuggestionStatus }, preview: { outcome: LookupOutcome, details: { bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> } | null, matches: Array<{ bggId: number, name: string, year: number | null, min: number, max: number, mins: number, desc: string, kw: Array<string>, img: string | null, weight: number | null, section: string, summary: string | null, rpg: boolean | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> }> | null } | null } };

export type DecideByLinkMutationVariables = Exact<{
  id: string;
  decision: Decision;
  game?: string | null | undefined;
  details?: DetailsInput | null | undefined;
}>;


export type DecideByLinkMutation = { decideSuggestion: { lookup: LookupOutcome | null, item: { game: string } | null } };

export type LogPlayMutationVariables = Exact<{
  play: PlayInput;
}>;


export type LogPlayMutation = { logPlay: { id: string } };

export type EditPlayMutationVariables = Exact<{
  play: PlayEdit;
}>;


export type EditPlayMutation = { editPlay: { id: string } };

export type DeletePlayMutationVariables = Exact<{
  id: string;
}>;


export type DeletePlayMutation = { deletePlay: boolean };

export type PlaysQueryVariables = Exact<{ [key: string]: never; }>;


export type PlaysQuery = { plays: Array<{ id: string, gameId: string, part: string, playedOn: string, createdAt: number, chapter: string, houseRules: Array<string>, players: Array<{ name: string, score: number | null, won: boolean }> }> };

export type CampaignStartQueryVariables = Exact<{
  gameId: string;
}>;


export type CampaignStartQuery = { campaignStart: number | null };

export type StartCampaignMutationVariables = Exact<{
  gameId: string;
}>;


export type StartCampaignMutation = { startCampaign: number };

export type LastPlaysQueryVariables = Exact<{ [key: string]: never; }>;


export type LastPlaysQuery = { plays: Array<{ id: string, gameId: string, part: string, playedOn: string }> };

export type PollShownFragment = { id: string, title: string, games: Array<string>, closesAt: number, masked: boolean, addedGames: Array<{ key: string, name: string, players: string, dur: string, img: string | null, addedBy: string, awards: Array<{ name: string, year: number | null, result: string }> }>, filters: { players: number, maxMins: number, exactMins: number, keywords: Array<string>, search: string } | null, ballots: Array<{ name: string, picks: Array<string>, alias: string | null }>, mine: { name: string, picks: Array<string>, alias: string | null } | null };

export type PollQueryVariables = Exact<{
  id: string;
  voterId?: string | null | undefined;
}>;


export type PollQuery = { poll: { id: string, title: string, games: Array<string>, closesAt: number, masked: boolean, addedGames: Array<{ key: string, name: string, players: string, dur: string, img: string | null, addedBy: string, awards: Array<{ name: string, year: number | null, result: string }> }>, filters: { players: number, maxMins: number, exactMins: number, keywords: Array<string>, search: string } | null, ballots: Array<{ name: string, picks: Array<string>, alias: string | null }>, mine: { name: string, picks: Array<string>, alias: string | null } | null } };

export type SearchPollGamesQueryVariables = Exact<{
  query: string;
}>;


export type SearchPollGamesQuery = { searchPollGames: Array<{ id: number, name: string, year: number | null, players: string, dur: string, desc: string, img: string | null }> };

export type CreatePollMutationVariables = Exact<{
  title: string;
  games: Array<string> | string;
  filters?: PollFiltersInput | null | undefined;
  image?: string | null | undefined;
}>;


export type CreatePollMutation = { createPoll: { id: string } };

export type SetBallotMutationVariables = Exact<{
  pollId: string;
  voterId: string;
  name: string;
  picks: Array<string> | string;
}>;


export type SetBallotMutation = { setBallot: { id: string, title: string, games: Array<string>, closesAt: number, masked: boolean, addedGames: Array<{ key: string, name: string, players: string, dur: string, img: string | null, addedBy: string, awards: Array<{ name: string, year: number | null, result: string }> }>, filters: { players: number, maxMins: number, exactMins: number, keywords: Array<string>, search: string } | null, ballots: Array<{ name: string, picks: Array<string>, alias: string | null }>, mine: { name: string, picks: Array<string>, alias: string | null } | null } };

export type AddPollGameMutationVariables = Exact<{
  pollId: string;
  voterId: string;
  name: string;
  bggId: number;
}>;


export type AddPollGameMutation = { addPollGame: { id: string, title: string, games: Array<string>, closesAt: number, masked: boolean, addedGames: Array<{ key: string, name: string, players: string, dur: string, img: string | null, addedBy: string, awards: Array<{ name: string, year: number | null, result: string }> }>, filters: { players: number, maxMins: number, exactMins: number, keywords: Array<string>, search: string } | null, ballots: Array<{ name: string, picks: Array<string>, alias: string | null }>, mine: { name: string, picks: Array<string>, alias: string | null } | null } };

export type RulePicturesQueryVariables = Exact<{
  names: Array<string> | string;
}>;


export type RulePicturesQuery = { rulePictures: Array<{ name: string, image: string, dark: string | null }> };

export type AskRulesSubscriptionVariables = Exact<{
  slug: string;
  message: string;
  history?: Array<HistoryEntry> | HistoryEntry | null | undefined;
  parts?: Array<string> | string | null | undefined;
}>;


export type AskRulesSubscription = { askRules: string };

export type ToolIdeasQueryVariables = Exact<{
  id: string;
}>;


export type ToolIdeasQuery = { toolIdeas: Array<{ id: number, name: string, does: string, how: string, why: string }> };

export type DismissToolIdeaMutationVariables = Exact<{
  id: string;
  ideaId: number;
}>;


export type DismissToolIdeaMutation = { dismissToolIdea: boolean };

export type IdeaFragment = { id: number, name: string, does: string, how: string, why: string };

export type WishlistVotesQueryVariables = Exact<{
  ids: Array<string> | string;
  anonId?: string | null | undefined;
}>;


export type WishlistVotesQuery = { wishlistVotes: { myVotes: Array<string>, counts: Array<{ id: string, count: number }> } };

export type VoteMutationVariables = Exact<{
  itemId: string;
  anonId: string;
  vote: number;
}>;


export type VoteMutation = { vote: { count: number } };

export type ApprovedCardsQueryVariables = Exact<{ [key: string]: never; }>;


export type ApprovedCardsQuery = { approvedCards: Array<{ gameId: string, kind: string, body: string }> };

export type GamesQueryVariables = Exact<{ [key: string]: never; }>;


export type GamesQuery = { games: { wishlist: Array<{ id: string, name: string, source: GameSource, suggestedBy: string | null, note: string, players: string | null, minPlayers: number, maxPlayers: number, dur: string | null, minutes: number, description: string, keywords: Array<string>, section: string | null, expands: string | null, expandsKind: string | null, video: string | null, image: string | null, bggId: number | null, rpgId: number | null, year: number | null, short: string | null, art: { url: string, hash: string, edge: string | null } | null, detail: Array<{ heading: string, body: string }>, rulebooks: Array<{ key: string, sub: string | null, slug: string | null, label: string | null, url: string | null, size: number | null, hash: string | null, changes: Array<{ says: string, use: string }> | null }> }>, bgg: Array<{ bggId: number, name: string, summary: string | null, weight: number | null, honours: Array<{ name: string, year: number | null, result: string, own: boolean | null }> }>, scorePictures: Array<{ name: string, image: string, dark: string | null, framed: boolean }>, collection: Array<{ id: string, status: CollectionStatus, arriving: string | null, group: string, name: string, players: string, minPlayers: number, maxPlayers: number, dur: string, minutes: number, short: string, description: string, keywords: Array<string>, video: string, image: string, bggId: number | null, rpgId: number | null, weight: number | null, bggSummary: boolean, art: { url: string, hash: string, edge: string | null } | null, detail: Array<{ heading: string, body: string }>, houseRules: Array<{ name: string, text: string }>, rulebooks: Array<{ key: string, sub: string | null, slug: string | null, label: string | null, url: string | null, size: number | null, hash: string | null, changes: Array<{ says: string, use: string }> | null }>, subgames: Array<{ slug: string, kind: string, name: string, players: string, minPlayers: number, maxPlayers: number, dur: string, minutes: number, short: string, description: string | null, video: string, bggId: number | null, weight: number | null, keywords: Array<string>, detail: Array<{ heading: string, body: string }>, art: { url: string, hash: string, edge: string | null } | null }> }> } };

export type SuggestGameMutationVariables = Exact<{
  game: string;
  name: string;
  note?: string | null | undefined;
}>;


export type SuggestGameMutation = { suggestGame: { id: string } };

export type WriteUpDraftQueryVariables = Exact<{
  id: string;
}>;


export type WriteUpDraftQuery = { writeUpDraft: { sections: Array<{ heading: string, body: string, unsourced: Array<string>, tooLong: Array<string> }> } | null };

export type DraftWriteUpMutationVariables = Exact<{
  id: string;
}>;


export type DraftWriteUpMutation = { draftWriteUp: { short: string | null, shortNote: string | null, sections: Array<{ heading: string, body: string, unsourced: Array<string>, tooLong: Array<string> }> } };

export type PublishWriteUpMutationVariables = Exact<{
  id: string;
  sections: Array<SectionInput> | SectionInput;
}>;


export type PublishWriteUpMutation = { publishWriteUp: Array<{ heading: string, body: string }> };

export type DiscardWriteUpMutationVariables = Exact<{
  id: string;
}>;


export type DiscardWriteUpMutation = { discardWriteUp: boolean };

export type DraftFragment = { sections: Array<{ heading: string, body: string, unsourced: Array<string>, tooLong: Array<string> }> };

export type DraftedSectionFragment = { heading: string, body: string, unsourced: Array<string>, tooLong: Array<string> };

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const GameShownFragmentDoc = new TypedDocumentString(`
    fragment GameShown on GameDetails {
  bggId
  name
  year
  min
  max
  mins
  desc
  kw
  img
  weight
  section
  summary
  rpg
  honours {
    name
    year
    result
    own
  }
}
    `, {"fragmentName":"GameShown"}) as unknown as TypedDocumentString<GameShownFragment, unknown>;
export const PreviewFragmentDoc = new TypedDocumentString(`
    fragment Preview on Preview {
  outcome
  details {
    ...GameShown
  }
  matches {
    ...GameShown
  }
}
    fragment GameShown on GameDetails {
  bggId
  name
  year
  min
  max
  mins
  desc
  kw
  img
  weight
  section
  summary
  rpg
  honours {
    name
    year
    result
    own
  }
}`, {"fragmentName":"Preview"}) as unknown as TypedDocumentString<PreviewFragment, unknown>;
export const RunFragmentDoc = new TypedDocumentString(`
    fragment Run on FillInRun {
  available
  state
  url
  jobs {
    name
    state
    summary
  }
}
    `, {"fragmentName":"Run"}) as unknown as TypedDocumentString<RunFragment, unknown>;
export const OwnerCardFragmentDoc = new TypedDocumentString(`
    fragment OwnerCard on GameCard {
  kind
  status
  body
  tooLong {
    line
    note
  }
  updatedAt
}
    `, {"fragmentName":"OwnerCard"}) as unknown as TypedDocumentString<OwnerCardFragment, unknown>;
export const PollShownFragmentDoc = new TypedDocumentString(`
    fragment PollShown on Poll {
  id
  title
  games
  addedGames {
    key
    name
    players
    dur
    img
    awards {
      name
      year
      result
    }
    addedBy
  }
  closesAt
  filters {
    players
    maxMins
    exactMins
    keywords
    search
  }
  masked
  ballots {
    name
    picks
    alias
  }
  mine {
    name
    picks
    alias
  }
}
    `, {"fragmentName":"PollShown"}) as unknown as TypedDocumentString<PollShownFragment, unknown>;
export const IdeaFragmentDoc = new TypedDocumentString(`
    fragment Idea on ToolIdea {
  id
  name
  does
  how
  why
}
    `, {"fragmentName":"Idea"}) as unknown as TypedDocumentString<IdeaFragment, unknown>;
export const DraftedSectionFragmentDoc = new TypedDocumentString(`
    fragment DraftedSection on DraftSection {
  heading
  body
  unsourced
  tooLong
}
    `, {"fragmentName":"DraftedSection"}) as unknown as TypedDocumentString<DraftedSectionFragment, unknown>;
export const DraftFragmentDoc = new TypedDocumentString(`
    fragment Draft on WriteUpDraft {
  sections {
    ...DraftedSection
  }
}
    fragment DraftedSection on DraftSection {
  heading
  body
  unsourced
  tooLong
}`, {"fragmentName":"Draft"}) as unknown as TypedDocumentString<DraftFragment, unknown>;
export const PendingSuggestionsDocument = new TypedDocumentString(`
    query PendingSuggestions {
  pendingSuggestions {
    id
    game
    name
    note
  }
}
    `) as unknown as TypedDocumentString<PendingSuggestionsQuery, PendingSuggestionsQueryVariables>;
export const PreviewGameDocument = new TypedDocumentString(`
    query PreviewGame($game: String!) {
  previewGame(game: $game) {
    ...Preview
  }
}
    fragment Preview on Preview {
  outcome
  details {
    ...GameShown
  }
  matches {
    ...GameShown
  }
}
fragment GameShown on GameDetails {
  bggId
  name
  year
  min
  max
  mins
  desc
  kw
  img
  weight
  section
  summary
  rpg
  honours {
    name
    year
    result
    own
  }
}`) as unknown as TypedDocumentString<PreviewGameQuery, PreviewGameQueryVariables>;
export const PreviewBggIdDocument = new TypedDocumentString(`
    query PreviewBggId($id: String!) {
  previewBggId(id: $id) {
    ...Preview
  }
}
    fragment Preview on Preview {
  outcome
  details {
    ...GameShown
  }
  matches {
    ...GameShown
  }
}
fragment GameShown on GameDetails {
  bggId
  name
  year
  min
  max
  mins
  desc
  kw
  img
  weight
  section
  summary
  rpg
  honours {
    name
    year
    result
    own
  }
}`) as unknown as TypedDocumentString<PreviewBggIdQuery, PreviewBggIdQueryVariables>;
export const BoxArtCoversDocument = new TypedDocumentString(`
    query BoxArtCovers($bggId: Int!) {
  boxArtCovers(bggId: $bggId) {
    outcome
    covers {
      imageId
      thumbnail
      name
      year
      main
    }
  }
}
    `) as unknown as TypedDocumentString<BoxArtCoversQuery, BoxArtCoversQueryVariables>;
export const DecideSuggestionDocument = new TypedDocumentString(`
    mutation DecideSuggestion($id: String!, $decision: Decision!, $game: String, $details: DetailsInput, $art: BoxArtPick) {
  decideSuggestion(
    id: $id
    decision: $decision
    game: $game
    details: $details
    art: $art
  ) {
    lookup
  }
}
    `) as unknown as TypedDocumentString<DecideSuggestionMutation, DecideSuggestionMutationVariables>;
export const AddGameDocument = new TypedDocumentString(`
    mutation AddGame($game: String!, $name: String!, $note: String, $details: DetailsInput, $art: BoxArtPick) {
  addGame(game: $game, name: $name, note: $note, details: $details, art: $art) {
    lookup
  }
}
    `) as unknown as TypedDocumentString<AddGameMutation, AddGameMutationVariables>;
export const EditGameDocument = new TypedDocumentString(`
    mutation EditGame($id: String!, $game: String, $details: DetailsEdit, $arriving: String, $awards: [AwardInput!]) {
  editGame(
    id: $id
    game: $game
    details: $details
    arriving: $arriving
    awards: $awards
  ) {
    id
  }
}
    `) as unknown as TypedDocumentString<EditGameMutation, EditGameMutationVariables>;
export const RemoveGameDocument = new TypedDocumentString(`
    mutation RemoveGame($id: String!) {
  removeGame(id: $id)
}
    `) as unknown as TypedDocumentString<RemoveGameMutation, RemoveGameMutationVariables>;
export const MoveGameDocument = new TypedDocumentString(`
    mutation MoveGame($id: String!, $to: MoveTarget!, $group: String, $arriving: String) {
  moveGame(id: $id, to: $to, group: $group, arriving: $arriving) {
    id
    status
  }
}
    `) as unknown as TypedDocumentString<MoveGameMutation, MoveGameMutationVariables>;
export const FindAwardsDocument = new TypedDocumentString(`
    mutation FindAwards($id: String!) {
  findAwards(id: $id) {
    awards {
      name
      year
      result
      source
    }
  }
}
    `) as unknown as TypedDocumentString<FindAwardsMutation, FindAwardsMutationVariables>;
export const SessionDocument = new TypedDocumentString(`
    query Session {
  session {
    admin
  }
}
    `) as unknown as TypedDocumentString<SessionQuery, SessionQueryVariables>;
export const CampaignPicturesDocument = new TypedDocumentString(`
    query CampaignPictures($scene: String!) {
  campaignPictures(scene: $scene) {
    name
    image
  }
}
    `) as unknown as TypedDocumentString<CampaignPicturesQuery, CampaignPicturesQueryVariables>;
export const FillInRunDocument = new TypedDocumentString(`
    query FillInRun($id: String!) {
  fillInRun(id: $id) {
    ...Run
  }
}
    fragment Run on FillInRun {
  available
  state
  url
  jobs {
    name
    state
    summary
  }
}`) as unknown as TypedDocumentString<FillInRunQuery, FillInRunQueryVariables>;
export const StartFillInDocument = new TypedDocumentString(`
    mutation StartFillIn($id: String!, $toolsOnly: Boolean) {
  startFillIn(id: $id, toolsOnly: $toolsOnly) {
    ...Run
  }
}
    fragment Run on FillInRun {
  available
  state
  url
  jobs {
    name
    state
    summary
  }
}`) as unknown as TypedDocumentString<StartFillInMutation, StartFillInMutationVariables>;
export const RulebookReviewDocument = new TypedDocumentString(`
    query RulebookReview($id: String!) {
  rulebookReview(id: $id) {
    waiting
    url
    host
    publisher
    sourceWords
    size
    hash
    pdfUrl
    checks {
      label
      ok
      note
    }
  }
}
    `) as unknown as TypedDocumentString<RulebookReviewQuery, RulebookReviewQueryVariables>;
export const ApproveRulebookDocument = new TypedDocumentString(`
    mutation ApproveRulebook($id: String!, $hash: String!) {
  approveRulebook(id: $id, hash: $hash) {
    ...Run
  }
}
    fragment Run on FillInRun {
  available
  state
  url
  jobs {
    name
    state
    summary
  }
}`) as unknown as TypedDocumentString<ApproveRulebookMutation, ApproveRulebookMutationVariables>;
export const TurnDownRulebookDocument = new TypedDocumentString(`
    mutation TurnDownRulebook($id: String!, $hash: String!) {
  turnDownRulebook(id: $id, hash: $hash) {
    ...Run
  }
}
    fragment Run on FillInRun {
  available
  state
  url
  jobs {
    name
    state
    summary
  }
}`) as unknown as TypedDocumentString<TurnDownRulebookMutation, TurnDownRulebookMutationVariables>;
export const GameCardsDocument = new TypedDocumentString(`
    query GameCards($id: String!, $part: String) {
  gameCards(id: $id, part: $part) {
    ...OwnerCard
  }
}
    fragment OwnerCard on GameCard {
  kind
  status
  body
  tooLong {
    line
    note
  }
  updatedAt
}`) as unknown as TypedDocumentString<GameCardsQuery, GameCardsQueryVariables>;
export const GenerateGameCardsDocument = new TypedDocumentString(`
    mutation GenerateGameCards($id: String!, $kinds: [String!], $part: String) {
  generateGameCards(id: $id, kinds: $kinds, part: $part) {
    cards {
      ...OwnerCard
    }
    kept
    notStored
    unsourced {
      kind
      text
      reason
    }
  }
}
    fragment OwnerCard on GameCard {
  kind
  status
  body
  tooLong {
    line
    note
  }
  updatedAt
}`) as unknown as TypedDocumentString<GenerateGameCardsMutation, GenerateGameCardsMutationVariables>;
export const SaveGameCardDocument = new TypedDocumentString(`
    mutation SaveGameCard($id: String!, $kind: String!, $body: String!, $approve: Boolean!, $part: String) {
  saveGameCard(id: $id, kind: $kind, body: $body, approve: $approve, part: $part) {
    ...OwnerCard
  }
}
    fragment OwnerCard on GameCard {
  kind
  status
  body
  tooLong {
    line
    note
  }
  updatedAt
}`) as unknown as TypedDocumentString<SaveGameCardMutation, SaveGameCardMutationVariables>;
export const DiscardGameCardDocument = new TypedDocumentString(`
    mutation DiscardGameCard($id: String!, $kind: String!, $part: String) {
  discardGameCard(id: $id, kind: $kind, part: $part)
}
    `) as unknown as TypedDocumentString<DiscardGameCardMutation, DiscardGameCardMutationVariables>;
export const KingdomPicturesDocument = new TypedDocumentString(`
    query KingdomPictures($whole: Boolean!) {
  kingdomPictures(whole: $whole) {
    name
    image
  }
}
    `) as unknown as TypedDocumentString<KingdomPicturesQuery, KingdomPicturesQueryVariables>;
export const EmailedSuggestionDocument = new TypedDocumentString(`
    query EmailedSuggestion($id: String!, $game: String) {
  emailedSuggestion(id: $id) {
    suggestion {
      game
      name
      note
      status
    }
    preview(game: $game) {
      ...Preview
    }
  }
}
    fragment Preview on Preview {
  outcome
  details {
    ...GameShown
  }
  matches {
    ...GameShown
  }
}
fragment GameShown on GameDetails {
  bggId
  name
  year
  min
  max
  mins
  desc
  kw
  img
  weight
  section
  summary
  rpg
  honours {
    name
    year
    result
    own
  }
}`) as unknown as TypedDocumentString<EmailedSuggestionQuery, EmailedSuggestionQueryVariables>;
export const DecideByLinkDocument = new TypedDocumentString(`
    mutation DecideByLink($id: String!, $decision: Decision!, $game: String, $details: DetailsInput) {
  decideSuggestion(id: $id, decision: $decision, game: $game, details: $details) {
    item {
      game
    }
    lookup
  }
}
    `) as unknown as TypedDocumentString<DecideByLinkMutation, DecideByLinkMutationVariables>;
export const LogPlayDocument = new TypedDocumentString(`
    mutation LogPlay($play: PlayInput!) {
  logPlay(play: $play) {
    id
  }
}
    `) as unknown as TypedDocumentString<LogPlayMutation, LogPlayMutationVariables>;
export const EditPlayDocument = new TypedDocumentString(`
    mutation EditPlay($play: PlayEdit!) {
  editPlay(play: $play) {
    id
  }
}
    `) as unknown as TypedDocumentString<EditPlayMutation, EditPlayMutationVariables>;
export const DeletePlayDocument = new TypedDocumentString(`
    mutation DeletePlay($id: String!) {
  deletePlay(id: $id)
}
    `) as unknown as TypedDocumentString<DeletePlayMutation, DeletePlayMutationVariables>;
export const PlaysDocument = new TypedDocumentString(`
    query Plays {
  plays {
    id
    gameId
    part
    playedOn
    createdAt
    chapter
    houseRules
    players {
      name
      score
      won
    }
  }
}
    `) as unknown as TypedDocumentString<PlaysQuery, PlaysQueryVariables>;
export const CampaignStartDocument = new TypedDocumentString(`
    query CampaignStart($gameId: String!) {
  campaignStart(gameId: $gameId)
}
    `) as unknown as TypedDocumentString<CampaignStartQuery, CampaignStartQueryVariables>;
export const StartCampaignDocument = new TypedDocumentString(`
    mutation StartCampaign($gameId: String!) {
  startCampaign(gameId: $gameId)
}
    `) as unknown as TypedDocumentString<StartCampaignMutation, StartCampaignMutationVariables>;
export const LastPlaysDocument = new TypedDocumentString(`
    query LastPlays {
  plays {
    id
    gameId
    part
    playedOn
  }
}
    `) as unknown as TypedDocumentString<LastPlaysQuery, LastPlaysQueryVariables>;
export const PollDocument = new TypedDocumentString(`
    query Poll($id: String!, $voterId: String) {
  poll(id: $id, voterId: $voterId) {
    ...PollShown
  }
}
    fragment PollShown on Poll {
  id
  title
  games
  addedGames {
    key
    name
    players
    dur
    img
    awards {
      name
      year
      result
    }
    addedBy
  }
  closesAt
  filters {
    players
    maxMins
    exactMins
    keywords
    search
  }
  masked
  ballots {
    name
    picks
    alias
  }
  mine {
    name
    picks
    alias
  }
}`) as unknown as TypedDocumentString<PollQuery, PollQueryVariables>;
export const SearchPollGamesDocument = new TypedDocumentString(`
    query SearchPollGames($query: String!) {
  searchPollGames(query: $query) {
    id
    name
    year
    players
    dur
    desc
    img
  }
}
    `) as unknown as TypedDocumentString<SearchPollGamesQuery, SearchPollGamesQueryVariables>;
export const CreatePollDocument = new TypedDocumentString(`
    mutation CreatePoll($title: String!, $games: [String!]!, $filters: PollFiltersInput, $image: String) {
  createPoll(title: $title, games: $games, filters: $filters, image: $image) {
    id
  }
}
    `) as unknown as TypedDocumentString<CreatePollMutation, CreatePollMutationVariables>;
export const SetBallotDocument = new TypedDocumentString(`
    mutation SetBallot($pollId: String!, $voterId: String!, $name: String!, $picks: [String!]!) {
  setBallot(pollId: $pollId, voterId: $voterId, name: $name, picks: $picks) {
    ...PollShown
  }
}
    fragment PollShown on Poll {
  id
  title
  games
  addedGames {
    key
    name
    players
    dur
    img
    awards {
      name
      year
      result
    }
    addedBy
  }
  closesAt
  filters {
    players
    maxMins
    exactMins
    keywords
    search
  }
  masked
  ballots {
    name
    picks
    alias
  }
  mine {
    name
    picks
    alias
  }
}`) as unknown as TypedDocumentString<SetBallotMutation, SetBallotMutationVariables>;
export const AddPollGameDocument = new TypedDocumentString(`
    mutation AddPollGame($pollId: String!, $voterId: String!, $name: String!, $bggId: Int!) {
  addPollGame(pollId: $pollId, voterId: $voterId, name: $name, bggId: $bggId) {
    ...PollShown
  }
}
    fragment PollShown on Poll {
  id
  title
  games
  addedGames {
    key
    name
    players
    dur
    img
    awards {
      name
      year
      result
    }
    addedBy
  }
  closesAt
  filters {
    players
    maxMins
    exactMins
    keywords
    search
  }
  masked
  ballots {
    name
    picks
    alias
  }
  mine {
    name
    picks
    alias
  }
}`) as unknown as TypedDocumentString<AddPollGameMutation, AddPollGameMutationVariables>;
export const RulePicturesDocument = new TypedDocumentString(`
    query RulePictures($names: [String!]!) {
  rulePictures(names: $names) {
    name
    image
    dark
  }
}
    `) as unknown as TypedDocumentString<RulePicturesQuery, RulePicturesQueryVariables>;
export const AskRulesDocument = new TypedDocumentString(`
    subscription AskRules($slug: String!, $message: String!, $history: [HistoryEntry!], $parts: [String!]) {
  askRules(slug: $slug, message: $message, history: $history, parts: $parts)
}
    `) as unknown as TypedDocumentString<AskRulesSubscription, AskRulesSubscriptionVariables>;
export const ToolIdeasDocument = new TypedDocumentString(`
    query ToolIdeas($id: String!) {
  toolIdeas(id: $id) {
    ...Idea
  }
}
    fragment Idea on ToolIdea {
  id
  name
  does
  how
  why
}`) as unknown as TypedDocumentString<ToolIdeasQuery, ToolIdeasQueryVariables>;
export const DismissToolIdeaDocument = new TypedDocumentString(`
    mutation DismissToolIdea($id: String!, $ideaId: Int!) {
  dismissToolIdea(id: $id, ideaId: $ideaId)
}
    `) as unknown as TypedDocumentString<DismissToolIdeaMutation, DismissToolIdeaMutationVariables>;
export const WishlistVotesDocument = new TypedDocumentString(`
    query WishlistVotes($ids: [String!]!, $anonId: String) {
  wishlistVotes(ids: $ids, anonId: $anonId) {
    counts {
      id
      count
    }
    myVotes
  }
}
    `) as unknown as TypedDocumentString<WishlistVotesQuery, WishlistVotesQueryVariables>;
export const VoteDocument = new TypedDocumentString(`
    mutation Vote($itemId: String!, $anonId: String!, $vote: Int!) {
  vote(itemId: $itemId, anonId: $anonId, vote: $vote) {
    count
  }
}
    `) as unknown as TypedDocumentString<VoteMutation, VoteMutationVariables>;
export const ApprovedCardsDocument = new TypedDocumentString(`
    query ApprovedCards {
  approvedCards {
    gameId
    kind
    body
  }
}
    `) as unknown as TypedDocumentString<ApprovedCardsQuery, ApprovedCardsQueryVariables>;
export const GamesDocument = new TypedDocumentString(`
    query Games {
  games {
    wishlist {
      id
      name
      source
      suggestedBy
      note
      players
      minPlayers
      maxPlayers
      dur
      minutes
      description
      keywords
      section
      expands
      expandsKind
      video
      image
      art {
        url
        hash
        edge
      }
      bggId
      rpgId
      year
      short
      detail {
        heading
        body
      }
      rulebooks {
        key
        sub
        slug
        label
        url
        size
        hash
        changes {
          says
          use
        }
      }
    }
    bgg {
      bggId
      name
      summary
      weight
      honours {
        name
        year
        result
        own
      }
    }
    scorePictures {
      name
      image
      dark
      framed
    }
    collection {
      id
      status
      arriving
      group
      name
      players
      minPlayers
      maxPlayers
      dur
      minutes
      short
      description
      keywords
      video
      image
      art {
        url
        hash
        edge
      }
      bggId
      rpgId
      weight
      bggSummary
      detail {
        heading
        body
      }
      houseRules {
        name
        text
      }
      rulebooks {
        key
        sub
        slug
        label
        url
        size
        hash
        changes {
          says
          use
        }
      }
      subgames {
        slug
        kind
        name
        players
        minPlayers
        maxPlayers
        dur
        minutes
        short
        description
        video
        bggId
        weight
        keywords
        detail {
          heading
          body
        }
        art {
          url
          hash
          edge
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<GamesQuery, GamesQueryVariables>;
export const SuggestGameDocument = new TypedDocumentString(`
    mutation SuggestGame($game: String!, $name: String!, $note: String) {
  suggestGame(game: $game, name: $name, note: $note) {
    id
  }
}
    `) as unknown as TypedDocumentString<SuggestGameMutation, SuggestGameMutationVariables>;
export const WriteUpDraftDocument = new TypedDocumentString(`
    query WriteUpDraft($id: String!) {
  writeUpDraft(id: $id) {
    ...Draft
  }
}
    fragment Draft on WriteUpDraft {
  sections {
    ...DraftedSection
  }
}
fragment DraftedSection on DraftSection {
  heading
  body
  unsourced
  tooLong
}`) as unknown as TypedDocumentString<WriteUpDraftQuery, WriteUpDraftQueryVariables>;
export const DraftWriteUpDocument = new TypedDocumentString(`
    mutation DraftWriteUp($id: String!) {
  draftWriteUp(id: $id) {
    sections {
      ...DraftedSection
    }
    short
    shortNote
  }
}
    fragment DraftedSection on DraftSection {
  heading
  body
  unsourced
  tooLong
}`) as unknown as TypedDocumentString<DraftWriteUpMutation, DraftWriteUpMutationVariables>;
export const PublishWriteUpDocument = new TypedDocumentString(`
    mutation PublishWriteUp($id: String!, $sections: [SectionInput!]!) {
  publishWriteUp(id: $id, sections: $sections) {
    heading
    body
  }
}
    `) as unknown as TypedDocumentString<PublishWriteUpMutation, PublishWriteUpMutationVariables>;
export const DiscardWriteUpDocument = new TypedDocumentString(`
    mutation DiscardWriteUp($id: String!) {
  discardWriteUp(id: $id)
}
    `) as unknown as TypedDocumentString<DiscardWriteUpMutation, DiscardWriteUpMutationVariables>;