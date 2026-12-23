import { ScoreIcon } from './ScoreIcons';
import { TEAM_TEXT } from './timerClasses';

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg
      className={`size-5 flex-none ${filled ? 'text-vote' : 'text-text3'}`}
      // The heart's ink runs from about y 4.7 to 22, its middle 1.35 below the box's: the view starts that far down so it sits in the middle
      viewBox="0 1.35 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M12 21s-8-5.3-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 5.7-8 11-8 11z" />
    </svg>
  );
}

/**
 * A row a player: their name (the crown beside whoever has won) and a heart a
 * token, as Love Letter's favor tokens are kept (ScoreboardPad
 * for a card whose `tokens` look is hearts). A tap on a heart fills it and
 * every heart before it; the last filled heart, tapped again, comes off.
 */
export default function TokenHearts({
  names,
  tokens,
  target,
  winners,
  onSet,
}: {
  names: readonly string[];
  tokens: readonly number[];
  target: number;
  /** The players who have won, crowned. */
  winners: readonly number[];
  /** A player's tokens set to `n` (the heart tapped, or one fewer for the last filled heart). */
  onSet: (player: number, n: number) => void;
}) {
  return (
    <ul className="flex list-none flex-col">
      {names.map((name, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-2">
          <span
            className={`min-w-12 flex-1 text-[16px] font-semibold wrap-anywhere ${TEAM_TEXT[i % TEAM_TEXT.length]}`}
            data-lint-input
          >
            {name}
          </span>
          {/* The crown's ink sits about half a pixel above its box's middle */}
          <span className="inline-flex size-4.5 flex-none translate-y-[0.5px] items-center justify-center">
            {winners.includes(i) && <ScoreIcon kind="winner" className="size-4.5 text-award-fg" />}
          </span>
          <span
            className="ml-auto flex max-w-full flex-none flex-wrap justify-end"
            role="group"
            aria-label={`${name} has ${tokens[i]} of ${target} tokens`}
          >
            {Array.from({ length: target }, (_, h) => (
              <button
                key={h}
                type="button"
                className="inline-flex size-11 flex-none cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue"
                aria-label={`Set ${name} to ${h + 1} ${h === 0 ? 'token' : 'tokens'}`}
                aria-pressed={h < tokens[i]}
                onClick={() => onSet(i, tokens[i] === h + 1 ? h : h + 1)}
              >
                <Heart filled={h < tokens[i]} />
              </button>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
