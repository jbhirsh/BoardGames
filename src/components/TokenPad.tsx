import { useEffect, useState } from 'react';
import { useConfirm } from './ConfirmSheet';
import { TOKEN_GAMES, type TokenGameId } from '../data/scoreCalculators';
import { isTokens, tokenStanding } from '../utils/loveLetter';
import { safeStorage } from '../client/safeStorage';
import { unlockSound } from '../client/tableSound';
import { ScoreIcon } from './ScoreIcons';
import ScoringRules from './ScoringRules';
import WinBanner from './WinBanner';
import { useJustWon } from '../hooks/useWin';
import PlayerNames from './PlayerNames';
import { finishedNewGameClass, panelClass, quietButtonClass, wideNextClass } from './scorePadClasses';
import { TEAM_TEXT } from './timerClasses';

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
    // Anything but an object (a number, null) has no names, or throws here: both start fresh.
    const { names, tokens, saved: past } = saved as Record<string, unknown>;
    if (
      !Array.isArray(names) ||
      names.length < rules.minPlayers ||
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
 *     someone has won, beside the leader) and a heart a token. A tap on a
 *     heart fills it and every heart before it; the last filled heart,
 *     tapped again, comes off. The game is over once anyone has enough, but a
 *     player still short can take their token for the same round.
 *   - The result, a banner like every pad's, with confetti and the
 *     fanfare the moment it is won.
 *   - Scoring Rules, a closed card with the rulebook pages.
 * New game goes back to the setup with the players kept. The game in
 * progress is kept in localStorage.
 */
export default function TokenPad({ game }: { game: TokenGameId }) {
  const { ask, dialog } = useConfirm();
  const rules = TOKEN_GAMES[game];
  const [initial] = useState(() => loadGame(game));
  const [names, setNames] = useState(initial.names);
  const [tokens, setTokens] = useState(initial.tokens);
  const [saved, setSaved] = useState(initial.saved);
  /** The token counts before each heart tapped this game, newest last, for Undo. */
  const [history, setHistory] = useState<number[][]>([]);

  useEffect(() => {
    safeStorage.set(`gameroom:score:${game}`, JSON.stringify({ names, tokens, saved }));
  }, [game, names, tokens, saved]);

  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const { target, winners, over } = tokenStanding(game, tokens);
  const started = tokens.some((t) => t > 0);
  const celebrate = useJustWon(over);

  const addPlayer = () => {
    setNames((prev) => [...prev, '']);
    setTokens((prev) => [...prev, 0]);
  };
  const removeAt = (i: number) => {
    setNames((prev) => prev.filter((_, j) => j !== i));
    setTokens((prev) => prev.filter((_, j) => j !== i));
  };
  /** Tapping a heart sets the player's tokens to it (so heart 2 fills 1 and 2); the last filled heart again takes it off. */
  const setTo = (i: number, n: number) => {
    unlockSound();
    setHistory((h) => [...h, tokens]);
    setTokens((prev) => prev.map((t, j) => (j === i ? n : t)));
  };
  const undo = () => {
    setTokens(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
  };

  function newGame() {
    const start = () => {
      setTokens(Array<number>(names.length).fill(0));
      setHistory([]);
      setSaved(false);
    };
    if (!started) start();
    else
      ask({
        title: 'Start a new game?',
        body: 'Every token is cleared. The players stay.',
        yes: 'Start over',
        run: start,
      });
  }

  const list = winners.map((i) => shown[i]).join(' and ');
  const wonWith = tokens[winners[0]];

  if (!saved) {
    return (
      <>
        {dialog}
        <section className="flex flex-col gap-2" aria-label="Players">
          <PlayerNames
            names={names}
            placeholder={(i) => `Player ${i + 1}`}
            onRename={(i, name) => setNames((prev) => prev.map((n, j) => (j === i ? name : n)))}
            onAdd={names.length < rules.maxPlayers ? addPlayer : undefined}
            onRemove={names.length > rules.minPlayers ? removeAt : undefined}
          />
          <button type="button" className={wideNextClass} onClick={() => setSaved(true)}>
            Start
          </button>
        </section>
        <ScoringRules lines={rules.rules} slug={game} />
      </>
    );
  }

  return (
    <>
      {dialog}
      <section className={panelClass} aria-label="Tokens">
        <ul className="flex list-none flex-col">
          {names.map((_, i) => {
            const lead = over && winners.includes(i);
            return (
              <li key={i} className="flex flex-wrap items-center gap-x-2">
                <span
                  className={`min-w-24 flex-1 translate-y-px text-[16px] font-semibold wrap-anywhere ${TEAM_TEXT[i % TEAM_TEXT.length]}`}
                >
                  {shown[i]}
                </span>
                <span className="inline-flex size-4.5 flex-none items-center justify-center">
                  {lead && <ScoreIcon kind="winner" className="size-4.5 text-award-fg" />}
                </span>
                <span
                  className="ml-auto flex flex-none -translate-y-px"
                  role="group"
                  aria-label={`${shown[i]} has ${tokens[i]} of ${target} tokens`}
                >
                  {Array.from({ length: target }, (_, h) => (
                    <button
                      key={h}
                      type="button"
                      className="inline-flex size-11 flex-none cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue"
                      aria-label={`Set ${shown[i]} to ${h + 1} ${h === 0 ? 'token' : 'tokens'}`}
                      aria-pressed={h < tokens[i]}
                      onClick={() => setTo(i, tokens[i] === h + 1 ? h : h + 1)}
                    >
                      <Heart filled={h < tokens[i]} />
                    </button>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
        {over && (
          <div className="mt-3">
            <WinBanner
              celebrate={celebrate}
              headline={`${list} ${winners.length > 1 ? 'win' : 'wins'}.`}
              detail={`${wonWith} tokens`}
            />
          </div>
        )}
      </section>

      {!over && <ScoringRules lines={rules.rules} slug={game} />}
      <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        {history.length > 0 && (
          <button type="button" className={`${quietButtonClass} flex-1`} onClick={undo}>
            Undo
          </button>
        )}
        <button type="button" className={over ? finishedNewGameClass : `${quietButtonClass} flex-1`} onClick={newGame}>
          New game
        </button>
      </div>
    </>
  );
}
