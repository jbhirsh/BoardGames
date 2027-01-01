import { useFilterResults } from '../context/useFilter';
import NoResults from './NoResults';
import { GROUPS } from '../data/keywords';
import GameCard from './GameCard';
import { Glides, StandIn } from './GlidingResults';
import { cardGridClass, groupHeadingClass } from './sharedClasses';

export default function GridView() {
  const { filteredGames, gameGroups } = useFilterResults();

  if (filteredGames.length === 0) {
    return (
      <StandIn>
        <NoResults kind="games" />
      </StandIn>
    );
  }

  // The flat list is one grid; each group gets a heading over its own.
  return gameGroups.map(({ key, items }) => {
    const grid = (
      <div className={`games-grid ${cardGridClass}`} key="all">
        {items.map((g) => (
          <Glides key={g.slug} id={g.slug}>
            <GameCard game={g} />
          </Glides>
        ))}
      </div>
    );
    return key ? (
      <div key={key}>
        <div className={groupHeadingClass}>{GROUPS[key]}</div>
        {grid}
      </div>
    ) : (
      grid
    );
  });
}
