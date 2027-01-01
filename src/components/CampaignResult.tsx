// Game end's question in a campaign: how the floor or game ended. Recording it moves Setup on. An attempt at Hogwarts
// Battle is a play in the owner's log (utils/hogwartsCampaign.ts), and its campaign is started over here.
import { useRef, useState } from 'react';
import { useConfirm } from './ConfirmSheet';
import LogAttemptSheet from './LogAttemptSheet';
import Notice from './Notice';
import PlayQueueNotice from './PlayQueueNotice';
import { quietButtonClass } from './scorePadClasses';
import { useCampaignRecord } from '../hooks/useCampaignRecord';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import type { Game } from '../data/types';
import type { CampaignPickerState } from '../hooks/useCampaignPicker';
import { FLOOR_COUNT, GAME_COUNT } from '../utils/campaignPicker';
import { GAMES, isWon } from '../utils/hogwartsCampaign';
import { localDay } from '../utils/playQueue';
import { must } from '../../shared/must.ts';

const panelClass = 'rounded-control border border-border bg-surface p-4';
const headingClass = 'mb-3 text-[16px] font-semibold text-text';
const buttonClass =
  'h-11 flex-1 cursor-pointer rounded-control bg-blue-bg text-[14px] font-semibold text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

export function FloorResult({
  picker,
  onWin,
}: {
  picker: CampaignPickerState;
  /** A floor just cleared, for the picker to play in the dungeon. */
  onWin: (floor: number) => void;
}) {
  const [note, setNote] = useState('');
  const still = useMediaQuery(REDUCED_MOTION);
  const done = picker.cleared >= FLOOR_COUNT;
  const record = (cleared: boolean) => {
    setNote(cleared ? `Floor ${picker.floor} cleared.` : `Floor ${picker.floor}: defeat marked.`);
    picker.recordEnd(cleared);
    if (cleared && !still) onWin(picker.floor);
  };
  // A floor already cleared is recorded; only the next one asks.
  const asks = !done && picker.floor === picker.next;
  if (!asks && !note && !done) return null;
  return (
    <section className={panelClass}>
      {asks && (
        <>
          <h2 className={headingClass}>How did Floor {picker.floor} end?</h2>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} onClick={() => record(true)}>
              Cleared it
            </button>
            <button type="button" className={buttonClass} onClick={() => record(false)}>
              Defeated
            </button>
          </div>
        </>
      )}
      {done && <h2 className={headingClass}>You finished the campaign</h2>}
      <p role="status" className="mt-2 text-[14px] text-text2 empty:mt-0">
        {note}
      </p>
    </section>
  );
}

export function GameResult({
  game,
  chapter,
  queued,
  onQueued,
  onGame,
  onWin,
}: {
  game: Game;
  /** The campaign game on screen. */
  chapter: number;
  /** The plays saved since the page opened, to say so if one never reaches the log. */
  queued: readonly string[];
  onQueued: (id: string) => void;
  onGame: (n: number) => void;
  /** A game won for the first time, for the picker to stamp before it moves on. */
  onWin: (n: number) => void;
}) {
  const { ready, attempts, history, error, retry, startOver, startError } = useCampaignRecord();
  const still = useMediaQuery(REDUCED_MOTION);
  const [logging, setLogging] = useState(false);
  const [note, setNote] = useState('');
  const { ask, dialog } = useConfirm();
  const logButton = useRef<HTMLButtonElement>(null);
  // Nothing while the record is asked, and nothing for a visitor, who has none to ask for.
  if (!ready)
    return error ? (
      <Notice tone="error" action={{ label: 'Try again', onClick: retry }}>
        {error}
      </Notice>
    ) : null;
  const restart = async () => {
    if (!(await startOver())) return;
    setNote('A new campaign has started.');
    // "New campaign" is gone with the attempts: focus would fall to the page.
    logButton.current?.focus();
  };
  const newCampaign = () =>
    ask({
      title: 'Start a new campaign?',
      body: 'The castle goes dark. Your old tries stay in the play log.',
      yes: 'Start over',
      run: () => void restart(),
    });
  return (
    <section className={panelClass}>
      {dialog}
      <PlayQueueNotice saved={queued} />
      <h2 className={headingClass}>How did Game {chapter} end?</h2>
      <button
        ref={logButton}
        type="button"
        className={`${buttonClass} w-full`}
        onClick={() => {
          setNote('');
          setLogging(true);
        }}
      >
        Log the result
      </button>
      {attempts.length > 0 && (
        <button type="button" className={`mt-2 ${quietButtonClass} w-full`} onClick={newCampaign}>
          New campaign
        </button>
      )}
      {startError && (
        <Notice tone="error" className="mt-2" action={{ label: 'Try again', onClick: () => void restart() }}>
          {startError}
        </Notice>
      )}
      <p role="status" className="mt-2 text-[14px] text-text2 empty:mt-0">
        {note}
      </p>
      {logging && (
        <LogAttemptSheet
          game={game}
          attempts={attempts}
          history={history}
          picked={must(GAMES[chapter - 1])}
          today={localDay(new Date())}
          onClose={() => setLogging(false)}
          onSaved={(id, saved, won) => {
            setLogging(false);
            onQueued(id);
            if (!won || saved.n >= GAME_COUNT) return;
            if (still || isWon(attempts, saved)) onGame(saved.n + 1);
            else onWin(saved.n);
          }}
        />
      )}
    </section>
  );
}
