import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import SheetFrame from './SheetFrame';
import PickerSheet from './PickerSheet';
import PlayerNames from './PlayerNames';
import { useConfirm } from './ConfirmSheet';
import { ScoreIcon } from './ScoreIcons';
import { ArrowRightSmallIcon } from './PlayLogIcons';
import { tapTargetClass } from './sharedClasses';
import { sheetButtonBase, sheetFieldClass, sheetMainClass } from './formClasses';
import { playRowClass, playRowLabelClass, playRowValueClass, rowsBoxClass } from './playLogClasses';
import { usePlayLog } from '../context/usePlayLog';
import { useRememberedNames } from '../hooks/useRememberedNames';
import { localDay, PLAY_NAME_MAX, type LoggedPlayer } from '../utils/playQueue';
import { namesToRemember } from '../utils/playerNames';
import { playDay, winnersFirst, type ShownPlay } from '../utils/playLog';
import type { PlayGame } from '../utils/playGames';

/** The most players a play takes (api/_db/validation.ts's PLAY_PLAYERS_MAX). */
const PLAYERS_MAX = 20;

/** The biggest total the log takes, either way (api/_db/validation.ts's playPlayerRow). */
const SCORE_MAX = 1_000_000;

/** What an empty seat stands for. */
const seatName = (i: number) => `Player ${i + 1}`;

/** A name as the log takes it: no control characters, no spaces at the ends, cut to its longest. */
const logName = (name: string) =>
  name
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, PLAY_NAME_MAX)
    .trim();

/** A seat as the sheet edits it: a name as typed, a total or none, and whether they won. */
type Seat = LoggedPlayer;

interface Props {
  game: PlayGame;
  /** The play to edit (a row of the log page): its date, players and scores, with Delete. A new play without it. */
  play?: ShownPlay;
  /** Told the play's id once Save or Delete has queued it, for the log page to say if it doesn't go. */
  onQueued?: (id: string) => void;
  onClose: () => void;
}

const crown = <ScoreIcon kind="winner" className="size-3.5 fill-current text-crown" />;

/** A row that opens a sheet: its label, what it holds, and an arrow. */
function Row({ label, value, onClick }: { label: string; value: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className={playRowClass} aria-haspopup="dialog" onClick={onClick}>
      <span className={playRowLabelClass}>{label}</span>
      <span className={playRowValueClass}>{value}</span>
      <ArrowRightSmallIcon />
    </button>
  );
}

/** A total as a box shows it: none is empty. */
const scoreText = (score: number | null) => (score === null ? '' : String(score));

/** A box's text as a total, its thousands' commas and spaces aside: empty, or anything that isn't a number, is none. */
function scoreOf(text: string): number | null {
  const bare = text.replace(/[,\s]/g, '');
  const n = Number(bare);
  return bare === '' || !Number.isFinite(n) ? null : n;
}

/**
 * Logging a play by hand (#627), or editing one from the log page: the
 * game's art and name, then rows that open sheets (Date opens the phone's
 * own date picker, Players the name boxes with the names this phone
 * remembers, #626, Winner a tick for each player, and Scores, on a play that
 * has them, a total for each), and Save. Edit play has Delete play too, asked
 * first. Nothing is sent from here: Save and Delete go to the play log's
 * queue (context/PlayLogContext.tsx), which sends them when it can, so a
 * play logged at a table with no signal is kept.
 *
 * A blank name box is left out of the play, and the play needs a player and
 * a winner before it saves. The players' names are text on the page, never
 * an aria-label, so none reaches Sentry's breadcrumbs (#354).
 */
export default function LogPlaySheet({ game, play, onQueued, onClose }: Props) {
  const log = usePlayLog();
  const remembered = useRememberedNames();
  const { ask, dialog } = useConfirm();
  const uid = useId();
  const [today] = useState(() => localDay(new Date()));
  const [playedOn, setPlayedOn] = useState(play?.playedOn ?? today);
  const [seats, setSeats] = useState<Seat[]>(
    () => play?.players.map((p) => ({ ...p })) ?? [0, 1].map(() => ({ name: '', score: null, won: false })),
  );
  const [open, setOpen] = useState<'players' | 'winner' | 'scores' | null>(null);

  const named = seats.filter((s) => logName(s.name) !== '');
  const shown = winnersFirst(named);
  const winners = named.filter((s) => s.won);
  const scored = seats.some((s) => s.score !== null);
  const outOfRange = named.some((s) => Math.abs(s.score ?? 0) > SCORE_MAX);
  let missing = '';
  if (!named.length) missing = 'Add who played to save the play';
  else if (!winners.length) missing = 'Pick who won to save the play';
  else if (outOfRange) missing = 'A score is at most a million either way';
  const change = (i: number, seat: Partial<Seat>) =>
    setSeats((was) => was.map((s, at) => (at === i ? { ...s, ...seat } : s)));

  const save = () => {
    const players = named.map((s) => ({ name: logName(s.name), score: s.score, won: s.won }));
    const saved = { id: play?.id ?? crypto.randomUUID(), gameId: game.gameId, part: game.part, playedOn, players };
    if (play) log.edit(saved);
    else log.log(saved);
    // A pad's play may hold its seat names ("Player 2"), which are never offered (#626).
    remembered.remember(
      namesToRemember(
        players.map((p) => p.name),
        seatName,
      ),
    );
    onQueued?.(saved.id);
    onClose();
  };

  const none = <span className="text-text3">None yet</span>;
  return (
    <>
      <SheetFrame
        title={play ? 'Edit play' : 'Log a play'}
        label={`${play ? 'Edit a play of' : 'Log a play of'} ${game.name}`}
        onClose={onClose}
        footer={
          <div className={`grid gap-3 ${play ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {play && (
              <button
                type="button"
                className={`${sheetButtonBase} border-danger-border bg-danger-bg text-danger-fg`}
                aria-haspopup="dialog"
                onClick={() =>
                  ask({
                    title: 'Delete this play?',
                    body: `It goes from the log of ${game.name}.`,
                    yes: 'Delete play',
                    danger: true,
                    run: () => {
                      log.remove(play.id);
                      onQueued?.(play.id);
                      onClose();
                    },
                  })
                }
              >
                Delete play
              </button>
            )}
            <button type="button" className={sheetMainClass} disabled={missing !== ''} onClick={save}>
              Save
            </button>
          </div>
        }
      >
        <div className="mt-2 flex items-center gap-4">
          <div className="size-28 flex-none overflow-hidden rounded-xl border border-border bg-art-matte">
            {game.img && <img className="size-full object-contain filter-(--art-dim)" src={game.img} alt="" />}
          </div>
          <p className="min-w-0 text-[22px] leading-[1.2] font-bold text-dark">{game.name}</p>
        </div>
        <div className={`${rowsBoxClass} flex-none`}>
          <label
            className={`${playRowClass} relative focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-blue`}
          >
            <span className={playRowLabelClass}>Date</span>
            <span className={playRowValueClass}>{playDay(playedOn, today)}</span>
            <ArrowRightSmallIcon />
            <input
              type="date"
              className="absolute inset-0 size-full cursor-pointer opacity-0"
              value={playedOn}
              max={today}
              required
              // Safari doesn't always open its picker for a tap on an invisible date input: ask for it.
              onClick={(e) => e.currentTarget.showPicker?.()}
              // Cleared (a desktop date box's own clear), the play keeps its day.
              onChange={(e) => e.target.value && setPlayedOn(e.target.value)}
            />
          </label>
          <Row
            label="Players"
            value={shown.length ? shown.map((s) => logName(s.name)).join(', ') : none}
            onClick={() => setOpen('players')}
          />
          <Row
            label="Winner"
            value={
              winners.length
                ? winners.map((s, i) => (
                    <span key={i} className="inline-flex items-center gap-1">
                      {crown}
                      {logName(s.name)}
                      {i < winners.length - 1 && ','}
                    </span>
                  ))
                : none
            }
            onClick={() => setOpen('winner')}
          />
          {scored && (
            <Row
              label="Scores"
              value={shown.map((s) => `${logName(s.name)} ${scoreText(s.score) || '–'}`).join(' · ')}
              onClick={() => setOpen('scores')}
            />
          )}
        </div>
        {missing && (
          <p className="text-[12px] text-text2" role="status">
            {missing}
          </p>
        )}
        {!play && (
          <Link
            to={`/plays?game=${encodeURIComponent(game.gameId)}`}
            className={`${tapTargetClass} self-center text-[14px] font-semibold text-blue`}
            onClick={onClose}
          >
            View this game’s plays
          </Link>
        )}
      </SheetFrame>

      {open === 'players' && (
        <PickerSheet title="Players" onClose={() => setOpen(null)}>
          <PlayerNames
            stacked
            names={seats.map((s) => s.name)}
            placeholder={seatName}
            remembered={remembered}
            onRename={(i, name) => change(i, { name })}
            onRemove={seats.length > 1 ? (i) => setSeats((was) => was.filter((_, at) => at !== i)) : undefined}
            onAdd={
              seats.length < PLAYERS_MAX
                ? () => setSeats((was) => [...was, { name: '', score: null, won: false }])
                : undefined
            }
          />
        </PickerSheet>
      )}
      {open === 'winner' && (
        <PickerSheet title="Winner" onClose={() => setOpen(null)}>
          {named.length === 0 ? (
            <p className="py-4 text-center text-[14px] text-text2">Add who played first</p>
          ) : (
            <fieldset className={rowsBoxClass}>
              <legend className="sr-only">Who won</legend>
              {seats.map(
                (s, i) =>
                  logName(s.name) && (
                    <label key={i} className={playRowClass}>
                      <input
                        type="checkbox"
                        className="size-4.5 flex-none accent-blue-fill"
                        checked={s.won}
                        onChange={(e) => change(i, { won: e.target.checked })}
                      />
                      <span className="min-w-0 flex-1 text-[14px] text-text">{logName(s.name)}</span>
                      {s.won && crown}
                    </label>
                  ),
              )}
            </fieldset>
          )}
        </PickerSheet>
      )}
      {open === 'scores' && (
        <PickerSheet title="Scores" onClose={() => setOpen(null)}>
          <div className="flex flex-col gap-3">
            {seats.map(
              (s, i) =>
                logName(s.name) && (
                  <div key={i} className="flex items-center gap-3">
                    <label
                      className="min-w-0 flex-1 text-[14px] wrap-break-word text-text"
                      htmlFor={`${uid}-score${i}`}
                    >
                      {logName(s.name)}
                    </label>
                    <input
                      id={`${uid}-score${i}`}
                      className={`${sheetFieldClass} w-28 rounded-xl text-right tabular-nums`}
                      // The text keyboard: a minus, which a number pad lacks (ScoreInput's `negative`).
                      type="text"
                      defaultValue={scoreText(s.score)}
                      onChange={(e) => change(i, { score: scoreOf(e.target.value) })}
                    />
                  </div>
                ),
            )}
          </div>
        </PickerSheet>
      )}
      {dialog}
    </>
  );
}
