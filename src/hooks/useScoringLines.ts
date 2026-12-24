import { useGames } from '../context/useGames';
import { cardsOf, ruleLinesOf } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { cardBooks } from '../utils/rulebooks';
import { findGame } from '../utils/subPages';

/**
 * Approved Scoring Rules lines for `players` (null: all); none without a card or answer. `part`
 * uses that part's card (Europe).
 */
export function useScoringLines(slug: string, part?: string): (players: number | null) => RuleLine[] {
  const games = useGames();
  const game = findGame(games, slug);
  const scoring = cardsOf(games.cards, slug, part)?.scoring;
  const books = game && cardBooks(game, games.cards?.get(`${slug}.${part}`)?.scoring ? part : undefined);
  return (players) => (scoring ? ruleLinesOf(scoring, players, books) : []);
}
