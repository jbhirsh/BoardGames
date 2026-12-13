import { nameInputClass } from './scorePadClasses';

interface Props {
  /** The names as typed (an empty one stands for its seat, "Player 2"). */
  names: readonly string[];
  /** What an empty name stands for: "Player 2", "Team 1". */
  placeholder: (index: number) => string;
  /** What a name's box is called to a screen reader; the placeholder when absent. */
  label?: (index: number) => string;
  onRename: (index: number, name: string) => void;
  /** Takes that player away; absent at the fewest players or on a fixed table. */
  onRemove?: (index: number) => void;
  /** Absent when no one can be added. */
  onAdd?: () => void;
}

/**
 * Who's playing, the way every score pad asks before it starts: a name box
 * for each, two to a row, a small − on each while the table can
 * shrink and a dashed + after it while it can grow. The team pads, the card
 * games and the player-at-a-time pads all draw this, so asking for names
 * looks the same on each. Once the game starts the pad hides it: the names
 * are locked in until New game.
 */
export default function PlayerNames({ names, placeholder, label = placeholder, onRename, onRemove, onAdd }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {names.map((name, i) => (
        <div key={i} className="relative">
          <input
            className={`${nameInputClass} w-full min-w-0 text-left placeholder:text-text3 ${onRemove ? 'pr-10' : ''}`}
            type="text"
            aria-label={`${label(i)} name`}
            placeholder={placeholder(i)}
            value={name}
            maxLength={24}
            onChange={(e) => onRename(i, e.target.value)}
          />
          {onRemove && (
            <button
              type="button"
              aria-label={`Remove ${label(i)}`}
              onClick={() => onRemove(i)}
              className={`absolute top-1/2 right-2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-bg2 text-text2 after:absolute after:inset-[min(0px,calc(50%-22px))] after:content-[''] can-hover:hover:bg-bg3 can-hover:hover:text-text`}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M2 5h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      ))}
      {onAdd && (
        <button
          type="button"
          aria-label="Add player"
          onClick={onAdd}
          className={`${nameInputClass} flex w-full cursor-pointer items-center justify-center border-dashed text-[16px] text-text2 can-hover:hover:border-blue can-hover:hover:text-blue`}
        >
          +
        </button>
      )}
    </div>
  );
}
