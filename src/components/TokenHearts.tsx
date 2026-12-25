import { ScoreIcon } from './ScoreIcons';
import { TEAM_TEXT } from './timerClasses';

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg
      className={`size-5 flex-none ${filled ? 'text-vote' : 'text-text3'}`}
      // Heart ink spans y 4.7–22, 1.35 below center, so the view starts that much lower.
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
 * A row per player: name (winner crowned) and token hearts, like Love Letter's (ScoreboardPad,
 * hearts `tokens`). Tapping fills to that heart; tapping the last filled removes it.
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
    <ul className="flex list-none flex-col divide-y divide-border">
      {names.map((name, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-2 py-0.5 first:pt-0 last:pb-0">
          {/* A name too long to sit beside the hearts moves them to their own line */}
          <span className="flex max-w-full flex-1 items-center gap-2">
            {/* One slot on every row once someone has won, so the names stay in line */}
            {winners.length > 0 && (
              <span className="flex w-4.5 flex-none translate-y-[0.5px] justify-center">
                {winners.includes(i) && <ScoreIcon kind="winner" className="size-4.5 text-award-fg" />}
              </span>
            )}
            <span
              className={`min-w-0 text-[16px] font-semibold wrap-break-word ${TEAM_TEXT[i % TEAM_TEXT.length]}`}
              data-lint-input
            >
              {name}
            </span>
          </span>
          <span
            className="-mr-3 ml-auto flex max-w-full flex-none flex-wrap justify-end"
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
