import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePlayLog } from '../context/usePlayLog';
import { usePlays } from '../hooks/usePlays';
import { byMonth, lostTogether, playDay, playsCount, winnersFirst, type ShownPlay } from '../utils/playLog';
import { playGameOf, playGames, type PlayGame } from '../utils/playGames';
import { localDay, waitingFor } from '../utils/playQueue';
import LogPlayFlow from './LogPlayFlow';
import LogPlaySheet from './LogPlaySheet';
import Notice from './Notice';
import PlayQueueNotice from './PlayQueueNotice';
import RouteFallback from './RouteFallback';
import { ScoreIcon } from './ScoreIcons';
import { ArrowRightSmallIcon, CalendarLineIcon, ShelvedIcon, PodiumIcon } from './PlayLogIcons';
import { ClockIcon, PlusIcon } from './Icons';
import { linesClass, tapTargetClass } from './sharedClasses';
import { playCaptionClass } from './playLogClasses';

/** What the page has open over it: Log a play (for one of `games`), or a play's sheet. */
type Open = { kind: 'log'; games: readonly PlayGame[] } | { kind: 'edit'; game: PlayGame; play: ShownPlay };

const chipClass = `inline-flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-full border border-blue/30 bg-blue-bg px-3 text-[14px] text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-blue-bg2 ${tapTargetClass}`;

/** Log a play, and the ways to what the log adds up to: the stats page, the dusty shelf. */
const moreClass =
  'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-[14px] font-semibold text-blue shadow-(--shadow-sm) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2';

/** The months: lines on phones, up to four tiles across wider (#645). */
const tilesClass =
  'sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent sm:shadow-none xl:grid-cols-4';

/** A play: a line under the one before on a phone, a tile of its own on a wider screen. */
const tileClass =
  'border-border sm:overflow-hidden sm:rounded-xl sm:border sm:bg-surface sm:shadow-(--shadow-sm) [&+&]:border-t';

/** A play's line: game, players, day. */
const playRowClass =
  'flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left sm:h-full sm:flex-col sm:items-stretch sm:gap-2 sm:p-3';

/** What makes the line the owner's button. */
const playButtonClass =
  'cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2';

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
      {lostTogether(play) && <span className="whitespace-nowrap text-text2"> · Lost</span>}
    </span>
  );
}

/**
 * History (#627), /plays: plays by month, winners first; `?game=` filters. Anyone reads it.
 * The owner alone logs, edits, sees unsent plays and has the shelf's link.
 */
export default function PlaysPage() {
  const { admin, loaded } = useAuth();
  const { collection } = useGames();
  const { pending } = usePlayLog();
  const [params, setParams] = useSearchParams();
  const gameId = params.get('game');
  const { plays: all, answered, error, retry } = usePlays(loaded);
  // The plays this visit saved, edited or deleted, to say so if one never reaches the log.
  const [queued, setQueued] = useState<readonly string[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [today] = useState(() => localDay(new Date()));

  const games = playGames(collection);

  if (!loaded) return <RouteFallback title="History" desc="" art={false} />;

  const filtered = gameId ? all.filter((p) => p.gameId === gameId) : all;
  const months = byMonth(filtered, today);
  const filterGame = gameId ? playGameOf(collection, gameId, '') : null;
  const remember = (id: string) => setQueued((was) => [...was, id]);
  const gameOf = (play: ShownPlay) => playGameOf(collection, play.gameId, play.part);
  const empty = answered && filtered.length === 0;
  const logGames = filterGame ? games.filter((g) => g.gameId === filterGame.gameId) : games;

  return (
    <>
      <title>History · The Game Room</title>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] leading-[1.2] font-bold text-dark sm:text-[30px]">History</h1>
        {filtered.length > 0 && <span className={playCaptionClass}>{playsCount(filtered.length)}</span>}
        {/* Phones: a second row under the title; wider, the top right corner beside Log a play. */}
        <nav
          aria-label="More from the log"
          className={`order-last grid w-full gap-2 sm:order-0 sm:ml-auto sm:w-max ${admin ? 'grid-cols-2' : ''}`}
        >
          <Link to="/stats" className={moreClass}>
            <PodiumIcon />
            Play stats
          </Link>
          {admin && (
            <Link to="/shelf" className={moreClass}>
              <ShelvedIcon />
              Dusty shelf
            </Link>
          )}
        </nav>
        {admin && (
          <button
            type="button"
            className={`${moreClass} ml-auto flex-none cursor-pointer sm:ml-0 [&_svg]:size-4`}
            aria-haspopup="dialog"
            // One game's view logs it (or inner games); all asks.
            onClick={() => setOpen({ kind: 'log', games: logGames.length ? logGames : games })}
          >
            <PlusIcon />
            Log a play
          </button>
        )}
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
      {admin && <PlayQueueNotice saved={queued} />}
      {error && (
        <Notice tone="error" className="mb-4" action={{ label: 'Try again', onClick: retry }}>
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
              const line = (
                <>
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
                </>
              );
              return (
                <li key={play.id} className={tileClass}>
                  {admin ? (
                    <button
                      type="button"
                      className={`${playRowClass} ${playButtonClass}`}
                      aria-haspopup="dialog"
                      onClick={() => setOpen({ kind: 'edit', game, play })}
                    >
                      {line}
                      <ArrowRightSmallIcon className="size-4 text-text3 sm:hidden" />
                    </button>
                  ) : (
                    <div className={playRowClass}>{line}</div>
                  )}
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
