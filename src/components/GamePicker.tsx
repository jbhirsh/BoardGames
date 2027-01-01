import { useGames } from '../context/useGames';
import { tableFactsOf, timerPathOf, type TableFacts } from '../data/gameCards';
import { cardBooks, rulebookPath } from '../utils/rulebooks';
import { findGame } from '../utils/subPages';
import FirstPlayerPicker, { type FirstPlayerRule } from './FirstPlayerPicker';

/** The named starting team (Poetry's Glad), which leaves one of its players to pick. */
function startingRule({ startingTeam, teamNames }: TableFacts): FirstPlayerRule | undefined {
  if (!startingTeam || !teamNames) return undefined;
  return { rule: startingTeam.text, page: startingTeam.sources[0]?.page, within: teamNames[0] };
}

/**
 * A game's Pick a player, with its rulebook rule, teams and timer. `part` names a tab or a Card
 * Deck game. Shown on /first/:slug and inside the Rule Helper's Setup tab (#912).
 */
export default function GamePicker({ slug, part }: { slug: string; part: string | undefined }) {
  const games = useGames();
  const game = findGame(games, slug);
  const facts = tableFactsOf(games.cards, slug, part);
  const rule = startingRule(facts);
  // The quote's book counts from the card it is on: the tab's own, or the game's.
  const source = facts.startingTeam?.sources[0];
  const fromTab = games.cards?.get(`${slug}.${part}`)?.setup?.startingTeam;
  // A deck's game or a version reads only its own book, so it has no list from cardBooks.
  const books = game && (cardBooks(game, fromTab && part) ?? [part]);
  const book = source && books?.[source.book - 1];
  // No page chip for a book past the list, as on a card's own lines.
  const past = source && books && source.book > books.length;
  return (
    <FirstPlayerPicker
      rule={past ? rule && { ...rule, page: undefined } : rule}
      rulebookHref={rulebookPath(slug, book, rule?.page)}
      teamPlay={facts.teams === true}
      timerHref={timerPathOf(games.cards, slug, part)}
    />
  );
}
