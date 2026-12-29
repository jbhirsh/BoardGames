import { useEffect, useMemo, useRef, useState } from 'react';
import CampaignMap from './CampaignMap';
import { useConfirm } from './ConfirmSheet';
import LogAttemptSheet from './LogAttemptSheet';
import NotFoundPage from './NotFoundPage';
import Notice from './Notice';
import PageHeader from './PageHeader';
import PlayQueueNotice from './PlayQueueNotice';
import RouteFallback from './RouteFallback';
import { quietButtonClass } from './scorePadClasses';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { CAMPAIGN_GAME, CAMPAIGN_TITLE } from '../data/hogwartsCampaign';
import { useCampaignStart } from '../hooks/useCampaignStart';
import { usePlays } from '../hooks/usePlays';
import {
  GAMES,
  attemptsOf,
  isWon,
  nextGame,
  nextToPlay,
  savedNote,
  sinceStart,
  type Chapter,
} from '../utils/hogwartsCampaign';
import { localDay } from '../utils/playQueue';
import { findGame } from '../utils/subPages';

/** What the last save or fresh start did. It holds the note to show and the game to stamp. */
interface Saved {
  /** The game logged, to bring into view; none for a fresh start. */
  chapter?: Chapter;
  note: string;
  won: boolean;
  stamped: string | null;
}

const quill = (
  <svg
    className="size-5"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 21c2-7 5-13 16-18-1 9-5 13-12 13" />
    <path d="M12 10 4 21" />
  </svg>
);

/** Its phone bar: across the screen's foot and over the page's own padding, clear of the home bar. */
const barClass =
  'max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-[min(var(--spacing-gutter),24px)] max-sm:-mb-16 max-sm:border-t max-sm:border-border max-sm:bg-surface/86 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(12px+env(safe-area-inset-bottom,0px))] max-sm:backdrop-blur-[16px]';

/**
 * The owner's Hogwarts Battle campaign, /campaign/hogwarts-battle: the record and the castle. An attempt is a play in
 * her log (utils/hogwartsCampaign.ts). Others get not-found.
 */
export default function HogwartsCampaignPage() {
  const { admin, loaded } = useAuth();
  const games = useGames();
  const game = findGame(games, CAMPAIGN_GAME);
  const { plays, answered: playsAnswered, error: playsError, retry: retryPlays } = usePlays(admin);
  const start = useCampaignStart(admin);
  const { startedAt } = start;
  // Which attempts count takes both answers.
  const answered = playsAnswered && startedAt !== undefined;
  const error = playsError ?? start.error;
  const history = useMemo(() => attemptsOf(plays), [plays]);
  const attempts = useMemo(() => attemptsOf(sinceStart(plays, startedAt ?? null)), [plays, startedAt]);
  const { ask, dialog } = useConfirm();
  const [today] = useState(() => localDay(new Date()));
  // Undefined until a tap: the game to play next is open.
  const [selected, setSelected] = useState<string | null>();
  const [logging, setLogging] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  // The plays this visit saved, to say so if one never reaches the log.
  const [queued, setQueued] = useState<readonly string[]>([]);
  const page = useRef<HTMLDivElement>(null);
  const logButton = useRef<HTMLButtonElement>(null);

  // Brings the game just logged into view, as the button is far below it.
  useEffect(() => {
    const id = saved?.chapter?.id;
    if (id) page.current!.querySelector(`[data-chapter="${id}"]`)?.scrollIntoView({ block: 'center' });
  }, [saved]);

  const fallback = <RouteFallback title={CAMPAIGN_TITLE} desc="" />;
  if (!loaded) return fallback;
  if (!admin || (!game && games.collectionStatus === 'loaded')) return <NotFoundPage />;
  if (games.collectionStatus === 'loading' || (!answered && !error)) return fallback;

  const won = GAMES.filter((g) => isWon(attempts, g)).length;
  const wins = attempts.filter((a) => a.won).length;
  const losses = attempts.length - wins;
  const open = selected === undefined ? (nextGame(attempts)?.id ?? null) : selected;
  // What the button logs: the row that's open, else the next to play. Without the log the sheet asks instead.
  const picked = answered ? (GAMES.find((c) => c.id === open) ?? nextToPlay(attempts)) : undefined;
  const startOver = async () => {
    setSaved(null);
    if (!(await start.startOver())) return;
    setSelected(undefined);
    setSaved({ note: 'A new campaign has started.', won: false, stamped: null });
    // "New campaign", which asked, is gone with the attempts: focus would fall to the page.
    // Nothing, if the page was left while the answer was on its way.
    logButton.current?.focus();
  };
  const newCampaign = () =>
    ask({
      title: 'Start a new campaign?',
      body: 'The castle goes dark. Your old tries stay in the play log.',
      yes: 'Start over',
      run: () => void startOver(),
    });
  return (
    <div ref={page}>
      <title>{`${CAMPAIGN_TITLE} · The Game Room`}</title>
      <PageHeader title={CAMPAIGN_TITLE} desc="" art={game && { name: game.name, img: game.img }} tight />
      {dialog}
      <PlayQueueNotice saved={queued} />
      {!game && (
        <Notice tone="error" className="mb-4" action={{ label: 'Try again', onClick: games.reload }}>
          The collection didn't load, so neither did the game's house rules.
        </Notice>
      )}
      {error && (
        <Notice
          tone="error"
          className="mb-4"
          action={{
            label: 'Try again',
            onClick: () => {
              retryPlays();
              start.retry();
            },
          }}
        >
          {error}
        </Notice>
      )}
      {start.startError && (
        <Notice tone="error" className="mb-4" action={{ label: 'Try again', onClick: () => void startOver() }}>
          {start.startError}
        </Notice>
      )}
      <div className="flex flex-col gap-4 sm:grid sm:grid-cols-[400px_minmax(0,1fr)] sm:grid-rows-[auto_1fr] sm:items-start sm:gap-6">
        {answered && (
          <>
            <section
              aria-label="Campaign record"
              className="rounded-panel border border-border bg-surface px-4 py-3 shadow-(--shadow-sm) sm:col-start-2 sm:row-start-1"
            >
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[14px] text-text2">
                <strong className="text-[16px] font-semibold text-dark">
                  {won === GAMES.length ? 'All 7 games won' : `${won} of ${GAMES.length} games won`}
                </strong>
                <span className="flex gap-4 whitespace-nowrap">
                  <span>
                    <b className="text-[16px] text-gold-text tabular-nums">{wins}</b> {wins === 1 ? 'win' : 'wins'}
                  </span>
                  <span>
                    <b className="text-[16px] text-text tabular-nums">{losses}</b> {losses === 1 ? 'loss' : 'losses'}
                  </span>
                </span>
              </p>
            </section>
            <div className="sm:col-start-1 sm:row-span-2 sm:row-start-1">
              <CampaignMap
                attempts={attempts}
                today={today}
                selected={open}
                onSelect={setSelected}
                stamped={saved?.stamped ?? null}
              />
              {attempts.length > 0 && (
                <button type="button" className={`${quietButtonClass} mt-3 w-full`} onClick={newCampaign}>
                  New campaign
                </button>
              )}
            </div>
          </>
        )}
        <div className={`${barClass} sm:col-start-2 sm:row-start-2`}>
          <p role="status">
            {saved && (
              <span
                className={`mb-2.5 block rounded-control px-3.5 py-2.5 text-[14px] font-medium text-text ${saved.won ? 'bg-win/12' : 'bg-bg2'}`}
              >
                {saved.note}
              </span>
            )}
          </p>
          <button
            ref={logButton}
            type="button"
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-fill text-[16px] font-semibold text-on-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-blue-fill-hover"
            aria-haspopup="dialog"
            onClick={() => {
              setSaved(null);
              setLogging(true);
            }}
          >
            {quill}
            {picked ? `Log ${picked.name}` : 'Log an attempt'}
          </button>
        </div>
      </div>
      {logging && (
        <LogAttemptSheet
          game={game ?? { min: 2, max: 4 }}
          attempts={attempts}
          history={history}
          picked={picked}
          today={today}
          onClose={() => setLogging(false)}
          onSaved={(id, chapter, result) => {
            const first = result && !isWon(attempts, chapter);
            setLogging(false);
            setQueued((was) => [...was, id]);
            setSelected(chapter.id);
            setSaved({
              chapter,
              won: result,
              note: savedNote(attempts, chapter, result),
              stamped: first ? chapter.id : null,
            });
          }}
        />
      )}
    </div>
  );
}
