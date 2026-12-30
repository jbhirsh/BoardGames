import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { getDisplayName, setDisplayName } from '../client/displayName';
import { useIsPhone } from '../hooks/useIsPhone';
import { useGames } from '../context/useGames';
import { usePoll } from '../hooks/usePoll';
import { allBallots, leaders, orderKeys, pollEntries, votersByKey, type PollEntry } from '../utils/poll';
import AddGameSheet from './AddGameSheet';
import { PlusIcon } from './Icons';
import { LoadingRows } from './LoadingList';
import Notice from './Notice';
import PollAddedCard from './PollAddedCard';
import PollGameCard from './PollGameCard';
import PollGameRow from './PollGameRow';
import VoterNameSheet from './VoterNameSheet';
import {
  cardGridClass,
  openLinesClass,
  pageDescClass,
  pageHeaderClass,
  pageTitleClass,
  tapTargetClass,
} from './sharedClasses';

/** Who has voted, when the poll closes, whose name this phone votes as, and the leader on a wide screen. */
function PollMeta({
  poll,
  voted,
  name,
  lead,
  onRename,
}: {
  poll: { closesAt: number | string };
  voted: number;
  name: string | undefined;
  lead: ReturnType<typeof leaders>;
  onRename: () => void;
}) {
  return (
    <p className="mt-3.25 flex flex-wrap items-center justify-center gap-x-2 text-[12px] text-text2 sm:justify-start">
      <span>{voted} voted</span>
      <span aria-hidden="true">·</span>
      <span>Closes {new Date(poll.closesAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
      {name !== undefined && (
        <>
          <span aria-hidden="true">·</span>
          <span>
            Voting as{' '}
            <button
              type="button"
              className={`cursor-pointer font-semibold text-blue ${tapTargetClass}`}
              aria-label={`Voting as ${name}. Change name`}
              data-lint-input
              onClick={onRename}
            >
              {name}
            </button>
          </span>
        </>
      )}
      {voted > 0 && (
        <>
          <span aria-hidden="true" className="max-sm:hidden">
            ·
          </span>
          <span className="text-award-fg max-sm:hidden">
            🏆 <b className="font-semibold text-dark">{lead.names.join(' · ')}</b>{' '}
            {lead.names.length > 1 ? 'tied with' : 'leads with'} {lead.votes} {lead.votes === 1 ? 'vote' : 'votes'}
          </span>
        </>
      )}
    </p>
  );
}

/** The games to tick: rows on a phone, else cards. */
function PollGames({
  shown,
  voters,
  picks,
  isPhone,
  onTick,
}: {
  shown: readonly PollEntry[];
  voters: ReadonlyMap<string, string[]>;
  picks: readonly string[] | undefined;
  isPhone: boolean;
  onTick: (key: string) => void;
}) {
  return isPhone ? (
    <ul className={openLinesClass}>
      {shown.map((entry) => (
        <PollGameRow
          key={entry.key}
          entry={entry}
          voters={voters.get(entry.key) ?? []}
          ticked={picks?.includes(entry.key) ?? false}
          onTick={() => onTick(entry.key)}
        />
      ))}
    </ul>
  ) : (
    <div className={`games-grid ${cardGridClass}`}>
      {shown.map((entry) =>
        entry.game ? (
          <PollGameCard
            key={entry.key}
            game={entry.game}
            entry={entry}
            voters={voters.get(entry.key) ?? []}
            ticked={picks?.includes(entry.key) ?? false}
            onTick={() => onTick(entry.key)}
          />
        ) : (
          <PollAddedCard
            key={entry.key}
            entry={entry}
            voters={voters.get(entry.key) ?? []}
            ticked={picks?.includes(entry.key) ?? false}
            onTick={() => onTick(entry.key)}
          />
        ),
      )}
    </div>
  );
}

/** What didn't load or save, each with its way to try again. */
function PollNotices({
  unloaded,
  message,
  tickLost,
  gamesLost,
  onReloadPoll,
  onRetry,
  onReloadGames,
}: {
  unloaded: 'offline' | 'error' | undefined;
  message: string | null | undefined;
  tickLost: boolean;
  gamesLost: boolean;
  onReloadPoll: () => void;
  onRetry: () => void;
  onReloadGames: () => void;
}) {
  return (
    <>
      {unloaded && (
        <Notice
          tone={unloaded === 'offline' ? 'warning' : 'error'}
          action={{ label: 'Try again', onClick: onReloadPoll }}
        >
          {unloaded === 'offline'
            ? "You're offline. Open the link again once you're back."
            : (message ?? 'The poll did not load.')}
        </Notice>
      )}
      {tickLost && (
        <Notice tone="error" action={{ label: 'Try again', onClick: onRetry }}>
          {message ? `That tick didn't save, so it was undone. ${message}` : "That tick didn't save, so it was undone."}
        </Notice>
      )}
      {gamesLost && (
        <Notice tone="error" action={{ label: 'Try again', onClick: onReloadGames }}>
          The games didn't load. Check your connection and try again.
        </Notice>
      )}
    </>
  );
}

/**
 * A game night poll (#291), /poll/:id: cards to tick, voters and leader. First
 * tick asks a first name. The id is the capability: no indexing or referrer.
 * Waits for games; reports closed, wrong, offline or failing.
 */
export default function PollPage() {
  const { id = '' } = useParams();
  const games = useGames();
  const { collection, reload } = games;
  // A saved copy waits too: the cards are ordered once, and a game added since would be missed.
  const collectionStatus = games.stale ? 'loading' : games.collectionStatus;
  const { poll, status, message, mine, failed, toggle, rename, retry, addGame, reload: reloadPoll } = usePoll(id);
  const [asking, setAsking] = useState<{ key: string } | 'change' | null>(null);
  const [adding, setAdding] = useState(false);
  const isPhone = useIsPhone();

  const entries = useMemo(() => (poll ? pollEntries(poll, collection) : []), [poll, collection]);
  const ballots = poll ? allBallots(poll, mine) : [];
  const voters = votersByKey(ballots);
  // Sorted once, when the page first has its games, so a tick never moves a card.
  const [order, setOrder] = useState<string[] | null>(null);
  if (order === null && poll && collectionStatus === 'loaded') setOrder(orderKeys(entries, voters));
  const position = new Map(order?.map((key, i) => [key, i]));
  const shown = [...entries].sort((a, b) => (position.get(a.key) ?? 9999) - (position.get(b.key) ?? 9999));
  const lead = leaders(entries, voters);

  const tick = (key: string) => {
    if (mine) toggle(key);
    else setAsking({ key });
  };

  if (status === 'closed') {
    return (
      <>
        <title>Poll closed · The Game Room</title>
        <meta name="robots" content="noindex" />
        <meta name="referrer" content="no-referrer" />
        <header className={pageHeaderClass}>
          <h1 className={pageTitleClass}>This poll has closed, or the link is wrong</h1>
          <p className={pageDescClass}>A poll closes 7 days after it's made. Ask for a new link.</p>
        </header>
      </>
    );
  }

  return (
    <>
      <title>{`${poll?.title ?? 'Game night'} · The Game Room`}</title>
      <meta name="robots" content="noindex" />
      <meta name="referrer" content="no-referrer" />
      <div className="flex flex-col gap-5 pb-8">
        <header className="-mt-2 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <h1 className={`${pageTitleClass} mb-0!`}>{poll?.title ?? 'Game night'}</h1>
            {poll && collectionStatus === 'loaded' && (
              <button
                type="button"
                className={`inline-flex h-8 flex-none cursor-pointer items-center gap-1 rounded-full bg-blue-bg px-3 text-[14px] font-semibold text-blue ${tapTargetClass}`}
                onClick={() => setAdding(true)}
              >
                <PlusIcon /> Add a game
              </button>
            )}
          </div>
          {poll && (
            <PollMeta
              poll={poll}
              voted={ballots.length}
              name={mine?.name}
              lead={lead}
              onRename={() => setAsking('change')}
            />
          )}
        </header>

        <PollNotices
          unloaded={!poll && (status === 'offline' || status === 'error') ? status : undefined}
          message={message}
          tickLost={failed}
          gamesLost={collectionStatus === 'failed'}
          onReloadPoll={() => void reloadPoll()}
          onRetry={retry}
          onReloadGames={reload}
        />

        {(status === 'loading' || (poll && collectionStatus === 'loading')) && <LoadingRows label="Loading the poll" />}

        {poll && collectionStatus === 'loaded' && (
          <>
            {ballots.length === 0 ? (
              <div className="flex min-h-11 items-center justify-center rounded-panel border border-border bg-surface2 px-4 pt-1.5 pb-2.5 text-center text-[14px] leading-normal text-text2">
                No votes yet. Tick a game to vote first.
              </div>
            ) : (
              <div
                className="flex min-h-11 flex-wrap items-center justify-center gap-x-2 rounded-panel border border-gold/40 bg-gold/12 px-4 py-2 text-[14px] text-award-fg sm:hidden"
                role="status"
              >
                <span aria-hidden="true">🏆</span>
                <span>
                  <b className="font-semibold text-dark">{lead.names.join(' · ')}</b>{' '}
                  {lead.names.length > 1 ? 'tied with' : 'leads with'} {lead.votes}{' '}
                  {lead.votes === 1 ? 'vote' : 'votes'}
                </span>
              </div>
            )}
            <PollGames shown={shown} voters={voters} picks={mine?.picks} isPhone={isPhone} onTick={tick} />
          </>
        )}
      </div>

      {asking && (
        <VoterNameSheet
          initial={mine?.name ?? getDisplayName() ?? ''}
          action={asking === 'change' ? 'Save' : 'Vote'}
          onName={(name) => {
            setDisplayName(name);
            if (asking === 'change') rename(name);
            else toggle(asking.key, name);
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {adding && (
        <AddGameSheet
          name={mine?.name ?? getDisplayName() ?? ''}
          onAdd={async (bggId, name) => {
            setDisplayName(name);
            return addGame(bggId, name);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
