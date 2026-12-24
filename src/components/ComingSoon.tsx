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
 * Bought, unarrived games (ARRIVING), under the collection in its view with
 * "Arriving" pills. Filtered and searched, but not counted or randomly
 * picked. Hidden when none or on the wishlist. Flat list; its open row has
 * its own history key.
 */
export default function ComingSoon({ hidden = false }: { hidden?: boolean }) {
  const { state } = useFilterResults();
  const headingId = useId();
  const isPhone = useIsPhone();
  const [openRow, toggleRow] = useOpenRow();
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
