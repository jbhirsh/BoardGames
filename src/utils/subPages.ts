import { isNote, isPlayable, type GameCards } from '../data/gameCards';
import type { CollectionAnswer, CollectionStatus, Game } from '../data/types';
import { scorePadFor, scorePadLink } from '../data/scoreCalculators';
import { rulebooks } from './rulebooks';

/**
 * Whether a sub-page address opens the page, decided before its code loads, so PageFrame draws its
 * column and Back link. ScoreCalculatorPage asks opensScorePad; RulesPage's not-founds are
 * opensRulesPage false.
 */

/** The games and their stored cards, as far as each query has got. */
type CardedAnswer = Pick<CollectionAnswer, 'collectionStatus'> & {
  stale?: boolean;
  cards?: ReadonlyMap<string, GameCards>;
  cardsStatus?: CollectionStatus;
};

/** Whether either is still to come, or never came: nothing yet says a page has no game or card. */
const unanswered = (games: CardedAnswer) =>
  !!games.stale ||
  games.collectionStatus !== 'loaded' ||
  (games.cardsStatus !== undefined && games.cardsStatus !== 'loaded');

/** A game on the shelf or on its way, by its slug. */
export function findGame(games: CollectionAnswer, slug: string | undefined): Game | undefined {
  return games.collection.find((g) => g.slug === slug) ?? games.comingSoon.find((g) => g.slug === slug);
}

/**
 * /rules/:slug: a game with a rulebook, or on its way. Any slug opens until the collection loads, so
 * links never flash "not found".
 */
export function opensRulesPage(slug: string | undefined, games: CollectionAnswer & { stale?: boolean }): boolean {
  if (games.stale || games.collectionStatus !== 'loaded') return true;
  const game = findGame(games, slug);
  return game !== undefined && (rulebooks(game).length > 0 || game.arriving !== undefined);
}

/**
 * /score/:slug/:part?: coded pads open without the answer. With `games`: approved calculator or
 * note, or an inner game's playable one. Until both are in, any opens.
 */
export function opensScorePad(slug: string | undefined, part: string | undefined, games?: CardedAnswer): boolean {
  if (scorePadFor(slug, part) !== undefined) return true;
  if (!games || slug === undefined) return false;
  if (unanswered(games)) return true;
  if (part !== undefined) return isPlayable(games.cards?.get(`${slug}.${part}`)?.calculator);
  const calculator = games.cards?.get(slug)?.calculator;
  return isPlayable(calculator) || isNote(calculator);
}

/**
 * A tab's Score link: coded pad, else its own game's calculator (Hearts), else the approved card;
 * else null.
 */
export function scoreLink(
  cards: ReadonlyMap<string, GameCards> | undefined,
  slug: string,
  part?: string,
): string | null {
  const inCode = scorePadLink(slug, part);
  if (inCode) return inCode;
  // No part keys as `<slug>.undefined`, which no card has.
  if (isPlayable(cards?.get(`${slug}.${part}`)?.calculator)) return `/score/${slug}/${part}`;
  return isPlayable(cards?.get(slug)?.calculator) ? `/score/${slug}` : null;
}

/**
 * /first/:slug?: who goes first, for any game of the collection, or for none
 * (no slug). A slug waits for the collection like /rules does.
 */
export function opensFirstPlayer(slug: string | undefined, games: CollectionAnswer & { stale?: boolean }): boolean {
  if (slug === undefined || games.stale || games.collectionStatus !== 'loaded') return true;
  return findGame(games, slug) !== undefined;
}

/**
 * /timer/:slug: a game with a turn length on its setup card, or a tab's. Any slug opens until
 * the collection and the cards load.
 */
export function opensTimer(slug: string | undefined, games: CardedAnswer): boolean {
  if (unanswered(games)) return true;
  return [...(games.cards ?? [])].some(
    ([key, card]) => (key === slug || key.startsWith(`${slug}.`)) && card.setup?.turnSeconds !== undefined,
  );
}
