import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { getDisplayName, setDisplayName } from '../client/displayName';
import { useIsPhone } from '../hooks/useIsPhone';
import { useGames } from '../context/useGames';
import { usePoll } from '../hooks/usePoll';
import { allBallots, leaders, orderKeys, pollEntries, votersByKey } from '../utils/poll';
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

/**
 * A game night poll (#291), at /poll/:id: the games the owner picked and any a
 * friend added, each a card (PollGameCard) to tick, who ticked what, and the
 * leader. Anyone with the link may tick any number: the first tick asks for a
 * first name. The poll's id is its capability, so the page asks not to be
 * indexed and sends no referrer. It waits for the games query (GamesContext),
 * since the games' names and art are the collection's, and says so when the
 * poll is closed, the link wrong, the phone offline or the API failing.
 */
export default function PollPage() {
  const { id = '' } = useParams();
  const { collection, collectionStatus, reload } = useGames();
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
            <p className="mt-3.25 flex flex-wrap items-center justify-center gap-x-2 text-[12px] text-text2 sm:justify-start">
              <span>{ballots.length} voted</span>
              <span aria-hidden="true">·</span>
              <span>
                Closes {new Date(poll.closesAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
              {mine && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Voting as{' '}
                    <button
                      type="button"
                      className={`cursor-pointer font-semibold text-blue ${tapTargetClass}`}
                      aria-label={`Voting as ${mine.name}. Change name`}
                      data-lint-input
                      onClick={() => setAsking('change')}
                    >
                      {mine.name}
                    </button>
                  </span>
                </>
              )}
              {ballots.length > 0 && (
                <>
                  <span aria-hidden="true" className="max-sm:hidden">
                    ·
                  </span>
                  <span className="text-award-fg max-sm:hidden">
                    🏆 <b className="font-semibold text-dark">{lead.names.join(' · ')}</b>{' '}
                    {lead.names.length > 1 ? 'tied with' : 'leads with'} {lead.votes}{' '}
                    {lead.votes === 1 ? 'vote' : 'votes'}
                  </span>
                </>
              )}
            </p>
          )}
        </header>

        {(status === 'offline' || status === 'error') && !poll && (
          <Notice
            tone={status === 'offline' ? 'warning' : 'error'}
            action={{ label: 'Try again', onClick: () => void reloadPoll() }}
          >
            {status === 'offline'
              ? "You're offline. Open the link again once you're back."
              : (message ?? 'The poll did not load.')}
          </Notice>
        )}
        {failed && (
          <Notice tone="error" action={{ label: 'Try again', onClick: retry }}>
            {message
              ? `That tick didn't save, so it was undone. ${message}`
              : "That tick didn't save, so it was undone."}
          </Notice>
        )}
        {collectionStatus === 'failed' && (
          <Notice tone="error" action={{ label: 'Try again', onClick: reload }}>
            The games didn't load. Check your connection and try again.
          </Notice>
        )}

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
            {isPhone ? (
              <ul className={openLinesClass}>
                {shown.map((entry) => (
                  <PollGameRow
                    key={entry.key}
                    entry={entry}
                    voters={voters.get(entry.key) ?? []}
                    ticked={mine?.picks.includes(entry.key) ?? false}
                    onTick={() => tick(entry.key)}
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
                      ticked={mine?.picks.includes(entry.key) ?? false}
                      onTick={() => tick(entry.key)}
                    />
                  ) : (
                    <PollAddedCard
                      key={entry.key}
                      entry={entry}
                      voters={voters.get(entry.key) ?? []}
                      ticked={mine?.picks.includes(entry.key) ?? false}
                      onTick={() => tick(entry.key)}
                    />
                  ),
                )}
              </div>
            )}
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
