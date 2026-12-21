import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePlayLog } from '../context/usePlayLog';
import { loadPlays } from '../client/playsApi';
import { byMonth, playDay, playsCount, winnersFirst, withPending, type ShownPlay } from '../utils/playLog';
import { playGameOf, playGames, type PlayGame } from '../utils/playGames';
import { idOf, localDay, waitingFor, type QueueItem } from '../utils/playQueue';
import type { PlayStatus } from '../context/playLogValue';
import LogPlayFlow from './LogPlayFlow';
import LogPlaySheet from './LogPlaySheet';
import NotFoundPage from './NotFoundPage';
import Notice, { type NoticeTone } from './Notice';
import RouteFallback from './RouteFallback';
import { ScoreIcon } from './ScoreIcons';
import { ArrowRightSmallIcon, CalendarLineIcon } from './PlayLogIcons';
import { ClockIcon, PlusIcon } from './Icons';
import { linesClass, tapTargetClass } from './sharedClasses';
import { playCaptionClass } from './playLogClasses';

/** What the page has open over it: Log a play (for one of `games`), or a play's sheet. */
type Open = { kind: 'log'; games: readonly PlayGame[] } | { kind: 'edit'; game: PlayGame; play: ShownPlay };

/** The server's plays as one answer brought them, and the queue as it stood when that answer was asked for. */
interface Answer {
  plays: ShownPlay[];
  pending: readonly QueueItem[];
}

/**
 * What the page says of the plays it can't show as saved: one this visit
 * queued that the server never took, else the most pressing of those still
 * waiting (a lapsed session, a send that failed, the phone offline).
 */
function queueNote(waiting: (PlayStatus | undefined)[], lost: (PlayStatus | undefined)[]) {
  const count = waiting.length === 1 ? 'A play waits' : `${waiting.length} plays wait`;
  if (lost.includes('dropped'))
    return { tone: 'error', text: "A play wasn't saved, as its game has left the collection" };
  if (lost.includes('refused')) return { tone: 'error', text: "A play wasn't saved: the log can't take it" };
  if (waiting.includes('signin'))
    return { tone: 'warning', text: `${count} on this phone: sign in again to send`, act: 'signin' };
  if (waiting.includes('failed'))
    return { tone: 'error', text: `${count} on this phone: sending didn't work`, act: 'retry' };
  if (waiting.includes('queued')) return { tone: 'info', text: `${count} on this phone, to send once it's online` };
  return null;
}

const logButtonClass = `ml-auto inline-flex h-8 flex-none cursor-pointer items-center gap-2 rounded-full border border-border2 bg-transparent px-3.5 text-[14px] text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg3 [&_svg]:size-4 ${tapTargetClass}`;

const chipClass = `inline-flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-full border border-blue/30 bg-blue-bg px-3 text-[14px] text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-blue-bg2 ${tapTargetClass}`;

/**
 * The log's months: a box of lines on a phone, and on a wider screen a grid of
 * tiles, four across where there is room (the owner's pick, #645).
 */
const tilesClass =
  'sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent sm:shadow-none xl:grid-cols-4';

/** A play: a line under the one before on a phone, a tile of its own on a wider screen. */
const tileClass =
  'border-border sm:overflow-hidden sm:rounded-xl sm:border sm:bg-surface sm:shadow-(--shadow-sm) [&+&]:border-t';

/** A play's button: game and players, then the day, across a line, or down a tile with the day at its foot. */
const playButtonClass =
  'flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue sm:h-full sm:flex-col sm:items-stretch sm:gap-2 sm:p-3 can-hover:hover:bg-bg2';

/** A play's players, winners first and crowned, each with their total when it has one. */
function Players({ play }: { play: ShownPlay }) {
  const players = winnersFirst(play.players);
  return (
    <span className="mt-1 block text-[12px] leading-[1.35] text-text3">
      {players.map((p, i) => (
        <span key={i}>
          {p.won ? (
            <span className="whitespace-nowrap text-text">
              <ScoreIcon kind="winner" className="mr-0.5 inline-block size-3 fill-current align-[-1px] text-crown" />
              {p.name}
              {p.score !== null && ` ${p.score}`}
            </span>
          ) : (
            <>
              {p.name}
              {p.score !== null && ` ${p.score}`}
            </>
          )}
          {i < players.length - 1 && ', '}
        </span>
      ))}
    </span>
  );
}

/**
 * The owner's play log (#627), at /plays: every play, newest first, by
 * month, each with its game, its players' totals (the winners first,
 * crowned) and its day, and a tap opens it to edit or delete
 * (LogPlaySheet). Log a play asks which game, then opens the sheet. A
 * game's Log a play sheet opens it on that game's plays (`?game=`), with a chip that
 * clears to every game's. What this phone hasn't sent yet shows as if it
 * had (utils/playLog.ts), and the list is asked for again each time the
 * queue moves, so a play shows once the server has it.
 *
 * The owner's alone: anyone else gets the not-found page, and the server
 * answers the plays to her session only.
 */
export default function PlaysPage() {
  const { admin, loaded } = useAuth();
  const { collection } = useGames();
  const log = usePlayLog();
  const [params, setParams] = useSearchParams();
  const gameId = params.get('game');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const navigate = useNavigate();
  // The plays this visit saved, edited or deleted, to say so if one never reaches the log.
  const [queued, setQueued] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  // A fresh object at each Try again, which the list's effect asks again for.
  const [asks, setAsks] = useState({});
  const [open, setOpen] = useState<Open | null>(null);
  const [today] = useState(() => localDay(new Date()));

  // Asked again as the queue moves (a save, edit or delete has gone), and at Try again.
  const { pending } = log;
  useEffect(() => {
    if (!admin) return;
    const abort = new AbortController();
    void loadPlays(abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) {
        setAnswer({ plays: result.data, pending });
        setError(null);
      } else setError(result.error);
    });
    return () => abort.abort();
  }, [admin, pending, asks]);

  // Laid over the answer: what was waiting when it was asked for, which it may not hold (an item sent since
  // stays shown until the next answer brings it, rather than blinking out), then what is still to send.
  const all = useMemo(
    () => withPending(answer?.plays ?? [], [...(answer?.pending ?? []), ...pending]),
    [answer, pending],
  );
  const games = playGames(collection);

  if (!loaded) return <RouteFallback title="Plays" desc="" art={false} />;
  if (!admin) return <NotFoundPage />;

  const filtered = gameId ? all.filter((p) => p.gameId === gameId) : all;
  const months = byMonth(filtered, today);
  const filterGame = gameId ? playGameOf(collection, gameId, '') : null;
  const remember = (id: string) => setQueued((was) => [...was, id]);
  const gameOf = (play: ShownPlay) => playGameOf(collection, play.gameId, play.part);
  const empty = answer !== null && filtered.length === 0;
  const note = queueNote(
    pending.map((item) => log.status(idOf(item))),
    queued.map((id) => log.status(id)),
  );
  const logGames = filterGame ? games.filter((g) => g.gameId === filterGame.gameId) : games;

  return (
    <>
      <title>Plays · The Game Room</title>
      <div className="my-4 flex items-center gap-3">
        <h1 className="text-[22px] leading-[1.2] font-bold text-dark sm:text-[30px]">Plays</h1>
        {filtered.length > 0 && <span className={playCaptionClass}>{playsCount(filtered.length)}</span>}
        <button
          type="button"
          className={logButtonClass}
          aria-haspopup="dialog"
          // One game's plays log that game (or a game inside it, for a box of games); every game's asks which.
          onClick={() => setOpen({ kind: 'log', games: logGames.length ? logGames : games })}
        >
          <PlusIcon />
          Log a play
        </button>
      </div>
      {filterGame && (
        <button
          type="button"
          className={`${chipClass} mb-2`}
          aria-label={`Showing ${filterGame.name}'s plays: show every game's`}
          onClick={() => setParams({}, { replace: true })}
        >
          {filterGame.name}
          <svg className="size-3" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      )}
      {note && (
        <Notice
          tone={note.tone as NoticeTone}
          className="mb-4"
          action={
            note.act === 'signin'
              ? { label: 'Sign in', onClick: () => void navigate('/sign-in') }
              : note.act === 'retry'
                ? { label: 'Try again', onClick: log.retry }
                : undefined
          }
        >
          {note.text}
        </Notice>
      )}
      {error && (
        <Notice tone="error" className="mb-4" action={{ label: 'Try again', onClick: () => setAsks({}) }}>
          {error}
        </Notice>
      )}
      {empty && (
        <div className="mt-12 flex flex-col items-center gap-3 text-text3">
          <CalendarLineIcon className="size-10" />
          <p className="text-[16px] text-text2">{filterGame ? `No plays of ${filterGame.name} yet` : 'No plays yet'}</p>
        </div>
      )}
      {months.map((month) => (
        <section key={month.key} aria-labelledby={`plays-${month.key}`}>
          <h2 id={`plays-${month.key}`} className={`mt-4 mb-2 ${playCaptionClass}`}>
            {month.label}
          </h2>
          <ul className={`${linesClass} ${tilesClass}`}>
            {month.plays.map((play) => {
              const game = gameOf(play);
              return (
                <li key={play.id} className={tileClass}>
                  <button
                    type="button"
                    className={playButtonClass}
                    aria-haspopup="dialog"
                    onClick={() => setOpen({ kind: 'edit', game, play })}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] leading-tight font-bold text-dark">{game.name}</span>
                      <Players play={play} />
                    </span>
                    <span className="flex flex-none items-center gap-1 text-[14px] text-text2 tabular-nums">
                      {waitingFor(pending, play.id) && (
                        <>
                          <ClockIcon />
                          <span className="sr-only">Not sent yet,</span>
                        </>
                      )}
                      {playDay(play.playedOn, today)}
                    </span>
                    <ArrowRightSmallIcon className="size-4 text-text3 sm:hidden" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {open?.kind === 'log' && <LogPlayFlow games={open.games} onQueued={remember} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && (
        <LogPlaySheet game={open.game} play={open.play} onQueued={remember} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
