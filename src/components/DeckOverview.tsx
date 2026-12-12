import { useState } from 'react';
import { Link, useNavigationType } from 'react-router';
import { useItemFilter } from '../context/useFilter';
import type { Game } from '../data/types';
import { saveTableCount, useTableCount } from '../hooks/useTableCount';
import { rulebookPath } from '../utils/rulebooks';
import { listedSubgames } from '../utils/subgames';
import DifficultyMeta from './DifficultyMeta';
import { FactPills, KeywordsLine } from './HeaderFacts';
import PageHeader from './PageHeader';
import PlayersPopup, { PlayersChange } from './PlayersPopup';

/** Where the deck's own count is kept; each game inside has `card-deck.<game>`. */
const DECK_KEY = 'card-deck';

/**
 * The Card Deck's page: not a rulebook but the games it plays, the ones
 * that seat the count chosen here. The count comes from the players filter
 * if one is on (and is saved), else, coming back from a game, what was saved, else it is
 * asked for, in a pop-up that opens by itself over all of the games. A game
 * tapped is saved with the count it was chosen for (each game keeps its own),
 * and has its own page.
 */
export default function DeckOverview({ game, arrival }: { game: Game; arrival: unknown }) {
  const filter = useItemFilter().players;
  const games = listedSubgames(game.subgames ?? []);
  const most = Math.max(...games.map((g) => g.max));
  const counts = Array.from({ length: most }, (_, i) => i + 1);
  // Coming back from a game (history Back, or a reload) keeps the count; arriving afresh asks again.
  const back = useNavigationType() === 'POP';
  const [players, setPlayers] = useTableCount(DECK_KEY, filter >= 1 && filter <= most ? filter : null, back);
  const [popup, setPopup] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const asking = popup || (players === null && !dismissed);
  const fitting = players === null ? games : games.filter((g) => g.min <= players && g.max >= players);
  const close = () => {
    setPopup(false);
    setDismissed(true);
  };
  return (
    <>
      <title>{`${game.name} · The Game Room`}</title>
      <PageHeader
        title={game.name}
        desc={game.short}
        art={game}
        afterTitle={<PlayersChange players={players} onClick={() => setPopup(true)} />}
        pills={
          <FactPills players={game.players} dur={game.dur} difficulty={<DifficultyMeta item={game} bars labelled />} />
        }
        keywords={<KeywordsLine kw={game.kw} />}
      />
      {players !== null && fitting.length === 0 && (
        <p className="mb-3 text-[14px] text-text2" role="status">
          No games for {players} {players === 1 ? 'player' : 'players'}
        </p>
      )}
      <ul className="overflow-hidden rounded-control border border-border bg-surface">
        {fitting.map((g) => (
          <li key={g.slug} className="border-t border-border first:border-t-0">
            <Link
              to={rulebookPath(game.slug, g.slug)}
              state={{ ...(arrival as object | null), fromDeck: true }}
              onClick={() => {
                if (players !== null) saveTableCount(`${DECK_KEY}.${g.slug}`, players);
              }}
              className="relative flex items-center gap-3 px-4 py-3 text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] leading-[1.3] font-bold text-dark">{g.name}</span>
                <span className="mt-0.5 line-clamp-2 block text-[14px] leading-[1.3] text-text2">{g.short}</span>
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
      {asking && (
        <PlayersPopup
          counts={counts}
          players={players}
          onSave={(n) => {
            setPlayers(n);
            close();
          }}
          onClose={close}
        />
      )}
    </>
  );
}
