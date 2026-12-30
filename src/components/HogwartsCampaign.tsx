import { useEffect, useMemo, useRef, useState } from 'react';
import CampaignLoading from './CampaignLoading';
import CampaignMap from './CampaignMap';
import { useConfirm } from './ConfirmSheet';
import LogAttemptSheet from './LogAttemptSheet';
import Notice from './Notice';
import PlayQueueNotice from './PlayQueueNotice';
import { quietButtonClass } from './scorePadClasses';
import type { Game } from '../data/types';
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
import { present } from '../../shared/must.ts';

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

/**
 * The owner's Hogwarts Battle campaign, in the Rule Helper's Campaign tab: the record and the castle. An attempt is a
 * play in her log (utils/hogwartsCampaign.ts). The layout follows the card's width, as Ask AI narrows it.
 */
export default function HogwartsCampaign({
  game,
  queued,
  onQueued,
}: {
  game: Game;
  /** The plays saved since the page opened, to say so if one never reaches the log. Held above the tab. */
  queued: readonly string[];
  onQueued: (id: string) => void;
}) {
  // Only her own page draws this, so it always asks.
  const { plays, answered: playsAnswered, error: playsError, retry: retryPlays } = usePlays(true);
  const start = useCampaignStart(true);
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
  const result = useRef<HTMLDivElement>(null);
  const logButton = useRef<HTMLButtonElement>(null);

  // Brings the result into view, with the castle's newly lit window under it.
  useEffect(() => {
    if (saved?.chapter) present(result.current).scrollIntoView({ block: 'start' });
  }, [saved]);

  if (!answered && !error) return <CampaignLoading />;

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
    <div className="@container p-4">
      {dialog}
      <PlayQueueNotice saved={queued} />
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
      {/* One column, in reading order. A wide card puts the castle down the left, with the map spanning both columns. */}
      <div className="grid grid-cols-1 gap-3 @min-[600px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] @min-[600px]:grid-rows-[auto_auto_auto_1fr] @min-[600px]:items-start @min-[600px]:gap-x-6">
        {answered && (
          <section
            aria-label="Campaign record"
            className="relative z-10 py-1 @min-[600px]:col-start-2 @min-[600px]:row-start-1"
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
        )}
        <div ref={result} className="relative z-10 scroll-mt-4 @min-[600px]:col-start-2 @min-[600px]:row-start-2">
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
        {answered && (
          <>
            <CampaignMap
              attempts={attempts}
              today={today}
              selected={open}
              onSelect={setSelected}
              stamped={saved?.stamped ?? null}
            />
            {attempts.length > 0 && (
              <button
                type="button"
                className={`${quietButtonClass} w-full @min-[600px]:col-start-2 @min-[600px]:row-start-4`}
                onClick={newCampaign}
              >
                New campaign
              </button>
            )}
          </>
        )}
      </div>
      {logging && (
        <LogAttemptSheet
          game={game}
          attempts={attempts}
          history={history}
          picked={picked}
          today={today}
          onClose={() => setLogging(false)}
          onSaved={(id, chapter, result) => {
            const first = result && !isWon(attempts, chapter);
            setLogging(false);
            onQueued(id);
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
