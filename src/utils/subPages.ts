import { isNote, isPlayable, type GameCards } from '../data/gameCards';
import type { CollectionAnswer, Game } from '../data/types';
import { scorePadFor } from '../data/scoreCalculators';
import { timerPreset } from '../data/timers';
import { rulebooks } from './rulebooks';

/**
 * Whether a sub-page's address opens the page itself rather than its
 * not-found page, decided before the page's code loads: the frame around a
 * page (components/PageFrame.tsx) draws the page's column and Back link only
 * for a page. ScoreCalculatorPage asks opensScorePad itself; RulesPage's two
 * not-found pages (no such game, no rulebook yet) are opensRulesPage's two
 * ways of being false.
 */

/** A game on the shelf or on its way, by its slug. */
export function findGame(games: CollectionAnswer, slug: string | undefined): Game | undefined {
  return games.collection.find((g) => g.slug === slug) ?? games.comingSoon.find((g) => g.slug === slug);
}

/**
 * /rules/:slug: a game in the collection with a rulebook, or a game on its way
 * (which may have none yet, and whose page says so). Until the collection is in, any slug may be one, so
 * the page opens and waits for it (or says it didn't load): a link to a
 * game's rules never flashes "not found".
 */
export function opensRulesPage(slug: string | undefined, games: CollectionAnswer): boolean {
  if (games.collectionStatus !== 'loaded') return true;
  const game = findGame(games, slug);
  return game !== undefined && (rulebooks(game).length > 0 || game.arriving !== undefined);
}

/**
 * /score/:slug/:part?: a game with a pad, or a game inside it with one of
 * its own. A pad written in code (data/scoreCalculators.ts, by slug) opens
 * with no games query answer at all. Given the answer (`games`), a game with
 * no pad in code opens too when the owner approved a playable Score
 * Calculator for it (data/gameCards.ts), and, until the collection is in,
 * any slug may be one, so the page opens and waits for it, as /rules does.
 */
export function opensScorePad(
  slug: string | undefined,
  part: string | undefined,
  games?: Pick<CollectionAnswer, 'collectionStatus'> & { cards?: ReadonlyMap<string, GameCards> },
): boolean {
  if (scorePadFor(slug, part) !== undefined) return true;
  if (!games || part !== undefined || slug === undefined) return false;
  if (games.collectionStatus !== 'loaded') return true;
  const calculator = games.cards?.get(slug)?.calculator;
  return isPlayable(calculator) || isNote(calculator);
}

/**
 * /first/:slug?: who goes first, for any game of the collection, or for none
 * (no slug). A slug waits for the collection like /rules does.
 */
export function opensFirstPlayer(slug: string | undefined, games: CollectionAnswer): boolean {
  if (slug === undefined || games.collectionStatus !== 'loaded') return true;
  return findGame(games, slug) !== undefined;
}

/**
 * /timer/:slug: a game whose rulebook states a turn length (data/timers.ts).
 * Decided from that data alone, so a timer opens with no games query answer.
 */
export function opensTimer(slug: string | undefined): boolean {
  return timerPreset(slug) !== undefined;
}
