import { useFilterResults } from '../context/useFilter';
import NoResults from './NoResults';
import GamesTableHead, { COLLECTION_COLUMNS } from './GamesTableHead';
import GroupedRows from './GroupedRows';
import { GROUPS } from '../data/keywords';
import GameRow from './GameRow';
import { Glides, StandIn } from './GlidingResults';
import { useOpenRow } from '../hooks/useOpenRow';
import { tableClass, tableWrapClass } from './tableClasses';

export default function ListView() {
  const { filteredGames, gameGroups } = useFilterResults();
  const [openRow, toggleRow] = useOpenRow();

  if (filteredGames.length === 0) {
    return (
      <StandIn>
        <NoResults kind="games" />
      </StandIn>
    );
  }

  return (
    <div className={tableWrapClass}>
      <table className={tableClass}>
        <GamesTableHead difficulty />
        <tbody>
          <GroupedRows
            groups={gameGroups}
            labels={GROUPS}
            columns={COLLECTION_COLUMNS}
            row={(g) => (
              <Glides key={g.slug} id={g.slug}>
                <GameRow game={g} isOpen={openRow === g.name} onToggle={toggleRow} />
              </Glides>
            )}
          />
        </tbody>
      </table>
    </div>
  );
}
