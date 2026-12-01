import { useId, useMemo } from 'react';
import { useGames } from '../context/useGames';
import { useFilterResults } from '../context/useFilter';
import { filterGames } from '../utils/filterGames';
import { useIsPhone } from '../hooks/useIsPhone';
import { useOpenRow } from '../hooks/useOpenRow';
import GameCard from './GameCard';
import GameRow from './GameRow';
import GameLine from './GameLine';
import GamesTableHead from './GamesTableHead';
import { cardGridClass, groupHeadingClass, linesClass } from './sharedClasses';
import { tableClass, tableWrapClass } from './tableClasses';

/**
 * Games we've bought that haven't come yet (status ARRIVING in the games
 * query's collection), listed under the collection in the view it has: cards,
 * the table's rows, or a phone's lines (the same components, each with an
 * "Arriving" pill). They follow the same filters and search, but they
 * aren't in the collection's count and the random pick never lands on one.
 * Nothing shows while none is due, or none fits the filters; it hides with
 * the collection when the wishlist is showing. One flat list, with no group
 * headings. Its open row is kept in the history entry under its own key, so
 * it and the collection's don't overwrite each other.
 */
export default function ComingSoon({ hidden = false }: { hidden?: boolean }) {
  const { state } = useFilterResults();
  const headingId = useId();
  const isPhone = useIsPhone();
  const [openRow, toggleRow] = useOpenRow('openComingSoon');
  // With BoardGameGeek's weights and awards once the games query answers.
  const { comingSoon } = useGames();
  const games = useMemo(() => filterGames(comingSoon, state), [comingSoon, state]);
  if (games.length === 0) return null;

  return (
    <section className="coming-soon mt-7" hidden={hidden} aria-labelledby={headingId}>
      <h2 className={groupHeadingClass} id={headingId}>
        Coming Soon
      </h2>
      {state.view === 'grid' ? (
        <div className={cardGridClass}>
          {games.map((g) => (
            <GameCard key={g.name} game={g} />
          ))}
        </div>
      ) : isPhone ? (
        <ul className={linesClass}>
          {games.map((g) => (
            <GameLine key={g.name} game={g} isOpen={openRow === g.name} onToggle={toggleRow} />
          ))}
        </ul>
      ) : (
        <div className={tableWrapClass}>
          <table className={tableClass}>
            <GamesTableHead difficulty />
            <tbody>
              {games.map((g) => (
                <GameRow key={g.name} game={g} isOpen={openRow === g.name} onToggle={toggleRow} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
