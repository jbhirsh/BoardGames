import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { getDisplayName, setDisplayName } from '../client/displayName';
import { useGames } from '../context/useGames';
import { useCopyLink } from '../hooks/useCopyLink';
import { usePoll } from '../hooks/usePoll';
import { allBallots, leaders, orderKeys, pollEntries, votersByKey } from '../utils/poll';
import AddGameSheet from './AddGameSheet';
import { ShareIcon } from './Icons';
import { LoadingRows } from './LoadingList';
import Notice from './Notice';
import PollGameCard from './PollGameCard';
import VoterNameSheet from './VoterNameSheet';
import { sheetQuietClass } from './formClasses';
import { pageDescClass, pageHeaderClass, pageTitleClass, tapTargetClass } from './sharedClasses';

const chipClass = 'inline-flex h-7 items-center rounded-full bg-surface2 px-3 text-[12px] font-medium text-text2';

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
  const { copied, copy } = useCopyLink();
  const [asking, setAsking] = useState<{ key: string } | 'change' | null>(null);
  const [adding, setAdding] = useState(false);

  const entries = useMemo(() => (poll ? pollEntries(poll, collection) : []), [poll, collection]);
  const ballots = poll ? allBallots(poll, mine) : [];
  const voters = votersByKey(ballots);
  // Sorted once, when the page first has its games, so a tick never moves a card.
  const [order, setOrder] = useState<string[] | null>(null);
  if (order === null && poll && collectionStatus === 'loaded') setOrder(orderKeys(entries, voters));
  const position = new Map((order ?? []).map((key, i) => [key, i]));
  const shown = [...entries].sort((a, b) => (position.get(a.key) ?? 9999) - (position.get(b.key) ?? 9999));
  const lead = leaders(entries, voters);
  const link = `${window.location.origin}/poll/${id}`;

  const tick = (key: string) => {
    if (mine) toggle(key);
    else setAsking({ key });
  };
  const nameFor = asking && asking !== 'change' ? entries.find((e) => e.key === asking.key)?.name : undefined;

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
      <main className="flex flex-col gap-5 pb-8">
        <header className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <h1 className={`${pageTitleClass} mb-0!`}>{poll?.title ?? 'Game night'}</h1>
            {poll && collectionStatus === 'loaded' && (
              <button
                type="button"
                className={`${sheetQuietClass} flex h-8! w-auto! flex-none items-center gap-1.5 px-3 ${tapTargetClass}`}
                onClick={() => void copy(link)}
              >
                <ShareIcon /> {copied ? 'Link copied' : 'Copy link'}
              </button>
            )}
          </div>
          {poll && (
            <div className="flex flex-wrap items-center gap-2">
              <span className={chipClass}>{ballots.length} voted</span>
              <span className={chipClass}>
                Closes {new Date(poll.closesAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
              {mine && (
                <span className={`${chipClass} bg-blue-bg text-blue`}>
                  Voting as {mine.name} ·&nbsp;
                  <button type="button" className="cursor-pointer underline" onClick={() => setAsking('change')}>
                    Change
                  </button>
                </span>
              )}
              {collectionStatus === 'loaded' && (
                <button
                  type="button"
                  className={`${sheetQuietClass} ml-auto h-8! w-auto! flex-none px-3 ${tapTargetClass}`}
                  onClick={() => setAdding(true)}
                >
                  + Add a game
                </button>
              )}
            </div>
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
            {message && message !== ''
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
              <div className="rounded-panel border border-border bg-surface2 p-4 text-[13px] leading-normal text-text2">
                No votes yet — share the link, or tick a game to vote first.
              </div>
            ) : (
              <div
                className="flex items-center gap-3 rounded-panel border border-gold/40 bg-gold/12 px-4 py-3.5"
                role="status"
              >
                <span className="text-[22px] leading-none" aria-hidden="true">
                  🏆
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold tracking-[1.5px] text-award-fg uppercase">
                    {lead.names.length > 1 ? 'Tied for the lead' : 'Leading'}
                  </div>
                  <div className="font-display text-[16px] leading-tight font-bold text-dark">
                    {lead.names.join(' · ')}
                  </div>
                  <div className="text-[12px] text-award-fg">
                    {lead.votes} {lead.votes === 1 ? 'vote' : 'votes'}
                  </div>
                </div>
              </div>
            )}
            <p className="-mb-2 text-[13px] text-text2">Tick every game you'd play.</p>
            <ul className="divide-y divide-border overflow-hidden rounded-panel border border-border bg-surface shadow-(--shadow-sm)">
              {shown.map((entry) => (
                <PollGameCard
                  key={entry.key}
                  entry={entry}
                  voters={voters.get(entry.key) ?? []}
                  ticked={mine?.picks.includes(entry.key) ?? false}
                  onTick={() => tick(entry.key)}
                />
              ))}
            </ul>
            <p className="text-center text-[12.5px] text-text3 select-all">
              <span className="wrap-anywhere">{link.replace(/^https?:\/\//, '')}</span>
            </p>
          </>
        )}
      </main>

      {asking && (
        <VoterNameSheet
          initial={mine?.name ?? getDisplayName() ?? ''}
          subject={asking === 'change' ? 'Your name on this poll' : `Your first tick: ${nameFor ?? 'a game'}`}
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
