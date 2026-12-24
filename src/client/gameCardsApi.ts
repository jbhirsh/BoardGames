// The owner's game cards (#517): read, Generate (the one paid call, on tap),
// save, approve, discard. Failures resolve to API messages, never throw.

import {
  DiscardGameCardDocument,
  GameCardsDocument,
  GenerateGameCardsDocument,
  SaveGameCardDocument,
  type OwnerCardFragment,
} from '../gql/graphql';
import { CARD_KINDS, readCard, type CardKind } from '../data/gameCards';
import type { LongLine } from '../utils/cardsRow';
import { request, type Result } from './graphql';

/** What a call comes to: its data, or the API's message and code for why not. */
export type CardsResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

const failed = (result: Extract<Result<unknown>, { ok: false }>): CardsResult<never> => ({
  ok: false,
  error: result.error,
  code: result.code,
});

/** One card part as the sheet holds it, read if it has the part's shape. */
export interface OwnerCard {
  kind: CardKind;
  status: 'draft' | 'approved';
  /** The card as JSON text, kept as it was stored so Approve saves exactly it. */
  body: string;
  /** The card read as its kind; null when the stored text isn't that part's shape. */
  card: ReturnType<typeof readCard>;
  /** The lines over a writing limit, by their id in the card, and what is over in each. */
  tooLong: readonly LongLine[];
}

const cardsOf = (list: readonly OwnerCardFragment[]): OwnerCard[] =>
  list.flatMap((c) => {
    const kind = CARD_KINDS.find((k) => k === c.kind);
    return kind && (c.status === 'draft' || c.status === 'approved')
      ? [{ kind, status: c.status, body: c.body, card: readCard(kind, c.body), tooLong: c.tooLong }]
      : [];
  });

/** Saved cards for the game or a `part` ('' is the game): draft or approved per kind. */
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

/** Claude drafts cards from the rulebook as drafts; approved parts stay. */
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
