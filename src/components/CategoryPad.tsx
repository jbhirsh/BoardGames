import { useEffect, useState } from 'react';
import { useConfirm } from './ConfirmSheet';
import { CATEGORY_GAMES, type CategoryGameId } from '../data/scoreCalculators';
import { categoriesWon, categoryStanding, isCategoryTable } from '../utils/categoryGame';
import { safeStorage } from '../client/safeStorage';
import { unlockSound } from '../client/tableSound';
import { ScoreIcon } from './ScoreIcons';
import ScoringRules from './ScoringRules';
import WinBanner from './WinBanner';
import { useJustWon } from '../hooks/useWin';
import PlayerNames from './PlayerNames';
import { finishedNewGameClass, panelClass, quietButtonClass, wideNextClass } from './scorePadClasses';
import { choiceChipClass } from './sharedClasses';
import { TEAM_TEXT } from './timerClasses';

/** The game in progress: each player's name and the categories they have won, and whether the players are saved. */
interface Saved {
  /** A name typed, or empty: the pad shows "Player 2" for it. */
  names: string[];
  /** A row a player, a flag a category. */
  won: boolean[][];
  /** Past the setup: the players are fixed and cards are given. */
  saved: boolean;
}

const freshWon = (game: CategoryGameId, players: number): boolean[][] =>
  Array.from({ length: players }, () => Array<boolean>(CATEGORY_GAMES[game].categories.length).fill(false));

const isNames = (v: unknown): v is string[] => Array.isArray(v) && v.every((n: unknown) => typeof n === 'string');

function loadGame(game: CategoryGameId): Saved {
  const { minPlayers } = CATEGORY_GAMES[game];
  const fresh = { names: Array<string>(minPlayers).fill(''), won: freshWon(game, minPlayers), saved: false };
  let saved: unknown;
  try {
    saved = JSON.parse(safeStorage.get(`gameroom:score:${game}`) ?? 'null');
  } catch {
    // Unreadable text is left as nothing, and nothing has no names, so the checks below start fresh.
  }
  // Anything but an object (nothing, a number, null) has no names: it starts fresh.
  const { names, won, saved: past } = (saved ?? {}) as Record<string, unknown>;
  if (!isNames(names) || !isCategoryTable(game, won) || won.length !== names.length || typeof past !== 'boolean')
    return fresh;
  return { names, won, saved: past };
}

/**
 * Analyze Me's category pad (CATEGORY_GAMES in data/scoreCalculators.ts says
 * how it is won; utils/categoryGame.ts applies it). Top to bottom:
 *   - The setup, until Start: three names to type over, a small − on the last
 *     once there are more than the fewest, and a dashed + to add one.
 *   - Once started, a row a player: their name (the crown before the name of
 *     whoever has won) and a chip a category. A tap on a chip marks that card won, and a
 *     tap again takes it off, so there is no Undo. The game is over when
 *     anyone holds all four.
 *   - The result, a banner like every pad's, with confetti and the fanfare
 *     the moment it is won, then no Scoring Rules.
 *   - Scoring Rules, a closed card with the rulebook pages.
 * New game goes back to the setup with the players kept. The game in
 * progress is kept in localStorage.
 */
export default function CategoryPad({ game }: { game: CategoryGameId }) {
  const { ask, dialog } = useConfirm();
  const rules = CATEGORY_GAMES[game];
  const [initial] = useState(() => loadGame(game));
  const [names, setNames] = useState(initial.names);
  const [won, setWon] = useState(initial.won);
  const [saved, setSaved] = useState(initial.saved);

  useEffect(() => {
    safeStorage.set(`gameroom:score:${game}`, JSON.stringify({ names, won, saved }));
  }, [game, names, won, saved]);

  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const { winners, over } = categoryStanding(won);
  const started = won.some((cats) => cats.some(Boolean));
  const celebrate = useJustWon(over);

  const addPlayer = () => {
    setNames((prev) => [...prev, '']);
    setWon((prev) => [...prev, Array<boolean>(rules.categories.length).fill(false)]);
  };
  const removeAt = (i: number) => {
    setNames((prev) => prev.filter((_, j) => j !== i));
    setWon((prev) => prev.filter((_, j) => j !== i));
  };
  const toggle = (player: number, category: number) => {
    unlockSound();
    setWon((prev) => prev.map((cats, i) => (i === player ? cats.map((c, k) => (k === category ? !c : c)) : cats)));
  };

  function newGame() {
    const start = () => {
      setWon(freshWon(game, names.length));
      setSaved(false);
    };
    if (!started) start();
    else
      ask({
        title: 'Start a new game?',
        body: 'Every card is cleared. The players stay.',
        yes: 'Start over',
        run: start,
      });
  }

  const list = winners.map((i) => shown[i]).join(' and ');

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
        <ScoringRules lines={rules.rules(names.length)} slug={game} />
      </>
    );
  }

  return (
    <>
      {dialog}
      <section className={panelClass} aria-label="Cards won">
        <ul className="flex list-none flex-col gap-4">
          {names.map((_, i) => (
            <li key={i} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                {over && winners.includes(i) && (
                  <ScoreIcon kind="winner" className="size-4.5 flex-none text-award-fg" />
                )}
                <span
                  className={`min-w-0 flex-1 text-[16px] font-semibold wrap-anywhere ${TEAM_TEXT[i % TEAM_TEXT.length]}`}
                >
                  {shown[i]}
                </span>
              </div>
              <div
                className="grid grid-cols-4 gap-2"
                role="group"
                aria-label={`${shown[i]} has ${categoriesWon(won[i])} of ${rules.categories.length} categories`}
              >
                {rules.categories.map((category, k) => (
                  <button
                    key={category}
                    type="button"
                    className={choiceChipClass}
                    aria-pressed={won[i][k]}
                    aria-label={`${shown[i]}: ${category}`}
                    onClick={() => toggle(i, k)}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        {over && (
          <div className="mt-3">
            <WinBanner
              celebrate={celebrate}
              headline={`${list} ${winners.length > 1 ? 'win' : 'wins'}.`}
              detail="A card from every category"
            />
          </div>
        )}
      </section>

      {!over && <ScoringRules lines={rules.rules(names.length)} slug={game} />}
      <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        <button type="button" className={over ? finishedNewGameClass : `${quietButtonClass} flex-1`} onClick={newGame}>
          New game
        </button>
      </div>
    </>
  );
}
