// What the rules page (RulesPage.tsx) asks for as elements, or as nothing. That is the stand-in
// for a missing rulebook, and the header's pager.
import { Navigate, type NavigateFunction } from 'react-router';
import type { PagerControls } from '../hooks/useVersionPager';
import PopupPager from './PopupPager';
import type { ReactElement } from 'react';
import { blankVersions, type bookGroups } from '../utils/versions';
import { rulebookPath, type rulebooks } from '../utils/rulebooks';
import type { findGame } from '../utils/subPages';
import type { useGames } from '../context/useGames';
import { addOnPager } from './rulesView';
import { NoGame, NoRulebook } from './RulesMissing';
import DeckOverview from './DeckOverview';
import BlankVersionPage from './BlankVersionPage';
import { RulesFallback } from './RouteFallback';
import { must } from '../../shared/must.ts';

type Game = NonNullable<ReturnType<typeof findGame>>;
type Book = ReturnType<typeof rulebooks>[number];
type Groups = ReturnType<typeof bookGroups>;

/** What stands in for the rules page when there is no rulebook here to show, or null when there is. */
export function standIn({
  games,
  game,
  book,
  books,
  part,
  deck,
  versioned,
  arrival,
  navigate,
}: {
  games: ReturnType<typeof useGames>;
  game: Game | undefined;
  book: Book | undefined;
  books: readonly Book[];
  part: string | undefined;
  deck: boolean;
  versioned: boolean;
  arrival: object | undefined;
  navigate: NavigateFunction;
}): ReactElement | null {
  if (!game) return <NoGame />;
  if (deck && part === undefined) return <DeckOverview game={game} arrival={arrival} />;
  // The fresh answer may bring the rulebook a saved one lacks.
  if (!book && games.stale) return <RulesFallback />;
  if (books.length === 0) return <NoRulebook game={game} />;
  if (book) return null;
  // An add-on game's pager, turned to `part`: rulebooks, then rulebook-less add-ons (blankVersions).
  const blank = versioned ? blankVersions(game).find((s) => s.slug === part) : undefined;
  if (blank) return <BlankVersionPage game={game} sub={blank} pager={addOnPager(game, part, arrival, navigate)} />;
  // An unknown tab goes to the game's own rulebook: the game is real.
  return <Navigate replace to={rulebookPath(game.slug)} />;
}

/**
 * The header's pager, between a game's boxes or between a game and its add-ons. A function, not a
 * component: PageHeader makes room for a pager only when this returns one.
 */
export function headerPager({
  game,
  groups,
  group,
  arrival,
  versioned,
  versionPager,
  navigate,
}: {
  game: Game;
  groups: Groups;
  group: NonNullable<Groups>[number] | undefined;
  arrival: object | undefined;
  versioned: boolean;
  versionPager: () => PagerControls;
  navigate: NavigateFunction;
}) {
  if (!(groups && groups.length > 1 && group)) return versioned && <PopupPager pager={versionPager()} />;
  return (
    <PopupPager
      pager={{
        name: must(groups[0]).name,
        fitting: groups.slice(1).map((g) => ({ name: g.name })),
        pages: groups.length,
        at: groups.indexOf(group),
        go: (to) =>
          void navigate(
            rulebookPath(game.slug, must(must(groups[(to + groups.length) % groups.length]).books[0]).part),
            {
              replace: true,
              state: arrival,
            },
          ),
      }}
    />
  );
}
