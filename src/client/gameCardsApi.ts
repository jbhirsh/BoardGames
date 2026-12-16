// The owner's cards for a game (#517), through client/graphql.ts: read, drafted
// by Generate (the one paid call, run only on the owner's tap), saved or
// approved a part at a time, and discarded. Each is a JSON POST the API keeps
// to the owner. Every failure resolves to the API's own message and code,
// never a throw into React.

import {
  DiscardGameCardDocument,
  GameCardsDocument,
  GenerateGameCardsDocument,
  SaveGameCardDocument,
  type OwnerCardFragment,
} from '../gql/graphql';
import { CARD_KINDS, readCard, type CardKind } from '../data/gameCards';
import { request, type Result } from './graphql';

/** What a call comes to: its data, or the API's message and code for why not. */
export type CardsResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

const failed = (result: Extract<Result<unknown>, { ok: false }>): CardsResult<never> => ({
  ok: false,
  error: result.error,
  code: result.code,
});

/** One part of the game's card as the owner's sheet holds it: the stored text, read when it is the part's shape. */
export interface OwnerCard {
  kind: CardKind;
  status: 'draft' | 'approved';
  /** The card as JSON text, kept as it was stored so Approve saves exactly it. */
  body: string;
  /** The card read as its kind; null when the stored text isn't that part's shape. */
  card: ReturnType<typeof readCard>;
}

const cardsOf = (list: readonly OwnerCardFragment[]): OwnerCard[] =>
  list.flatMap((c) => {
    const kind = CARD_KINDS.find((k) => k === c.kind);
    return kind && (c.status === 'draft' || c.status === 'approved')
      ? [{ kind, status: c.status, body: c.body, card: readCard(kind, c.body) }]
      : [];
  });

/** The saved cards of the game, or of its `part` (a sub-game or tab; '' is the game itself): a draft or an approved one for each kind. */
export async function loadCards(id: string, part = '', signal?: AbortSignal): Promise<CardsResult<OwnerCard[]>> {
  const result = await request(GameCardsDocument, { id, part }, signal);
  return result.ok ? { ok: true, data: cardsOf(result.data.gameCards) } : failed(result);
}

/** What Generate came to: the parts saved, those left as approved, those with nothing sourced, and the lines left out. */
export interface Generated {
  cards: OwnerCard[];
  kept: string[];
  notStored: string[];
  unsourced: { kind: string; text: string; reason: string }[];
}

/** Has Claude draft the game's cards from its rulebook, each part saved as a draft (an approved part is left alone). */
export async function generateCards(
  id: string,
  kinds?: readonly CardKind[],
  part = '',
): Promise<CardsResult<Generated>> {
  const result = await request(GenerateGameCardsDocument, { id, kinds: kinds ? [...kinds] : null, part });
  if (!result.ok) return failed(result);
  const { cards, kept, notStored, unsourced } = result.data.generateGameCards;
  return { ok: true, data: { cards: cardsOf(cards), kept, notStored, unsourced } };
}

/** Saves one part as it is, as a draft or approved to show visitors. */
export async function saveCard(
  id: string,
  kind: CardKind,
  body: string,
  approve: boolean,
  part = '',
): Promise<CardsResult<OwnerCard | null>> {
  const result = await request(SaveGameCardDocument, { id, kind, body, approve, part });
  return result.ok ? { ok: true, data: cardsOf([result.data.saveGameCard])[0] ?? null } : failed(result);
}

/** Deletes one part of the game's cards. */
export async function discardCard(id: string, kind: CardKind, part = ''): Promise<CardsResult<undefined>> {
  const result = await request(DiscardGameCardDocument, { id, kind, part });
  return result.ok ? { ok: true, data: undefined } : failed(result);
}
