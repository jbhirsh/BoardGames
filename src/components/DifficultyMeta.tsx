import type { Filterable } from '../data/types';
import { difficultyOf } from '../utils/difficulty';
import { GaugeIcon } from './Icons';
import { metaClass } from './sharedClasses';

/**
 * How hard a game is to learn, beside its players and time on a card or in
 * a list of the games inside one: "Medium · 2.3"; nothing when it isn't
 * known. (BoardGameGeek's weight comes in the same answer as the games.)
 */
export default function DifficultyMeta({ item }: { item: Pick<Filterable, 'weight' | 'subgames'> }) {
  const label = difficultyOf(item);
  if (!label) return null;
  return (
    <span className={metaClass}>
      <GaugeIcon /> <span className="sr-only">Difficulty: </span>
      {label}
    </span>
  );
}
