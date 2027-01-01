import { useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { getDisplayName, setDisplayName } from '../client/displayName';
import { useIsPhone } from '../hooks/useIsPhone';
import { useGames } from '../context/useGames';
import type { Game } from '../data/types';
import { useStickyOffset } from '../hooks/useStickyOffset';
import Hero from './Hero';
import FilterBar from './FilterBar/FilterBar';
import ActiveTags from './ActiveTags';
import { usePoll } from '../hooks/usePoll';
import PollViewProvider from '../context/PollViewProvider';
import type { PollVoteFor } from '../context/pollContext';
import { allBallots, leaders, orderKeys, pollEntries, pollGame, pollSlug, votersByKey } from '../utils/poll';
import AddGameSheet from './AddGameSheet';
import { PlusIcon } from './Icons';
import { LoadingRows } from './LoadingList';
import Notice from './Notice';
import GameCollection from './GameCollection';
import PollVote from './PollVote';
import RandomPicker from './RandomPicker';
import VoterNameSheet from './VoterNameSheet';
import {
  pageDescClass,
  pageHeaderClass,
  pageTitleClass,
  sectionTitleClass,
  phoneActionClass,
  pickButtonClass,
  tapTargetClass,
} from './sharedClasses';

/** The home page's sticky filter bar and its tags; measured, so the table's head sits under it. */
function PollFilterBar({ isPhone }: { isPhone: boolean }) {
  const stickyRef = useRef<HTMLDivElement>(null);
  useStickyOffset(stickyRef);
  return (
    <>
      <div className="sticky-header sticky top-[env(safe-area-inset-top,0px)] z-200" ref={stickyRef} data-sticky-header>
        <FilterBar />
        {!isPhone && <ActiveTags />}
      </div>
      {isPhone && <ActiveTags />}
    </>
  );
}

/** No covers until the poll says which. */
const NONE: readonly Game[] = [];
/** The home page's column. */
const columnClass = 'mx-auto w-full max-w-340 flex-1 px-gutter pt-3.5 pb-12 sm:pt-7';
const suggestClass = `inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-control bg-blue-bg px-3 text-[12px] font-semibold text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`;

/** Who has voted, when the poll closes, whose name this phone votes as, and the leader on a wide screen. */
function PollMeta({
  poll,
  voted,
  name,
  alias,
  lead,
  onRename,
}: {
  poll: { closesAt: number | string };
  voted: number;
  name: string | undefined;
  /** The character this phone's ballot shows as, while names are masked. */
  alias: string | null | undefined;
  lead: ReturnType<typeof leaders>;
  onRename: () => void;
}) {
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-2 text-[12px] text-text2 sm:justify-start">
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
              aria-label={`Voting as ${name || 'Anonymous'}. Change name`}
              data-lint-input
              onClick={onRename}
            >
              {name || 'Anonymous'}
            </button>
            {alias && `, shown as ${alias}`}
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

/** The leader, on a phone; wider screens have it in the meta line. */
function LeadBanner({ voted, lead }: { voted: number; lead: ReturnType<typeof leaders> }) {
  if (voted === 0) {
    return (
      <div className="flex min-h-11 items-center justify-center rounded-panel border border-border bg-surface2 px-4 pt-1.5 pb-2.5 text-center text-[14px] leading-normal text-text2">
        No votes yet. Tick a game to vote first.
      </div>
    );
  }
  return (
    <div
      className="flex min-h-11 flex-wrap items-center justify-center gap-x-2 rounded-panel border border-gold/40 bg-gold/12 px-4 py-2 text-[14px] text-award-fg sm:hidden"
      role="status"
    >
      <span aria-hidden="true">🏆</span>
      <span>
        <b className="font-semibold text-dark">{lead.names.join(' · ')}</b>{' '}
        {lead.names.length > 1 ? 'tied with' : 'leads with'} {lead.votes} {lead.votes === 1 ? 'vote' : 'votes'}
      </span>
    </div>
  );
}

/** A phone's thumb bar: Pick for us and Suggest a game, as the home page's holds its main action. */
function PollBar({ onSuggest }: { onSuggest: () => void }) {
  return (
    <nav
      className="sticky bottom-0 z-150 mt-auto flex justify-center gap-3 bg-bg pt-2 pb-[max(8px,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-[linear-gradient(to_bottom,transparent,var(--color-bg))] before:content-[''] supports-[-webkit-touch-callout:none]:pb-[max(0px,env(safe-area-inset-bottom)-8px)] [body:has(:is(input:not([type=checkbox],[type=radio]),textarea):focus)_&]:invisible"
      aria-label="Poll actions"
      data-phone-nav
    >
      <RandomPicker variant="bar" />
      <button type="button" className={`phone-action ${pickButtonClass} ${phoneActionClass}`} onClick={onSuggest}>
        <PlusIcon />
        Suggest a game
      </button>
    </nav>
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
 * A game night poll (#291), /poll/:id: the home page over its games, filters
 * locked, each with a tick. First tick asks a first name, which may be left blank. The id is the
 * capability: no indexing or referrer. Waits for games; reports closed or failing.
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
  // The hero's covers and equal votes keep the order of the votes when the page first has its games.
  const [order, setOrder] = useState<string[] | null>(null);
  if (order === null && poll && collectionStatus === 'loaded') setOrder(orderKeys(entries, voters));
  const cards = useMemo(() => {
    const position = new Map(order?.map((key, i) => [key, i]));
    return [...entries].sort((a, b) => (position.get(a.key) ?? 9999) - (position.get(b.key) ?? 9999)).map(pollGame);
  }, [entries, order]);
  const bySlug = new Map(entries.map((entry) => [entry.game?.slug ?? pollSlug(entry), entry]));
  // Kept between draws: the list is sorted by it.
  const counts = useMemo(() => {
    const byKey = votersByKey(poll ? allBallots(poll, mine) : []);
    return new Map(entries.map((entry) => [entry.game?.slug ?? pollSlug(entry), byKey.get(entry.key)?.length ?? 0]));
  }, [entries, poll, mine]);
  const lead = leaders(entries, voters);

  const tick = (key: string) => {
    if (mine) toggle(key);
    else setAsking({ key });
  };

  if (status === 'closed') {
    return (
      <div className="px-gutter pt-6">
        <title>Poll closed · The Game Room</title>
        <meta name="robots" content="noindex" />
        <meta name="referrer" content="no-referrer" />
        <header className={pageHeaderClass}>
          <h1 className={pageTitleClass}>This poll has closed, or the link is wrong</h1>
          <p className={pageDescClass}>A poll closes 7 days after it's made. Ask for a new link.</p>
        </header>
      </div>
    );
  }

  const title = poll?.title ?? 'Game night';
  const vote: PollVoteFor = (slug, wide) => {
    const entry = bySlug.get(slug);
    return (
      entry && (
        <PollVote
          name={entry.name}
          voters={voters.get(entry.key) ?? []}
          ticked={mine?.picks.includes(entry.key) ?? false}
          onTick={() => tick(entry.key)}
          wide={wide}
          beside={isPhone}
          masked={poll?.masked}
        />
      )
    );
  };
  const ready = poll && collectionStatus === 'loaded';
  const meta = poll && (
    <>
      <PollMeta
        poll={poll}
        voted={ballots.length}
        name={mine?.name}
        alias={mine && mine.picks.length > 0 ? mine.alias : null}
        lead={lead}
        onRename={() => setAsking('change')}
      />
      {poll.masked && (
        <p className="text-center text-[12px] text-text2 sm:text-left">
          Names are swapped for Clue characters because someone voted anonymously.
        </p>
      )}
    </>
  );
  const notices = (
    <PollNotices
      unloaded={!poll && (status === 'offline' || status === 'error') ? status : undefined}
      message={message}
      tickLost={failed}
      gamesLost={collectionStatus === 'failed'}
      onReloadPoll={() => void reloadPoll()}
      onRetry={retry}
      onReloadGames={reload}
    />
  );

  return (
    <>
      <title>{`${title} · The Game Room`}</title>
      <meta name="robots" content="noindex" />
      <meta name="referrer" content="no-referrer" />
      {ready ? (
        <PollViewProvider games={cards} filters={poll.filters} votes={counts} vote={vote}>
          <Hero want={false} games={cards} />
          <PollFilterBar isPhone={isPhone} />
          <div className={columnClass}>
            <GameCollection
              poll={{
                title,
                action: !isPhone && (
                  <button type="button" className={suggestClass} onClick={() => setAdding(true)}>
                    <PlusIcon /> Suggest a game
                  </button>
                ),
                children: (
                  <div className="-mt-2 mb-5 flex flex-col gap-3">
                    <header>{meta}</header>
                    {notices}
                    <LeadBanner voted={ballots.length} lead={lead} />
                  </div>
                ),
              }}
            />
          </div>
          {/* Last, so its sticky bottom holds it on screen down the page. */}
          {isPhone && <PollBar onSuggest={() => setAdding(true)} />}
        </PollViewProvider>
      ) : (
        <>
          <Hero want={false} games={NONE} />
          <div className={`${columnClass} flex flex-col gap-5`}>
            <div className="flex flex-col gap-2">
              <h2 className={sectionTitleClass}>{title}</h2>
              {meta}
            </div>
            {notices}
            {(status === 'loading' || (poll && collectionStatus === 'loading')) && (
              <LoadingRows label="Loading the poll" />
            )}
          </div>
        </>
      )}

      {asking && (
        <VoterNameSheet
          initial={mine?.name ?? getDisplayName() ?? ''}
          action={asking === 'change' ? 'Save' : 'Vote'}
          onName={(name) => {
            // An anonymous vote keeps the name this browser gave before.
            if (name) setDisplayName(name);
            if (asking === 'change') rename(name);
            else toggle(asking.key, name);
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {adding && (
        <AddGameSheet
          name={mine?.name ?? null}
          remembered={getDisplayName() ?? ''}
          onAdd={async (bggId, name) => {
            if (name) setDisplayName(name);
            return addGame(bggId, name);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
