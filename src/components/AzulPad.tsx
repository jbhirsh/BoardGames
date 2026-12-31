import { useEffect, useRef, useState } from 'react';
import { AZUL, type PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { useEndGame } from '../hooks/useEndGame';
import { useNewPlay } from '../hooks/useSaveToLog';
import { useJustWon } from '../hooks/useWin';
import {
  BONUSES,
  EMPTY_ROUND,
  fullLines,
  readRounds,
  roundId,
  roundText,
  scoreRounds,
  type AzulRound,
} from '../utils/azulWall';
import { amount } from '../utils/pad';
import { ordinal, places, tieNotes } from '../utils/standings';
import { useConfirm } from './ConfirmSheet';
import { PadPicture } from './PadIcon';
import PlayersSetup from './PlayersSetup';
import ScoreTable, { type Seat, type Square } from './ScoreTable';
import ScoringRules from './ScoringRules';
import SmallWall from './SmallWall';
import WallKeys from './WallKeys';
import WallZoom from './WallZoom';
import WinBanner from './WinBanner';
import { tieNoteClass, wideNextClass } from './scorePadClasses';
import { must } from '../../shared/must.ts';

const UNIT = 'points';

const roundField = (round: number): PadField => ({
  id: roundId(round),
  label: `Round ${round + 1}`,
  input: 'number',
  icon: { picture: 'azul-tile-blue' },
  note: 'A tile alone scores 1. One in a line scores as many as the line has.',
  rule: /wall tile|floor line|moved to your wall|below 0/,
});

const bonusField = (id: keyof typeof BONUSES, short: string, rule: RegExp): PadField => ({
  id,
  label: `Full ${id}`,
  short,
  input: 'set',
  points: { each: BONUSES[id] },
  set: [id],
  icon: { picture: `azul-${id}` },
  rule,
});
const BONUS_IDS = ['rows', 'columns', 'colors'] as const;
const BONUS_FIELDS = [
  bonusField('rows', 'Rows', /complete horizontal line of/),
  bonusField('columns', 'Columns', /complete vertical line/),
  bonusField('colors', 'Colors', /each such color/),
];
/** The rows the Scoring Rules are grouped by: every round has the same rules. */
const RULE_FIELDS = [{ ...roundField(0), label: 'Rounds' }, ...BONUS_FIELDS];

/**
 * Azul's pad: names, then a sheet with a row a round. A tapped square opens that player's own wall
 * (WallKeys), scored by utils/azulWall.ts. The first round to leave anyone a full row is the last.
 */
export default function AzulPad({ ruleLines }: { ruleLines: (players: number) => readonly RuleLine[] }) {
  const { ask, dialog } = useConfirm();
  const newPlay = useNewPlay();
  const game = useEndGame('gameroom:score:pad:azul', AZUL.seats);
  const wallKeys = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Square | null>(null);
  // The highlighted player, whose walls are the rounds' pictures. It stays once their wall closes.
  const [picked, setPicked] = useState<number | null>(null);

  // The round's wall being looked at closely, and the small picture it grew from.
  const [zoomed, setZoomed] = useState<{ round: number; from: Element } | null>(null);

  const rounds = game.players.map((p) => readRounds(p.values));
  const scores = rounds.map(scoreRounds);
  /** How many rounds everyone has finished, with Next or Done. */
  const finished = Math.min(...rounds.map((r) => r.filter((x) => x.played).length));
  /** The round that ends the game. */
  const lastRound = Array.from({ length: finished }, (_, r) => r).find((r) =>
    scores.some((s) => fullLines(must(s[r]).after).rows > 0),
  );
  const ended = game.started && lastRound !== undefined && !open;
  const celebrate = useJustWon(ended);
  // The end highlights the winner, whoever scored last.
  const [wasEnded, setWasEnded] = useState(ended);
  if (wasEnded !== ended) {
    setWasEnded(ended);
    if (ended) setPicked(null);
  }
  // A game with no rounds yet has no play to update. One kept from the pad before this one would
  // otherwise overwrite that play.
  const unscored = rounds.every((r) => r.length === 0);
  useEffect(() => {
    if (unscored) newPlay();
  }, [unscored, newPlay]);

  const rules = { lines: ruleLines(game.players.length), fields: RULE_FIELDS, slug: 'azul' };
  const show = (square: Square | null) => {
    if (square) setPicked(square.seat);
    setOpen(square);
  };

  if (!game.started)
    return (
      <PlayersSetup
        names={game.players.map((p) => p.name)}
        onRename={game.rename}
        seats={AZUL.seats}
        onAdd={game.add}
        onRemove={game.remove}
        onStart={() => {
          game.start();
          show({ row: 0, seat: 0 });
        }}
        remember
        {...rules}
      />
    );

  const count = (lastRound ?? finished) + 1;
  const names = game.players.map((p, i) => p.name.trim() || `Player ${i + 1}`);
  const made = scores.map((s) => (ended ? fullLines(must(s[lastRound]).after) : { rows: 0, columns: 0, colors: 0 }));
  const totals = scores.map(
    (s, i) =>
      (s.slice(0, count).at(-1)?.total ?? 0) + BONUS_IDS.reduce((sum, id) => sum + must(made[i])[id] * BONUSES[id], 0),
  );
  const ties = [{ label: 'full rows', values: made.map((m) => m.rows) }];
  const placed = places(totals, ties);
  const seats: Seat[] = game.players.map((p, i) => ({
    id: p.id,
    name: must(names[i]),
    holds: [],
    total: must(totals[i]),
    values: {
      ...Object.fromEntries(must(scores[i]).map((s, r) => [roundId(r), String(s.points)])),
      ...Object.fromEntries(BONUS_IDS.map((id) => [id, String(must(made[i])[id])])),
    },
    ...(ended && { place: ordinal(must(placed[i])), won: placed[i] === 1 }),
  }));
  const winners = seats.filter((s) => s.won);
  const lit = picked ?? placed.indexOf(1);
  const fields = Array.from({ length: count }, (_, r) => roundField(r));
  const pictures = Object.fromEntries(
    fields.map(({ id, label }, r) => {
      const scored = must(scores[lit])[r];
      return [
        id,
        scored ? (
          <SmallWall wall={scored.after} name={`${names[lit]}’s wall after ${label.toLowerCase()}`} />
        ) : (
          <PadPicture name="azul-tile-blue" size="size-6" />
        ),
      ];
    }),
  );
  const zooms = Object.fromEntries(
    fields.flatMap(({ id, label }, r) =>
      must(scores[lit])[r]
        ? [
            [
              id,
              {
                label: `Enlarge ${names[lit]}’s wall after ${label.toLowerCase()}`,
                open: (from: Element) => setZoomed({ round: r, from }),
              },
            ],
          ]
        : [],
    ),
  );
  const closer = zoomed && must(scores[lit])[zoomed.round];
  const notes = ended
    ? tieNotes(
        names,
        totals.map((t) => amount(t, UNIT)),
        totals,
        ties,
      )
    : [];

  const wall = ({ row, seat }: Square) => {
    const round = must(rounds[seat])[row] ?? EMPTY_ROUND;
    const last = seat + 1 === seats.length;
    const save = (to: AzulRound) => game.enter(seat, roundId(row), roundText(to));
    return (
      <WallKeys
        // A new one each time, so it takes the focus as it goes round the table.
        key={`${row}/${seat}`}
        ref={wallKeys}
        player={must(names[seat])}
        label={must(fields[row]).label}
        round={round}
        scored={must(scoreRounds([...must(rounds[seat]), round])[row])}
        last={last}
        onChange={save}
        onNext={() => {
          save({ ...round, played: true });
          show(last ? null : { row, seat: seat + 1 });
        }}
      />
    );
  };

  return (
    <>
      {dialog}
      {ended && (
        <div className="mb-3">
          <WinBanner
            celebrate={celebrate}
            headline={`${winners.map((s) => s.name).join(' and ')} ${winners.length > 1 ? 'win' : 'wins'}.`}
            detail={amount(must(winners[0]).total, UNIT)}
            result={seats.map((s) => ({ name: s.name, score: s.total, won: s.won === true }))}
          />
        </div>
      )}
      <ScoreTable
        fields={ended ? [...fields, ...BONUS_FIELDS] : fields}
        seats={seats}
        unit={UNIT}
        rules={rules}
        open={open}
        onOpen={show}
        onNew={() =>
          ask({
            title: 'Start a new game?',
            body: 'Every score is cleared. The players stay.',
            yes: 'Start over',
            run: () => {
              game.again();
            },
          })
        }
        panel={{ keys: open && wall(open), ref: wallKeys }}
        pictures={pictures}
        zooms={zooms}
        picked={lit}
        onPick={(seat) => {
          setPicked(seat);
          setOpen(null);
        }}
      />
      {notes.map((note) => (
        <p key={note} className={tieNoteClass}>
          {note}
        </p>
      ))}
      {!open && !ended && (
        <button
          type="button"
          className={`${wideNextClass} mt-3`}
          onClick={() => show({ row: finished, seat: rounds.findIndex((r) => !r[finished]?.played) })}
        >
          Score round {finished + 1}
        </button>
      )}
      <ScoringRules {...rules} />
      {closer && (
        <WallZoom
          wall={closer.after}
          title={`${names[lit]}, round ${zoomed.round + 1}`}
          from={zoomed.from}
          onClose={() => setZoomed(null)}
        />
      )}
    </>
  );
}
