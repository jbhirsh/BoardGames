// Game end's question in a campaign: how the floor or game ended. Recording it moves Setup on.
import { useState } from 'react';
import LogAttemptSheet from './LogAttemptSheet';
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
  onQueued,
  onGame,
  onWin,
}: {
  game: Game;
  /** The campaign game on screen. */
  chapter: number;
  onQueued: (id: string) => void;
  onGame: (n: number) => void;
  /** A game won for the first time, for the picker to stamp before it moves on. */
  onWin: (n: number) => void;
}) {
  const { ready, attempts, history } = useCampaignRecord();
  const still = useMediaQuery(REDUCED_MOTION);
  const [logging, setLogging] = useState(false);
  if (!ready) return null;
  return (
    <section className={panelClass}>
      <h2 className={headingClass}>How did Game {chapter} end?</h2>
      <button type="button" className={`${buttonClass} w-full`} onClick={() => setLogging(true)}>
        Log the result
      </button>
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
