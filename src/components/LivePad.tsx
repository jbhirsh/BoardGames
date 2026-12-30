import { useEffect, useState } from 'react';
import type { LiveSpec } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { useNewPlay } from '../hooks/useSaveToLog';
import { useStorage } from '../hooks/useStorage';
import { useJustWon } from '../hooks/useWin';
import {
  COLORS,
  PAST_MOST,
  addColor,
  liveTotal,
  liveWinner,
  madeOf,
  newGame,
  nextColor,
  readLiveSave,
  topRoll,
  type LiveGame,
  type LiveSave,
} from '../utils/livePad';
import { renameSeat } from '../utils/renameSeat';
import CatanIsland from './CatanIsland';
import CatanPlayers, { SeatHex } from './CatanPlayers';
import CatanTray from './CatanTray';
import { seatStyle } from './catanLook';
import { useConfirm } from './ConfirmSheet';
import DiceLog from './DiceLog';
import PlayersSetup from './PlayersSetup';
import ScoringRules from './ScoringRules';
import Segmented from './Segmented';
import WinBanner from './WinBanner';
import { finishedNewGameClass, panelClass, quietButtonClass, winFootClass, winGrowClass } from './scorePadClasses';
import { must } from '../../shared/must.ts';

/** A step Undo takes back: the game before it, what it did and whose turn of the pad it was. */
interface Past {
  game: LiveGame;
  text: string;
  player: number;
}

/**
 * The one pad kept up to date as the game is played (Catan), saved on the phone.
 * Each player's track runs to the target. The chosen player's tray sits below.
 */
export default function LivePad({
  spec,
  storageKey,
  startCount,
  ruleLines,
  slug,
  part,
}: {
  spec: LiveSpec;
  /** Where the game in progress is kept. */
  storageKey: string;
  /** The players a new game starts with (usePadPlayers). */
  startCount: number;
  ruleLines: (players: number) => readonly RuleLine[];
  slug: string;
  part?: string;
}) {
  const storage = useStorage();
  const { ask, dialog } = useConfirm();
  const newPlay = useNewPlay();
  const [initial] = useState((): LiveSave => {
    try {
      const saved = readLiveSave(spec, JSON.parse(storage.get(storageKey) ?? 'null'));
      if (saved) return saved;
    } catch {
      // Unreadable text: a fresh game.
    }
    const names = Array.from({ length: startCount }, (_, i) => `Player ${i + 1}`);
    const colors = names.map((_, i) => i);
    return { names, colors, game: newGame(spec, startCount), rolls: [], started: false };
  });
  const [names, setNames] = useState(initial.names);
  const [colors, setColors] = useState(initial.colors);
  const [game, setGame] = useState(initial.game);
  const [rolls, setRolls] = useState(initial.rolls);
  const [started, setStarted] = useState(initial.started);
  const [past, setPast] = useState<Past[]>([]);
  const [picked, setPicked] = useState(0);
  const [view, setView] = useState<'points' | 'dice'>('points');

  useEffect(() => {
    storage.set(storageKey, JSON.stringify({ names, colors, game, rolls, started }));
  }, [storage, storageKey, names, colors, game, rolls, started]);

  const shown = names.map((n, i) => n.trim() || `Player ${i + 1}`);
  const winner = liveWinner(spec, game);
  const celebrate = useJustWon(winner >= 0);
  const lines = ruleLines(names.length);

  const change = (next: LiveGame, text: string) => {
    setPast((prev) => [...prev.slice(1 - PAST_MOST), { game, text, player: picked }]);
    setGame(next);
  };
  const undo = () => {
    const last = must(past[past.length - 1]);
    setGame(last.game);
    setPicked(last.player);
    setPast(past.slice(0, -1));
  };
  const startOver = () => {
    const start = () => {
      newPlay();
      setGame(newGame(spec, names.length));
      setRolls([]);
      setPast([]);
      setPicked(0);
      setView('points');
      setStarted(false);
    };
    ask({
      title: 'Start a new game?',
      body: 'Every score is cleared. The players stay.',
      yes: 'Start over',
      run: start,
    });
  };

  if (!started) {
    const seat = (next: string[], seatColors: number[]) => {
      setNames(next);
      setColors(seatColors);
      setGame(newGame(spec, next.length));
      setPicked(0);
    };
    return (
      <>
        {dialog}
        <CatanIsland target={spec.target} />
        <PlayersSetup
          names={names}
          onRename={(i, name) => setNames(renameSeat(i, name))}
          seats={spec.seats}
          onAdd={() => seat([...names, `Player ${names.length + 1}`], addColor(colors))}
          onRemove={(i) =>
            seat(
              names.filter((_, j) => j !== i),
              colors.filter((_, j) => j !== i),
            )
          }
          onStart={() => setStarted(true)}
          remember
          lines={lines}
          slug={slug}
          part={part}
          before={
            <div className="mb-1">
              <h2 className="text-[22px] font-bold text-text">Who’s settling?</h2>
              <p className="max-w-[60ch] text-[14px] text-text2">{spec.intro}</p>
            </div>
          }
          between={
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Colours">
              {shown.map((name, i) => (
                <button
                  key={i}
                  type="button"
                  className="flex min-h-14 cursor-pointer items-center gap-2 rounded-panel border border-border2 bg-surface px-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                  style={seatStyle(must(colors[i]))}
                  onClick={() => setColors(nextColor(colors, i))}
                >
                  <SeatHex name={name} color={must(colors[i])} />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold wrap-anywhere text-text">{name}</span>
                    <span className="block text-[14px] text-text2">{COLORS[must(colors[i])]}, tap to change</span>
                  </span>
                </button>
              ))}
            </div>
          }
        />
      </>
    );
  }

  const last = past[past.length - 1];

  if (winner >= 0) {
    const totals = names.map((_, i) => liveTotal(spec, game, i));
    const order = totals.map((_, i) => i).sort((a, b) => must(totals[b]) - must(totals[a]));
    const [, second] = order;
    const clear = must(totals[winner]) - must(totals[must(second)]);
    const top = topRoll(rolls);
    return (
      <>
        {dialog}
        <section aria-label="Result" className={`mb-3 max-sm:mt-9 max-sm:mb-6 ${winGrowClass}`} data-win>
          <WinBanner
            celebrate={celebrate}
            headline={`${shown[winner]} rules the island`}
            detail={`Crowned in ${must(COLORS[must(colors[winner])]).toLowerCase()} with ${totals[winner]} points, ${clear} clear of ${shown[must(second)]}`}
            result={shown.map((name, i) => ({ name, score: must(totals[i]), won: i === winner }))}
          />
        </section>
        <ol className={`${panelClass} flex list-none flex-col gap-3`} aria-label="Standings">
          {order.map((i) => (
            <li key={i} className="flex items-center gap-3">
              <SeatHex name={must(shown[i])} color={must(colors[i])} />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold wrap-anywhere text-text">{shown[i]}</span>
                <span className="block text-[14px] text-text2">{madeOf(spec, game, i)}</span>
              </span>
              <span className="text-[22px] font-bold text-text tabular-nums">{totals[i]}</span>
            </li>
          ))}
        </ol>
        {top && (
          <p className={`${panelClass} mt-3 text-[14px] text-text2`}>
            <span className="block font-semibold text-text">Number of the night: {top.roll}</span>
            Rolled {top.count === 1 ? 'once' : `${top.count} times`} out of {rolls.length}
          </p>
        )}
        <div className={`flex gap-3 max-sm:pb-[env(safe-area-inset-bottom,0px)] ${winFootClass}`}>
          <button type="button" className={`${quietButtonClass} flex-1`} disabled={!last} onClick={undo}>
            Undo that point
          </button>
          <button type="button" className={finishedNewGameClass} onClick={startOver}>
            New game
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {dialog}
      <CatanIsland target={spec.target} />
      <div className="mb-3 flex items-center gap-2">
        <div className="flex-1">
          <Segmented
            label="View"
            fill
            radio
            items={[
              { key: 'points', label: 'Points' },
              { key: 'dice', label: 'Dice log' },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
        <button type="button" className={quietButtonClass} onClick={startOver}>
          New game
        </button>
      </div>
      {view === 'dice' ? (
        <DiceLog rolls={rolls} onRolls={setRolls} />
      ) : (
        <>
          <CatanPlayers spec={spec} game={game} names={shown} colors={colors} chosen={picked} onChoose={setPicked} />
          <CatanTray
            spec={spec}
            game={game}
            names={shown}
            colors={colors}
            player={picked}
            onChange={change}
            undo={last ? { text: last.text, run: undo } : null}
          />
        </>
      )}
      <ScoringRules lines={lines} slug={slug} part={part} />
    </>
  );
}
