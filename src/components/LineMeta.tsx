import type { ReactNode } from 'react';
import { ClockIcon, UserIcon } from './Icons';
import { metaClass } from './sharedClasses';

interface Props {
  /** "2–4", or empty where a wishlist suggestion has none. */
  players: string;
  dur: string;
  /** The difficulty's signal bars (DifficultyMeta), or nothing where it isn't known. */
  difficulty: ReactNode;
}

/**
 * The phone list line under names: players, time, difficulty with card
 * icons, omitting unknowns, unbroken parts.
 */
export default function LineMeta({ players, dur, difficulty }: Props) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {players && (
        <span className={`${metaClass} whitespace-nowrap`}>
          <UserIcon /> {players}
        </span>
      )}
      {dur && (
        <span className={`${metaClass} whitespace-nowrap`}>
          <ClockIcon /> {dur}
        </span>
      )}
      {difficulty}
    </span>
  );
}
