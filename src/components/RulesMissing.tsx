// The rules page's own not-found and failed states.
import { useGames } from '../context/useGames';
import type { findGame } from '../utils/subPages';
import Notice from './Notice';
import NotFoundPage from './NotFoundPage';
import { RulesFallback } from './RouteFallback';
import PageHeader from './PageHeader';

type Game = NonNullable<ReturnType<typeof findGame>>;

/**
 * The grey header until the games query answers, then "not found" only for a fresh answer. These two
 * not-found pages are where opensRulesPage is false, so PageFrame draws no frame.
 */
export function NoGame() {
  const games = useGames();
  if (games.stale || games.collectionStatus === 'loading') return <RulesFallback />;
  if (games.collectionStatus === 'failed') {
    return (
      <>
        <title>Rules · The Game Room</title>
        <h1 className="sr-only">Rules</h1>
        <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }} className="mt-4">
          The rules didn't load. Check your connection and try again.
        </Notice>
      </>
    );
  }
  return (
    <NotFoundPage
      title="Game not found"
      message="We don't have a rulebook at this address. Pick a game from the collection to read its rules."
    />
  );
}

/** A coming game may lack a rulebook: header plus a line (redirecting would loop). Others without one have no page. */
export function NoRulebook({ game }: { game: Game }) {
  if (game.arriving === undefined) {
    return (
      <NotFoundPage
        title="No rulebook yet"
        message={`We don't have the rulebook for ${game.name} yet. It will be here once we do.`}
      />
    );
  }
  return (
    <>
      <title>{`${game.name} · The Game Room`}</title>
      <PageHeader title={game.name} desc={game.short} art={game} />
      <Notice tone="info">{`No rulebook for ${game.name} yet. It will be here once we do.`}</Notice>
    </>
  );
}
