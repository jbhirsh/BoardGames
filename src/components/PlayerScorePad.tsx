import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useConfirm } from './ConfirmSheet';
import type { SafeStorage } from '../client/safeStorage';
import { useStorage } from '../hooks/useStorage';
import PlayersSetup from './PlayersSetup';
import ScoringRules from './ScoringRules';
import type { RuleLine } from '../data/scoreCalculators';
import ScoreCards from './ScoreCards';
import WinBanner from './WinBanner';
import { useCelebrateOnMount } from '../hooks/useWin';
import { useNewPlay } from '../hooks/useSaveToLog';
import { ScoreIcon } from './ScoreIcons';
import {
  formClass,
  wideNextClass,
  panelClass,
  quietButtonClass,
  sheetCellClass,
  sheetClass,
  sheetCornerClass,
  sheetHeadClass,
  sheetPlaceCellClass,
  sheetPlaceHeadClass,
  sheetRowHeadClass,
  sheetTotalCellClass,
  sheetTotalHeadClass,
  sheetWrapClass,
  totalClass,
  winClass,
} from './scorePadClasses';

let nextPlayerId = 0;

/** What every pad keeps for a player; each pad adds its own fields. */
export interface PadPlayer {
  id: number;
  name: string;
}

/** A player's own fields: everything but the id and name the pad gives them. */
export type Fields<P extends PadPlayer> = Omit<P, keyof PadPlayer>;

interface SavedGame<P> {
  players: P[];
  active: number;
  /** Whether Start has locked the names in; a game saved before Start existed is one in play. */
  started: boolean;
}

function newPlayer<P extends PadPlayer>(blank: () => Fields<P>, name: string): P {
  return { id: nextPlayerId++, name, ...blank() } as P;
}

function newGame<P extends PadPlayer>(blank: () => Fields<P>): SavedGame<P> {
  return { players: [newPlayer(blank, 'Player 1'), newPlayer(blank, 'Player 2')], active: 0, started: false };
}

/** The saved game, if it's one this pad could have written; a fresh one otherwise. */
function loadGame<P extends PadPlayer>(
  storage: SafeStorage,
  key: string,
  min: number,
  max: number,
  blank: () => Fields<P>,
  valid: (p: Record<string, unknown>) => boolean,
): SavedGame<P> {
  const isPlayer = (p: unknown): p is P => {
    // A saved null throws here, which the try below reads as no saved game.
    const r = p as Record<string, unknown>;
    return Number.isSafeInteger(r.id) && (r.id as number) >= 0 && typeof r.name === 'string' && valid(r);
  };
  try {
    const saved: unknown = JSON.parse(storage.get(key) ?? 'null');
    // A saved null throws on the destructuring, which the catch reads as no saved game.
    const { players, active, started } = saved as Record<string, unknown>;
    if (
      Array.isArray(players) &&
      players.length >= min &&
      players.length <= max &&
      players.every(isPlayer) &&
      new Set(players.map((p) => p.id)).size === players.length
    ) {
      nextPlayerId = Math.max(nextPlayerId, ...players.map((p) => p.id + 1));
      // Only a place the list has (a whole number in range) is taken, else the first player opens.
      const idx = Number.isInteger(active) && players[active as number] !== undefined ? (active as number) : 0;
      return { players, active: idx, started: typeof started === 'boolean' ? started : true };
    }
  } catch {
    // Not a saved game's JSON, or none stored: start a fresh game.
  }
  return newGame(blank);
}

interface Props<P extends PadPlayer> {
  /** Where the game in progress is kept, so it survives a reload, a back-swipe or a discarded tab. */
  storageKey: string;
  minPlayers: number;
  maxPlayers: number;
  /** A new player's own fields, all empty. */
  blank: () => Fields<P>;
  /** Whether a saved player's own fields are ones this pad would write. */
  valid: (player: Record<string, unknown>) => boolean;
  hasScores: (player: P) => boolean;
  /** The player's boxes, between their name and their total. */
  form: (player: P, update: (patch: Partial<Fields<P>>) => void) => ReactNode;
  total: (player: P) => number;
  /** What the total counts: "VP", "points". */
  unit: string;
  /** The Results panel's contents. */
  results: (players: P[]) => ReactNode;
  /**
   * How the game is scored: its Scoring Rules card sits under Start, then under the player's form and the Results.
   * Lines that change with the count are a function of it.
   */
  rules: {
    lines: readonly RuleLine[] | ((players: number) => readonly RuleLine[]);
    slug: string;
    part?: string;
  };
  /** What the whole table shares, above the players (the map played, the Kingdom). */
  setup?: ReactNode;
  /** Called when a new game starts, for the pad to reset what `setup` holds. */
  onNewGame?: () => void;
  /** Called with the players now at the table, whenever they change, for a pad that keeps something by player id. */
  onPlayers?: (ids: number[]) => void;
  /** Called when one player's scores are cleared, with their id. */
  onClear?: (id: number) => void;
}

/**
 * A score pad scored a player at a time, its phone passed round the table:
 * 7 Wonders, Ticket to Ride, Dominion. It asks for the names first
 * (PlayersSetup: names, then Start, which locks them in until New game, with the game's Scoring Rules
 * card closed under it, and again under the player's form and the Results); then each
 * player is a score card (ScoreCards, as on the team pads) that opens
 * their form, the pad's boxes (`form`) and their total, then Next, which
 * hands on to the next player and after the last shows Results, the pad's
 * own sheet (ScoreSheet, mostly). Clear empties the player on screen. New game
 * keeps the names and asks before clearing any score. The game in progress
 * is kept in localStorage (safeStorage, so private mode just doesn't
 * remember; a preview's StorageContext keeps it in memory), and a saved game only loads if it's one this pad could have
 * written.
 */
export default function PlayerScorePad<P extends PadPlayer>({
  storageKey,
  minPlayers,
  maxPlayers,
  blank,
  valid,
  hasScores,
  form,
  total,
  unit,
  results,
  rules,
  setup,
  onNewGame,
  onPlayers,
  onClear,
}: Props<P>) {
  const { ask, dialog } = useConfirm();
  const newPlay = useNewPlay();
  const storage = useStorage();
  const [initial] = useState(() => loadGame(storage, storageKey, minPlayers, maxPlayers, blank, valid));
  const [players, setPlayers] = useState<P[]>(initial.players);
  const [activePlayer, setActivePlayer] = useState(initial.active);
  useEffect(() => onPlayers?.(players.map((p) => p.id)), [players, onPlayers]);
  const [started, setStarted] = useState(initial.started);
  const [showSummary, setShowSummary] = useState(false);
  // Set when Next hands the phone on, so the next player's form starts at
  // its top rather than wherever the last player left off.
  const handedOn = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    storage.set(storageKey, JSON.stringify({ players, active: activePlayer, started }));
  }, [storage, storageKey, players, activePlayer, started]);

  useEffect(() => {
    if (!handedOn.current) return;
    handedOn.current = false;
    panelRef.current?.scrollIntoView?.({ block: 'start' });
    panelRef.current?.focus({ preventScroll: true });
  }, [activePlayer, showSummary]);

  const current = players[activePlayer];

  function update(patch: Partial<Fields<P>>) {
    setPlayers((prev) => prev.map((p, i) => (i === activePlayer ? { ...p, ...patch } : p)));
  }

  function renameAt(idx: number, name: string) {
    setPlayers((prev) => prev.map((p, i) => (i === idx ? { ...p, name } : p)));
  }

  function addPlayer() {
    setPlayers((prev) => [...prev, newPlayer(blank, `Player ${prev.length + 1}`)]);
    setActivePlayer(players.length);
  }

  function removePlayer(idx: number) {
    setPlayers((prev) => prev.filter((_, i) => i !== idx));
    setActivePlayer((a) => (a >= idx && a > 0 ? a - 1 : a));
  }

  /** New game keeps the names, clears the scores and asks for the names again. */
  function startNewGame() {
    const start = () => {
      newPlay();
      setPlayers((prev) => prev.map((p) => ({ ...p, ...blank() })));
      setActivePlayer(0);
      setShowSummary(false);
      setStarted(false);
      onNewGame?.();
    };
    if (!players.some(hasScores)) start();
    else
      ask({
        title: 'Start a new game?',
        body: 'Every score is cleared. The players stay.',
        yes: 'Start over',
        run: start,
      });
  }

  /** Clears the player on screen only, after asking: the others keep their scores. */
  function askClear() {
    const name = current.name.trim() || `Player ${activePlayer + 1}`;
    ask({
      title: `Clear ${name}'s scores?`,
      body: 'The other players keep theirs.',
      yes: 'Clear',
      run: () => {
        update(blank());
        onClear?.(current.id);
      },
    });
  }

  // Passing the phone round the table: on to the next player, and after the
  // last one, the results.
  function handOn() {
    handedOn.current = true;
    if (activePlayer < players.length - 1) setActivePlayer(activePlayer + 1);
    else setShowSummary(true);
  }

  const next = players[activePlayer + 1];
  // A new game starts with two names, whatever the game seats.
  const seated = Math.min(Math.max(players.length, minPlayers), maxPlayers);
  const lines = typeof rules.lines === 'function' ? rules.lines(seated) : rules.lines;

  if (!started) {
    return (
      <>
        {dialog}
        {setup}
        <PlayersSetup
          names={players.map((p) => p.name)}
          onRename={renameAt}
          seats={{ min: minPlayers, max: maxPlayers }}
          onAdd={addPlayer}
          onRemove={removePlayer}
          onStart={() => {
            setActivePlayer(0);
            setStarted(true);
          }}
          remember
          lines={lines}
          slug={rules.slug}
          part={rules.part}
        />
      </>
    );
  }

  return (
    <>
      {dialog}
      {setup}
      <ScoreCards
        label="Players"
        cards={players.map((p, i) => ({
          name: p.name.trim() || `Player ${i + 1}`,
          score: total(p),
          description: `${total(p)} ${unit}`,
          active: i === activePlayer && !showSummary,
        }))}
        onSelect={(i) => {
          setActivePlayer(i);
          setShowSummary(false);
        }}
      />

      {showSummary ? (
        <div className={panelClass} ref={panelRef} tabIndex={-1} role="region" aria-label="Results">
          {results(players)}
        </div>
      ) : (
        <div className={panelClass} key={current.id} ref={panelRef} tabIndex={-1}>
          <div className={formClass}>
            {form(current, update)}

            <div className={totalClass}>
              <span>Total</span>
              <span className="text-[22px] text-blue">
                {total(current)} {unit}
              </span>
            </div>

            <button type="button" className={wideNextClass} onClick={handOn}>
              {next ? `Next: ${next.name || 'next player'}` : 'See results'} <span aria-hidden="true">&rarr;</span>
            </button>
          </div>
        </div>
      )}

      <ScoringRules lines={lines} slug={rules.slug} part={rules.part} />

      <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        {!showSummary && (
          <button type="button" className={`${quietButtonClass} min-w-0 flex-1 truncate`} onClick={askClear}>
            Clear {current.name.trim() || `Player ${activePlayer + 1}`}
          </button>
        )}
        <button type="button" className={`${quietButtonClass} flex-1`} onClick={startNewGame}>
          New game
        </button>
      </div>
    </>
  );
}

/** A row of the Results sheet: its heading cell's contents, then each player's cell. */
interface SheetRow {
  key: string;
  label: ReactNode;
  cells: ReactNode[];
}

interface SheetProps {
  players: readonly PadPlayer[];
  rows: readonly SheetRow[];
  totals: readonly ReactNode[];
  /** Each player's total as a number, for the owner's play log (#627). */
  scores: readonly number[];
  /** Each player's place as shown ("1st"), or "–" before anyone has scored. */
  places: readonly string[];
  /** Who won, crowned and shaded: nobody before anyone has scored. */
  won: readonly boolean[];
  /** What the totals count: "VP", "points". */
  unit: string;
}

/**
 * The Results sheet, like a printed score pad: a row per category and a
 * column per player, then Total and Place. The category column stays put
 * while the players scroll sideways on a phone.
 */
export function ScoreSheet({ players, rows, totals, scores, places, won, unit }: SheetProps) {
  const win = (i: number) => (won[i] ? winClass : '');
  const shown = players.map((p, i) => p.name.trim() || `Player ${i + 1}`);
  const names = shown.filter((_, i) => won[i]);
  const first = won.indexOf(true);
  const celebrate = useCelebrateOnMount(first >= 0);
  return (
    <>
      {first >= 0 && (
        <div className="mb-3">
          <WinBanner
            celebrate={celebrate}
            headline={`${names.join(' and ')} ${names.length > 1 ? 'win' : 'wins'}.`}
            detail={`${totals[first]} ${unit}`}
            result={shown.map((name, i) => ({ name, score: scores[i], won: won[i] }))}
          />
        </div>
      )}
      <div className={sheetWrapClass}>
        <table className={sheetClass}>
          <caption className="sr-only">Scores by category</caption>
          <thead>
            <tr>
              <th scope="col" className={sheetCornerClass}>
                <span className="sr-only">Category</span>
              </th>
              {players.map((p, i) => (
                <th key={p.id} scope="col" className={`${sheetHeadClass} ${win(i)}`}>
                  {won[i] && <ScoreIcon kind="winner" className="mx-auto mb-0.5 size-7 text-crown" />}
                  <span data-lint-input>{p.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className={sheetRowHeadClass}>
                  {row.label}
                </th>
                {players.map((p, i) => (
                  <td key={p.id} className={`${sheetCellClass} ${win(i)}`}>
                    {row.cells[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={sheetTotalHeadClass}>
                Total
              </th>
              {players.map((p, i) => (
                <td key={p.id} className={`${sheetTotalCellClass} ${win(i)}`}>
                  {totals[i]}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className={sheetPlaceHeadClass}>
                Place
              </th>
              {players.map((p, i) => (
                <td key={p.id} className={`${sheetPlaceCellClass} ${win(i)}`}>
                  {places[i]}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
