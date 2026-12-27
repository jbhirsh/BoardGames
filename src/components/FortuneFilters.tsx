import { DUR_LABELS, playersLabel, TIME_BUDGETS } from '../data/keywords';
import type { DurationFilter, FilterState } from '../data/types';
import { tableOf } from '../utils/filterGames';
import type { FilterPatch } from '../utils/filterState';
import { withoutChip } from '../utils/searchQuery';
import { timeLabel } from '../utils/timeLabel';
import { ClockIcon, UserIcon } from './Icons';

const rowClass =
  'flex h-11 scrollbar-none items-center gap-1 overflow-x-auto sm:justify-center [&::-webkit-scrollbar]:hidden';
const iconClass = 'mr-1 flex flex-none text-stage-text [&_svg]:size-4.5';

/** A choice: a 34px pill whose ::after makes its tap area 44px. */
function Chip({ label, name, on, onPick }: { label: string; name: string; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      className={`relative flex h-8.5 min-w-10 flex-none cursor-pointer items-center justify-center rounded-full border px-3 text-[14px] font-semibold after:absolute after:-inset-x-0.75 after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-4 ${on ? 'border-blue-fill bg-blue-fill text-on-fill focus-visible:outline-on-fill' : 'border-field bg-surface text-text focus-visible:outline-blue'}`}
      aria-pressed={on}
      aria-label={name}
      onClick={onPick}
    >
      {label}
    </button>
  );
}

const PLAYERS = [0, 2, 3, 4, 5, 6, 7, 8];

/**
 * The fortune draw's players and time: the site's own filters. A count or time named in the search
 * wins over them, so a chip takes it out of the search.
 */
export default function FortuneFilters({
  state,
  onChange,
}: {
  state: FilterState;
  onChange: (patch: FilterPatch) => void;
}) {
  const { players, duration, exactMins } = tableOf(state);
  // A count set on the page that has no chip (1, or 9 and up) gets one while it's on.
  const counts = PLAYERS.includes(players) ? PLAYERS : [...PLAYERS, players].sort((a, b) => a - b);
  const time = (value: DurationFilter) => ({
    on: !exactMins && duration === value,
    onPick: () => onChange({ duration: value, search: withoutChip(state.search, 'time') }),
  });
  return (
    <div className="-mx-4">
      <div role="group" aria-label="Players" className={`${rowClass} px-4`}>
        <span className={iconClass} aria-hidden="true">
          <UserIcon />
        </span>
        {counts.map((n) => (
          <Chip
            key={n}
            label={n ? String(n) : 'Any'}
            name={n ? playersLabel(n) : 'Any number of players'}
            on={players === n}
            onPick={() => onChange({ players: n, search: withoutChip(state.search, 'players') })}
          />
        ))}
      </div>
      <div role="group" aria-label="Play time" className={`${rowClass} px-4`}>
        <span className={iconClass} aria-hidden="true">
          <ClockIcon />
        </span>
        <Chip label="Any" name="Any length" {...time('all')} />
        <span className="flex flex-none items-center gap-1">
          <span className="px-1.5 text-[14px] text-stage-text" aria-hidden="true">
            Up to
          </span>
          {TIME_BUDGETS.map((mins) => (
            <Chip key={mins} label={timeLabel(0, mins)} name={DUR_LABELS[mins]} {...time(mins)} />
          ))}
        </span>
      </div>
    </div>
  );
}
