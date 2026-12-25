import { Link } from 'react-router';
import type { Game } from '../data/types';
import { rulebookPath } from '../utils/rulebooks';
import { listedSubgames } from '../utils/subgames';
import DifficultyMeta from './DifficultyMeta';
import { FactPills, KeywordsLine } from './HeaderFacts';
import PageHeader from './PageHeader';

/**
 * The Card Deck page lists its games. Player counts matter per game, so
 * each page asks.
 */
export default function DeckOverview({ game, arrival }: { game: Game; arrival: unknown }) {
  const games = listedSubgames(game.subgames ?? []);
  return (
    <>
      <title>{`${game.name} · The Game Room`}</title>
      <PageHeader
        title={game.name}
        desc={<span data-lint-ok="line-length: Jess 2026-12-24 kept the long lines on Card Deck">{game.short}</span>}
        art={game}
        pills={
          <FactPills players={game.players} dur={game.dur} difficulty={<DifficultyMeta item={game} bars labelled />} />
        }
        keywords={<KeywordsLine kw={game.kw} />}
      />
      <ul className="overflow-hidden rounded-control border border-border bg-surface">
        {games.map((g) => (
          <li key={g.slug} className="border-t border-border first:border-t-0">
            <Link
              to={rulebookPath(game.slug, g.slug)}
              state={{ ...(arrival as object | null), fromDeck: true }}
              className="relative flex items-center gap-3 px-4 py-3 text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] leading-[1.3] font-bold text-dark">{g.name}</span>
                <span
                  className="mt-0.5 line-clamp-2 block text-[14px] leading-[1.3] text-text2"
                  data-lint-ok="line-length: Jess 2026-12-24 kept the long lines on Card Deck"
                >
                  {g.short}
                </span>
                <span className="mt-1 block text-[12px] text-text3">
                  {g.players} players · {g.dur}
                </span>
              </span>
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4 shrink-0 text-text3">
                <path
                  d="M6 3l5 5-5 5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
