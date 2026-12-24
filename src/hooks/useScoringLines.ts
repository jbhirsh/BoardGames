import { useGames } from '../context/useGames';
import { cardsOf, ruleLinesOf } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { cardBooks } from '../utils/rulebooks';
import { findGame } from '../utils/subPages';

/**
 * The lines of a game's approved Scoring Rules card, for a score pad: those for a table of
 * `players` (null: not known, so every rule), none with no card or before the games query
 * answers. `part` reads that part's own card where it has one (Europe's Ticket to Ride).
 */
export function useScoringLines(slug: string, part?: string): (players: number | null) => RuleLine[] {
  const games = useGames();
  const game = findGame(games, slug);
  const scoring = cardsOf(games.cards, slug, part)?.scoring;
  const books = game && cardBooks(game, games.cards?.get(`${slug}.${part}`)?.scoring ? part : undefined);
  return (players) => (scoring ? ruleLinesOf(scoring, players, books) : []);
}
