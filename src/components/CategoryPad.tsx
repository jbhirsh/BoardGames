import { useEffect, useState } from 'react';
import { useConfirm } from './ConfirmSheet';
import type { CategoryGameRules } from '../data/scoreCalculators';
import { categoriesWon, categoryStanding, isCategoryTable } from '../utils/categoryGame';
import type { SafeStorage } from '../client/safeStorage';
import { useStorage } from '../hooks/useStorage';
import { unlockSound } from '../client/tableSound';
import { ScoreIcon } from './ScoreIcons';
import ScoringRules from './ScoringRules';
import WinBanner from './WinBanner';
import { useJustWon } from '../hooks/useWin';
import { useNewPlay } from '../hooks/useSaveToLog';
import PlayersSetup from './PlayersSetup';
import { renameSeat } from '../utils/renameSeat';
import { finishedNewGameClass, panelClass, quietButtonClass } from './scorePadClasses';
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

const freshWon = (rules: CategoryGameRules, players: number): boolean[][] =>
  Array.from({ length: players }, () => Array<boolean>(rules.categories.length).fill(false));

const isNames = (v: unknown): v is string[] => Array.isArray(v) && v.every((n: unknown) => typeof n === 'string');

function loadGame(storage: SafeStorage, slug: string, rules: CategoryGameRules, count: number): Saved {
  const fresh = { names: Array<string>(count).fill(''), won: freshWon(rules, count), saved: false };
  let saved: unknown;
  try {
    saved = JSON.parse(storage.get(`gameroom:score:${slug}`) ?? 'null');
  } catch {
    // Unreadable text is left as nothing, and nothing has no names, so the checks below start fresh.
  }
  // Anything but an object (nothing, a number, null) has no names: it starts fresh.
  const { names, won, saved: past } = (saved ?? {}) as Record<string, unknown>;
  if (!isNames(names) || !isCategoryTable(rules, won) || won.length !== names.length || typeof past !== 'boolean')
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
export default function CategoryPad({
  game,
  rules,
  startCount = rules.minPlayers,
  saveAs = game,
}: {
  /** The game's slug: where its game in progress is kept, and whose Scoring Rules page chips open. */
  game: string;
  /** In code (CATEGORY_GAMES), or a stored card's (data/gameCards.ts, with its Scoring Rules lines as `rules`). */
  rules: CategoryGameRules;
  /** The players a new game starts with (usePadPlayers): the setup card's count, within the seats. */
  startCount?: number;
  /** Where the game in progress is kept, when not under `game` (a pad that replaced one written in code). */
  saveAs?: string;
}) {
  const { ask, dialog } = useConfirm();
  const newPlay = useNewPlay();
  const storage = useStorage();
  const [initial] = useState(() => loadGame(storage, saveAs, rules, startCount));
  const [names, setNames] = useState(initial.names);
  const [won, setWon] = useState(initial.won);
  const [saved, setSaved] = useState(initial.saved);

  useEffect(() => {
    storage.set(`gameroom:score:${saveAs}`, JSON.stringify({ names, won, saved }));
  }, [storage, saveAs, names, won, saved]);

  const ruleLines = rules.rules(names.length);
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
      newPlay();
      setWon(freshWon(rules, names.length));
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
        <PlayersSetup
          names={names}
          onRename={(i, name) => setNames(renameSeat(i, name))}
          seats={{ min: rules.minPlayers, max: rules.maxPlayers }}
          onAdd={addPlayer}
          onRemove={removeAt}
          onStart={() => setSaved(true)}
          remember
        />
        <ScoringRules lines={ruleLines} slug={game} />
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
                  data-lint-input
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
              result={shown.map((name, i) => ({ name, score: categoriesWon(won[i]), won: winners.includes(i) }))}
            />
          </div>
        )}
      </section>

      {!over && <ScoringRules lines={ruleLines} slug={game} />}
      <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        <button type="button" className={over ? finishedNewGameClass : `${quietButtonClass} flex-1`} onClick={newGame}>
          New game
        </button>
      </div>
    </>
  );
}
