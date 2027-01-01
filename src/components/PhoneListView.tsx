import { useFilterResults } from '../context/useFilter';
import { useOpenRow } from '../hooks/useOpenRow';
import { GROUPS } from '../data/keywords';
import NoResults from './NoResults';
import GameLine from './GameLine';
import { Glides, StandIn } from './GlidingResults';
import { groupHeadingClass, linesClass, openLinesClass } from './sharedClasses';
import { usePollVote } from '../context/pollContext';

/**
 * The phone collection list, GameLines by group; one line's pop-up opens at
 * a time.
 */
export default function PhoneListView() {
  const { filteredGames, gameGroups } = useFilterResults();
  const [openRow, toggleRow] = useOpenRow();
  // A poll's rows aren't clipped: a who-voted bubble may reach past the panel.
  const panel = usePollVote() ? openLinesClass : linesClass;

  if (filteredGames.length === 0) {
    return (
      <StandIn>
        <NoResults kind="games" />
      </StandIn>
    );
  }

  return gameGroups.map(({ key, items }) => {
    const list = (
      <ul className={panel} key="all">
        {items.map((g) => (
          <Glides key={g.slug} id={g.slug}>
            <GameLine game={g} isOpen={openRow === g.name} onToggle={toggleRow} />
          </Glides>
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
