import { useEffect, useState } from 'react';
import { TOKEN_GAMES, type TokenGameId } from '../data/scoreCalculators';
import { isTokens, tokenStanding } from '../utils/loveLetter';
import { safeStorage } from '../client/safeStorage';
import { unlockSound } from '../client/tableSound';
import { ScoreIcon } from './ScoreIcons';
import ScoringRules from './ScoringRules';
import WinBanner from './WinBanner';
import { useJustWon } from '../hooks/useWin';
import { tapTargetClass } from './sharedClasses';
import { actionsClass, nameInputClass, newGameClass, panelClass } from './scorePadClasses';

/** The game in progress: each player's name and favor tokens, and whether the players are saved. */
interface Saved {
  /** A name typed, or empty: the pad shows "Player 2" for it. */
  names: string[];
  tokens: number[];
  /** Past the setup: the players are fixed and tokens are given. */
  saved: boolean;
}

function loadGame(game: TokenGameId): Saved {
  const rules = TOKEN_GAMES[game];
  const fresh = { names: ['', ''], tokens: [0, 0], saved: false };
  try {
    const saved: unknown = JSON.parse(safeStorage.get(`gameroom:score:${game}`) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return fresh;
    const { names, tokens, saved: past } = saved as Record<string, unknown>;
    if (
      !Array.isArray(names) ||
      names.length < rules.minPlayers ||
      names.length > rules.maxPlayers ||
      !names.every((n: unknown): n is string => typeof n === 'string') ||
      !isTokens(game, names.length, tokens)
    )
      return fresh;
    // A game saved before the setup step has tokens or not: with them it is under way.
    return { names, tokens, saved: typeof past === 'boolean' ? past : tokens.some((n) => n > 0) };
  } catch {
    return fresh;
  }
}

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg
      className={`size-5 flex-none ${filled ? 'text-vote' : 'text-text3'}`}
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
 *   - The setup, until Save: Player 1 and 2 as faded placeholders to type
 *     over, a small − on each name once there are more than two, and a
 *     dashed + the size of a name box to add one (up to 6). The tokens to
 *     win follow the count and are in the Scoring Rules.
 *   - Once saved, a row a player: their name (the crown, faded until
 *     someone has won, beside the leader), a heart a token, and a +1 favor
 *     pill. A round two win together is two taps; the game is over once
 *     anyone has enough, but a player still short can take their token for
 *     the same round.
 *   - The result, a banner like every pad's, with confetti and the
 *     fanfare the moment it is won.
 *   - Scoring Rules, a closed card with the rulebook pages.
 * New game goes back to the setup with the players kept. The game in
 * progress is kept in localStorage.
 */
export default function TokenPad({ game }: { game: TokenGameId }) {
  const rules = TOKEN_GAMES[game];
  const [initial] = useState(() => loadGame(game));
  const [names, setNames] = useState(initial.names);
  const [tokens, setTokens] = useState(initial.tokens);
  const [saved, setSaved] = useState(initial.saved);

  useEffect(() => {
    safeStorage.set(`gameroom:score:${game}`, JSON.stringify({ names, tokens, saved }));
  }, [game, names, tokens, saved]);

  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const { target, winners, leaders, over } = tokenStanding(game, tokens);
  const started = tokens.some((t) => t > 0);
  const celebrate = useJustWon(over);

  const addPlayer = () => {
    setNames((prev) => [...prev, '']);
    setTokens((prev) => [...prev, 0]);
  };
  const removePlayer = (i: number) => {
    setNames((prev) => prev.filter((_, j) => j !== i));
    setTokens((prev) => prev.filter((_, j) => j !== i));
  };
  const give = (i: number) => {
    unlockSound();
    setTokens((prev) => prev.map((t, j) => (j === i ? t + 1 : t)));
  };

  function newGame() {
    if (started && !over && !window.confirm('Clear every token and start a new game? The players stay.')) return;
    setTokens(Array<number>(names.length).fill(0));
    setSaved(false);
  }

  const list = winners.map((i) => shown[i]).join(' and ');
  const wonWith = tokens[winners[0]];

  return (
    <>
      <section className={panelClass} aria-label="Tokens">
        <ul className={saved ? 'flex list-none flex-col gap-3' : 'grid list-none grid-cols-2 gap-3'}>
          {names.map((name, i) => {
            const lead = over ? winners.includes(i) : started && leaders.includes(i);
            return (
              <li key={i} className="flex items-center gap-2">
                {saved ? (
                  <span className="min-w-0 flex-1 translate-y-px truncate px-1 text-[17px] font-semibold text-text">
                    {shown[i]}
                  </span>
                ) : (
                  <>
                    <label className="sr-only" htmlFor={`tp-name-${i}`}>
                      Player {i + 1} name
                    </label>
                    <input
                      id={`tp-name-${i}`}
                      className={`${nameInputClass} min-w-0 flex-1 text-left placeholder:text-text3`}
                      type="text"
                      value={name}
                      placeholder={`Player ${i + 1}`}
                      maxLength={24}
                      onChange={(e) => setNames((prev) => prev.map((n, j) => (j === i ? e.target.value : n)))}
                    />
                    {names.length > rules.minPlayers && (
                      <button
                        type="button"
                        aria-label={`Remove ${shown[i]}`}
                        className={`inline-flex size-7 flex-none cursor-pointer items-center justify-center rounded-full border border-border2 text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
                        onClick={() => removePlayer(i)}
                      >
                        <svg
                          viewBox="0 0 16 16"
                          className="size-4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          aria-hidden="true"
                        >
                          <path d="M3 8h10" />
                        </svg>
                      </button>
                    )}
                  </>
                )}
                {saved && (
                  <>
                    <span className="inline-flex size-4.5 flex-none items-center justify-center">
                      {lead && (
                        <ScoreIcon kind="winner" className={`size-4.5 text-award-fg ${over ? '' : 'opacity-40'}`} />
                      )}
                    </span>
                    <span
                      className="flex flex-none -translate-y-px gap-0.5"
                      role="img"
                      aria-label={`${shown[i]} has ${tokens[i]} of ${target} tokens`}
                    >
                      {Array.from({ length: target }, (_, h) => (
                        <Heart key={h} filled={h < tokens[i]} />
                      ))}
                    </span>
                    {/* A player still short at the finish keeps their pill: a round two win together is two taps. */}
                    {(!over || tokens[i] < target) && (
                      <button
                        type="button"
                        className={`relative ml-3 inline-flex h-8 flex-none cursor-pointer items-center rounded-full border border-blue/40 bg-blue-bg px-3 text-[15px] font-semibold text-blue after:absolute after:-inset-2 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`}
                        aria-label={`Give ${shown[i]} a favor token`}
                        disabled={tokens[i] >= target}
                        onClick={() => give(i)}
                      >
                        +1 favor
                      </button>
                    )}
                  </>
                )}
              </li>
            );
          })}
          {!saved && names.length < rules.maxPlayers && (
            <li className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Add a player"
                className="grid h-11 min-w-0 flex-1 cursor-pointer place-items-center rounded-control border border-dashed border-border2 text-text2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                onClick={addPlayer}
              >
                <svg
                  viewBox="0 0 16 16"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M3 8h10M8 3v10" />
                </svg>
              </button>
              {names.length > rules.minPlayers && <span className="size-7 flex-none" aria-hidden="true" />}
            </li>
          )}
        </ul>
        {over && (
          <div className="mt-3">
            <WinBanner
              celebrate={celebrate}
              headline={`${list} ${winners.length > 1 ? 'win' : 'wins'}.`}
              detail={`${wonWith} ${wonWith === 1 ? 'token' : 'tokens'}`}
            />
          </div>
        )}
      </section>

      {!saved && (
        <button
          type="button"
          className="mt-3 min-h-11 w-full cursor-pointer rounded-control bg-blue-fill pb-px text-[15px] font-semibold text-on-fill hover:brightness-108 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          onClick={() => setSaved(true)}
        >
          Save
        </button>
      )}
      {!over && <ScoringRules lines={rules.rules} slug={game} />}
      <div className={actionsClass}>
        <button
          type="button"
          className={
            over
              ? 'min-h-11 w-full cursor-pointer rounded-control bg-blue-fill text-[15px] font-semibold text-on-fill hover:brightness-108 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue'
              : newGameClass
          }
          onClick={newGame}
        >
          New game
        </button>
      </div>
    </>
  );
}
