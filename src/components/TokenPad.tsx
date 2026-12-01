import { useEffect, useId, useState } from 'react';
import { TOKEN_GAMES, type TokenGameId } from '../data/scoreCalculators';
import { isTokens, tokenStanding, tokensToWin } from '../utils/loveLetter';
import { safeStorage } from '../client/safeStorage';
import { ScoreIcon } from './ScoreIcons';
import { tapTargetClass } from './sharedClasses';
import {
  actionsClass,
  hintClass,
  nameInputClass,
  newGameClass,
  panelClass,
  ruleClass,
  segButtonClass,
  segClass,
} from './scorePadClasses';

/** The game in progress: each player's name and favor tokens. */
interface Saved {
  names: string[];
  tokens: number[];
}

const startingNames = (count: number, from: readonly string[] = []) =>
  Array.from({ length: count }, (_, i) => from[i] ?? `Player ${i + 1}`);

function loadGame(game: TokenGameId): Saved {
  const rules = TOKEN_GAMES[game];
  const fresh = { names: startingNames(4), tokens: [0, 0, 0, 0] };
  try {
    const saved: unknown = JSON.parse(safeStorage.get(`gameroom:score:${game}`) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return fresh;
    const { names, tokens } = saved as Record<string, unknown>;
    if (
      !Array.isArray(names) ||
      names.length < rules.minPlayers ||
      names.length > rules.maxPlayers ||
      !names.every((n: unknown): n is string => typeof n === 'string') ||
      !isTokens(game, names.length, tokens)
    )
      return fresh;
    return { names, tokens };
  } catch {
    return fresh;
  }
}

const roundButtonClass = `inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-bg2 text-text [transition:background_0.15s] hover:not-disabled:bg-bg3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40 ${tapTargetClass}`;

/** A − or + drawn as bars, so it sits exactly in the middle of its circle. */
function Sign({ plus }: { plus?: boolean }) {
  return (
    <svg className="size-3" viewBox="0 0 12 12" aria-hidden="true">
      <path d={plus ? 'M1 6h10M6 1v10' : 'M1 6h10'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg
      className={`size-4 flex-none ${filled ? 'text-vote' : 'text-text3'}`}
      viewBox="0 0 24 24"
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
 * Love Letter's token pad (TOKEN_GAMES in data/scoreCalculators.ts says how
 * it is won; utils/loveLetter.ts scores it). Top to bottom:
 *   - How many play (2 to 6) and the tokens that win by that count. The
 *     count is fixed once the first token is given, as the round pads fix
 *     their players after the first round: a new count moves the target
 *     and could end the game at once. New game unlocks it.
 *   - A row a player: their name, a heart a token (filled as they are won,
 *     as many as win the game) and − and +. A round two win together is
 *     two taps; the game is over once anyone has enough, but a player
 *     still short can take their token for the same round.
 *   - What stands: who leads, or who has won.
 *   - How it is scored, as the pad applies it.
 * The game in progress is kept in localStorage.
 */
export default function TokenPad({ game }: { game: TokenGameId }) {
  const rules = TOKEN_GAMES[game];
  const [initial] = useState(() => loadGame(game));
  const [names, setNames] = useState(initial.names);
  const [tokens, setTokens] = useState(initial.tokens);
  const [blocked, setBlocked] = useState(false);
  const countId = useId();

  useEffect(() => {
    safeStorage.set(`gameroom:score:${game}`, JSON.stringify({ names, tokens }));
  }, [game, names, tokens]);

  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const { target, winners, leaders, over } = tokenStanding(game, tokens);
  const started = tokens.some((t) => t > 0);
  const counts = Array.from({ length: rules.maxPlayers - rules.minPlayers + 1 }, (_, i) => rules.minPlayers + i);

  function setPlayers(count: number) {
    // A new count would move the target mid-game: say so rather than change it.
    if (started) {
      setBlocked(true);
      return;
    }
    setNames((prev) => startingNames(count, prev));
    setTokens(Array<number>(count).fill(0));
  }

  const give = (i: number, by: 1 | -1) => {
    setBlocked(false);
    setTokens((prev) => prev.map((t, j) => (j === i ? t + by : t)));
  };

  function newGame() {
    if (started && !window.confirm('Clear every token and start a new game? The players stay.')) return;
    setTokens(Array<number>(names.length).fill(0));
    setBlocked(false);
  }

  const list = (who: number[]) => who.map((i) => shown[i]).join(' and ');
  const status = over
    ? `${list(winners)} ${winners.length > 1 ? 'win' : 'wins'} with ${tokens[winners[0]]} ${tokens[winners[0]] === 1 ? 'token' : 'tokens'}.`
    : '';

  return (
    <>
      <section className={`${panelClass} mb-3`} aria-labelledby={countId}>
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-medium text-text" id={countId}>
            Players
          </span>
          <div className={`${segClass} flex-nowrap`} role="group" aria-labelledby={countId}>
            {counts.map((n) => (
              <button
                key={n}
                type="button"
                className={`${segButtonClass} flex-1 aria-disabled:cursor-default not-aria-pressed:aria-disabled:opacity-50`}
                aria-pressed={names.length === n}
                aria-disabled={started && names.length !== n}
                onClick={() => setPlayers(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <p className={hintClass}>
            First to {tokensToWin(game, names.length)} tokens wins.
            {blocked && ' Start a new game to change the players.'}
          </p>
        </div>
      </section>

      <section className={panelClass} aria-label="Tokens">
        <ul className="flex list-none flex-col gap-2">
          {names.map((name, i) => {
            const lead = over ? winners.includes(i) : started && leaders.includes(i);
            return (
              <li key={i} className="flex items-center gap-2">
                <label className="sr-only" htmlFor={`tp-name-${i}`}>
                  Player {i + 1} name
                </label>
                <input
                  id={`tp-name-${i}`}
                  className={`${nameInputClass} min-w-0 flex-1 text-left`}
                  type="text"
                  value={name}
                  onChange={(e) => setNames((prev) => prev.map((n, j) => (j === i ? e.target.value : n)))}
                />
                <span className="inline-flex size-4.5 flex-none items-center justify-center">
                  {lead && <ScoreIcon kind="winner" className="size-4.5 text-award-fg" />}
                </span>
                <span
                  className="flex flex-none gap-0.5"
                  role="img"
                  aria-label={`${shown[i]} has ${tokens[i]} of ${target} tokens`}
                >
                  {Array.from({ length: target }, (_, h) => (
                    <Heart key={h} filled={h < tokens[i]} />
                  ))}
                </span>
                <button
                  type="button"
                  className={roundButtonClass}
                  aria-label={`Take a token from ${shown[i]}`}
                  disabled={tokens[i] === 0}
                  onClick={() => give(i, -1)}
                >
                  <Sign />
                </button>
                <button
                  type="button"
                  className={`${roundButtonClass} ml-2`}
                  aria-label={`Give ${shown[i]} a token`}
                  disabled={tokens[i] >= target}
                  onClick={() => give(i, 1)}
                >
                  <Sign plus />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[14px] text-text empty:mt-0" role="status">
          {status}
        </p>
      </section>

      <p className={`mt-3 leading-normal ${ruleClass}`}>{rules.rule}</p>
      <div className={actionsClass}>
        <button type="button" className={newGameClass} onClick={newGame}>
          New game
        </button>
      </div>
    </>
  );
}
