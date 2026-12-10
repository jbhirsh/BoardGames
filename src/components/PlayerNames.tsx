import Stepper from './Stepper';
import { nameInputClass } from './scorePadClasses';

interface Props {
  /** The names as typed (an empty one stands for its seat, "Player 2"). */
  names: readonly string[];
  /** What an empty name stands for: "Player 2", "Team 1". */
  placeholder: (index: number) => string;
  /** What a name's box is called to a screen reader; the placeholder when absent. */
  label?: (index: number) => string;
  onRename: (index: number, name: string) => void;
  /** Takes the last player away; absent at the fewest players or on a fixed table. */
  onRemove?: (index: number) => void;
  /** Absent when no one can be added. */
  onAdd?: () => void;
  /** The count's label: "Players", or "Players on team". */
  title?: string;
}

/**
 * Who's playing, the way every score pad asks before it starts: the same
 * − 4 + count the other pickers have, then a name box for each, two to a row. The team pads, the
 * card games and the player-at-a-time pads all draw this, so asking for
 * names looks the same on each. Once the game starts the pad hides it:
 * the names are locked in until New game.
 */
export default function PlayerNames({
  names,
  placeholder,
  label = placeholder,
  onRename,
  onRemove,
  onAdd,
  title = 'Players',
}: Props) {
  const canCount = onAdd || onRemove;
  return (
    <div className="flex flex-col gap-3">
      {canCount && (
        <div className="flex min-h-8 items-center justify-between gap-3">
          <span className="pb-px text-[16px] text-text">{title}</span>
          <Stepper
            value={String(names.length)}
            label="players"
            onLess={onRemove && (() => onRemove(names.length - 1))}
            onMore={onAdd}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {names.map((name, i) => (
          <input
            key={i}
            className={`${nameInputClass} w-full min-w-0 text-left placeholder:text-text3`}
            type="text"
            aria-label={`${label(i)} name`}
            placeholder={placeholder(i)}
            value={name}
            maxLength={24}
            onChange={(e) => onRename(i, e.target.value)}
          />
        ))}
      </div>
    </div>
  );
}
