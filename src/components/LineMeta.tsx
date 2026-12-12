import type { ReactNode } from 'react';
import { ClockIcon, UserIcon } from './Icons';
import { metaClass } from './sharedClasses';
import { VoteCount } from './VoteHeart';

interface Props {
  /** "2–4", or empty where a wishlist suggestion has none. */
  players: string;
  dur: string;
  /** The difficulty's signal bars (DifficultyMeta), or nothing where it isn't known. */
  difficulty: ReactNode;
  /** A wishlist game's votes, after its time. */
  votes?: number;
}

/**
 * The short line under a name on a phone's list (PhoneLine), a collection
 * game's and a wishlist entry's alike: its players, time and difficulty with
 * the same icons a card has, leaving out what isn't known. A part never
 * breaks inside itself.
 */
export default function LineMeta({ players, dur, difficulty, votes = 0 }: Props) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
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
      <VoteCount count={votes} />
      {difficulty}
    </span>
  );
}
