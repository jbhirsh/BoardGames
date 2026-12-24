import { useFilterResults } from '../context/useFilter';
import { useOpenRow } from '../hooks/useOpenRow';
import { GROUPS } from '../data/keywords';
import NoResults from './NoResults';
import GameLine from './GameLine';
import { groupHeadingClass, linesClass } from './sharedClasses';

/**
 * The phone collection list, GameLines by group; one line's pop-up opens at
 * a time.
 */
export default function PhoneListView() {
  const { filteredGames, gameGroups } = useFilterResults();
  const [openRow, toggleRow] = useOpenRow();

  if (filteredGames.length === 0) return <NoResults kind="games" />;

  return gameGroups.map(({ key, items }) => {
    const list = (
      <ul className={linesClass} key="all">
        {items.map((g) => (
          <GameLine key={g.name} game={g} isOpen={openRow === g.name} onToggle={toggleRow} />
        ))}
      </ul>
    );
    return key ? (
      <div key={key}>
        <div className={groupHeadingClass}>{GROUPS[key]}</div>
        {list}
      </div>
    ) : (
      list
    );
  });
}
