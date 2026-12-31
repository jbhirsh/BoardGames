import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { PadOptions, PadSpec, CodedPadSpec } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { useEndGame } from '../hooks/useEndGame';
import { useKingdomPicks } from '../hooks/useKingdomPicks';
import { useNewPlay } from '../hooks/useSaveToLog';
import { useScoringLines } from '../hooks/useScoringLines';
import { useCelebrateOnMount } from '../hooks/useWin';
import { FIRST_GAME, KINGDOM_LIST } from '../utils/kingdomCards';
import { amount, fieldsFor, padPlaces, padTies, padTotals, unitIn } from '../utils/pad';
import { ordinal, tieNotes } from '../utils/standings';
import { useConfirm } from './ConfirmSheet';
import PlayersSetup from './PlayersSetup';
import ScoreTable, { type Seat, type Square } from './ScoreTable';
import ScoringRules from './ScoringRules';
import WinBanner from './WinBanner';
import { tieNoteClass, wideNextClass } from './scorePadClasses';
import { must, present } from '../../shared/must.ts';

/** What the table picked that changes the sheet, and how a new game clears it. */
function useOptions(from: CodedPadSpec['options']): { options: PadOptions; clear: () => void } {
  const [search] = useSearchParams();
  const [map] = useState(() => (search.get('map') === 'europe' ? 'europe' : 'usa'));
  const { lists, table } = useKingdomPicks();
  const { picked, set } = lists[table];
  if (from === 'map') return { options: new Set([map]), clear: () => {} };
  if (from !== 'kingdom') return { options: new Set(), clear: () => {} };
  const scoring = KINGDOM_LIST.flatMap((c) => (c.scores && picked.includes(c.name) ? [c.scores] : []));
  // New players' list starts over at the first game's cards.
  return { options: new Set(scoring), clear: () => set(table === 'first' ? [...FIRST_GAME] : []) };
}

/**
 * The winner's banner, new each time the sheet is finished, so its fanfare plays then. It takes the
 * focus from See results or the keys, which go. The page doesn't scroll.
 */
function Won({ seats, unit }: { seats: readonly Seat[]; unit: string }) {
  const winners = seats.filter((s) => s.won);
  const banner = useRef<HTMLDivElement>(null);
  useEffect(() => present(banner.current).focus({ preventScroll: true }), []);
  return (
    <div ref={banner} tabIndex={-1} className="mb-3 outline-none">
      <WinBanner
        celebrate={useCelebrateOnMount(true)}
        headline={`${winners.map((s) => s.name).join(' and ')} ${winners.length > 1 ? 'win' : 'wins'}.`}
        detail={amount(must(winners[0]).total, unit)}
        result={seats.map((s) => ({ name: s.name, score: s.total, won: s.won === true }))}
      />
    </div>
  );
}

/**
 * The pad for a game scored once, at the end (data/pads.ts): names, then one sheet (ScoreTable).
 * Ticket to Ride's map is `?map=europe`. Dominion's Kingdom is setup's, reset by New game.
 */
export default function EndPad({
  spec,
  storageKey,
  seats,
  startCount,
  ruleLines,
  slug,
  part,
  preview = false,
}: {
  spec: PadSpec & Partial<Pick<CodedPadSpec, 'options' | 'tied'>>;
  /** Where the game in progress is kept. */
  storageKey: string;
  seats: { min: number; max: number };
  /** The players a new game starts with (usePadPlayers), within the seats. */
  startCount?: number;
  ruleLines: (players: number) => readonly RuleLine[];
  slug: string;
  part?: string;
  /** The review sheet's sample, in a pop-up. */
  preview?: boolean;
}) {
  const { ask, dialog } = useConfirm();
  const newPlay = useNewPlay();
  const game = useEndGame(storageKey, seats, startCount);
  const { options, clear } = useOptions(spec.options);
  const scored =
    Object.keys(game.held).length > 0 || game.players.some((p) => Object.values(p.values).some((text) => text !== ''));
  // A saved game this sheet can't read is dropped, so its play in the log is let go too.
  useEffect(() => {
    if (!scored) newPlay();
  }, [scored, newPlay]);
  const [open, setOpen] = useState<Square | null>(null);
  const [done, setDone] = useState(false);
  // Europe's own rules, on Europe's map.
  const mapPart = spec.options === 'map' && options.has('europe') ? 'europe' : undefined;
  const mapLines = useScoringLines(slug, mapPart);
  const lines = (mapPart ? mapLines : ruleLines)(Math.min(Math.max(game.players.length, seats.min), seats.max));
  const rules = { lines, slug, part: mapPart ?? part };
  // Intrigue's scoring cards are on Dominion's sheet, and their rules in its own book.
  const intrigue = useScoringLines(slug, 'intrigue')(null);
  const rowLines =
    spec.options === 'kingdom' ? [...lines, ...intrigue.map((l) => ({ ...l, part: 'intrigue' }))] : lines;

  const fields = fieldsFor(spec, options);
  // Dominion's rules name cards this Kingdom may not have.
  const ruleFields = spec.options === 'kingdom' ? spec.fields : fields;

  if (!game.started)
    return (
      <PlayersSetup
        names={game.players.map((p) => p.name)}
        onRename={game.rename}
        seats={seats}
        onAdd={game.add}
        onRemove={game.remove}
        onStart={() => {
          game.start();
          setOpen({ row: 0, seat: 0 });
        }}
        remember
        {...rules}
        fields={ruleFields}
      />
    );

  const unit = spec.unit ?? unitIn(lines);
  const players = game.players.map((p, i) => ({
    id: p.id,
    name: p.name.trim() || `Player ${i + 1}`,
    values: p.values,
    holds: Object.keys(game.held).filter((id) => game.held[id] === p.id),
  }));
  const totals = players.map((p) => padTotals(fields, p.values, p.holds).total);
  const ties = padTies(spec, fields, players);
  const places = padPlaces(spec, totals, ties);
  // Nobody has won, or tied, before anyone has scored.
  const ended = done && scored;
  const table: Seat[] = players.map((p, i) => ({
    ...p,
    total: must(totals[i]),
    ...(ended && { place: ordinal(must(places[i])), won: places[i] === 1 }),
  }));
  const notes =
    ended && spec.tied
      ? tieNotes(
          players.map((p) => p.name),
          totals.map((t) => amount(t, unit)),
          totals,
          ties,
          spec.tied,
        )
      : [];

  const newGame = () => {
    const run = () => {
      game.again();
      clear();
      setDone(false);
    };
    if (scored)
      ask({ title: 'Start a new game?', body: 'Every score is cleared. The players stay.', yes: 'Start over', run });
    else run();
  };

  return (
    <>
      {dialog}
      {ended && <Won seats={table} unit={unit} />}
      <ScoreTable
        fields={fields}
        seats={table}
        unit={unit}
        rules={{ ...rules, lines: rowLines }}
        open={open}
        onOpen={(square) => {
          setOpen(square);
          // A square opened again takes the result down until the sheet is finished again.
          setDone(false);
        }}
        onValue={game.enter}
        onHold={game.hold}
        onDone={() => setDone(true)}
        onNew={newGame}
        inline={preview}
      />
      {notes.map((note) => (
        <p key={note} className={tieNoteClass}>
          {note}
        </p>
      ))}
      {!open && !ended && scored && (
        <button type="button" className={`${wideNextClass} mt-3`} onClick={() => setDone(true)}>
          See results
        </button>
      )}
      <ScoringRules {...rules} fields={ruleFields} />
    </>
  );
}
