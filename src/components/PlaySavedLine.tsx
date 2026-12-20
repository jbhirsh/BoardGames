import { useEffect, useRef, useState, type MouseEvent, type MutableRefObject } from 'react';
import { Link } from 'react-router';
import { focusTarget } from '../client/focus';
import { usePadGame } from '../context/usePlayLog';
import type { PadGame } from '../context/playLogValue';
import { useSaveToLog } from '../hooks/useSaveToLog';
import { ROUTES } from '../routes';
import type { LoggedPlayer } from '../utils/playQueue';
import { tapTargetClass } from './sharedClasses';

/** How long the saved line stays before it fades, and how long the fade takes. */
export const SAVED_LINE_MS = 3000;
const FADE_MS = 300;

const lineClass = 'mt-1 flex flex-wrap items-center justify-center gap-x-2 text-[14px] font-normal text-text2';
const actionClass = `${tapTargetClass} cursor-pointer font-semibold text-blue focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`;

const Check = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4 flex-none">
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const Clock = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5 flex-none">
    <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
    <path d="M8 5v3.5l2 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

type Phase = 'shown' | 'fading' | 'gone';

/** Starts the line's fade SAVED_LINE_MS from now, in place of any under way, unless focus is in it. */
function fadeLater(timer: MutableRefObject<number>, focused: MutableRefObject<boolean>, set: (p: Phase) => void) {
  window.clearTimeout(timer.current);
  if (focused.current) return;
  timer.current = window.setTimeout(() => {
    set('fading');
    timer.current = window.setTimeout(() => set('gone'), FADE_MS);
  }, SAVED_LINE_MS);
}

/**
 * The line under a pad's result that says it went to the owner's play log
 * (#627, useSaveToLog): "Saved to the log" with Undo, which fades after
 * SAVED_LINE_MS (and is simply gone under reduced motion), and once gone
 * stays gone while the result shows, a later edit saying nothing (a save
 * that failed first says it again once it's in). A play kept on the phone
 * while it's offline, one that failed, one waiting for a sign-in and one
 * the server won't take each keep their line until that changes, worded
 * for an Undo where it was one. Nothing at all where the pad's results
 * aren't kept.
 */
export default function PlaySavedLine({ players }: { players: readonly LoggedPlayer[] }) {
  const pad = usePadGame();
  // Keyed: another game's result (Back from Golf to Hearts) is another play.
  return pad?.logs && <SavedLine key={`${pad.gameId}/${pad.part}`} pad={pad} players={players} />;
}

function SavedLine({ pad, players }: { pad: PadGame; players: readonly LoggedPlayer[] }) {
  const { status, undo, retry, undone } = useSaveToLog(pad, players);
  const [phase, setPhase] = useState<Phase>('shown');
  const brief = status === 'saved' || status === 'undone';
  // Cleared only by the next status, so a failure or an edit in between doesn't keep a line up.
  // One left when the banner goes sets the state of nothing.
  const timer = useRef(0);
  // While focus is in the line its words don't fade, so a keyboard or screen reader user isn't left on nothing.
  const focused = useRef(false);
  // A new status shows its line afresh (React's way to reset state from a value).
  const [was, setWas] = useState(status);
  if (status !== was) {
    setWas(status);
    setPhase('shown');
  }

  // Only a brief line reads the phase: the others stay until their status changes.
  useEffect(() => fadeLater(timer, focused, setPhase), [status]);

  // Focus moving within the line blurs, then focuses at once, so it holds throughout.
  const hold = () => {
    focused.current = true;
    window.clearTimeout(timer.current);
    setPhase('shown');
  };
  const release = () => {
    focused.current = false;
    fadeLater(timer, focused, setPhase);
  };
  // A button that goes once pressed (Undo, Try again) hands focus to the line, which stays (src/client/focus.ts).
  const andStay = (act: () => void, e: MouseEvent<HTMLElement>) => {
    act();
    focusTarget(e.currentTarget.closest('[role="status"]') as HTMLElement, 'play-line');
  };

  const shown = status !== undefined && status !== 'sending' && !(brief && phase === 'gone');
  const fading = brief && phase === 'fading' ? 'opacity-0' : '';
  return (
    <span
      tabIndex={-1}
      data-focus-target="play-line"
      onFocus={hold}
      onBlur={release}
      className={shown ? `${lineClass} [transition:opacity_0.3s] motion-reduce:transition-none ${fading}` : undefined}
      data-play-line={shown ? status : undefined}
    >
      {shown && status === 'saved' && (
        <>
          <span className="flex items-center gap-1 text-ok-fg">
            <Check />
            Saved to the log
          </span>
          {/* Named apart from a pad's own Undo, which takes back its last move. */}
          <button
            type="button"
            className={actionClass}
            onClick={(e) => andStay(undo, e)}
            aria-label="Undo saving to the log"
          >
            Undo
          </button>
        </>
      )}
      {shown && status === 'undone' && <span>Taken off the log</span>}
      {shown && status === 'queued' && (
        <span className="flex items-center gap-1">
          <Clock />
          {undone ? 'Undone on this phone, sends when online' : 'Saved on this phone, sends when online'}
        </span>
      )}
      {shown && status === 'failed' && (
        <>
          <span className="text-danger-fg">{undone ? 'Couldn’t take it off' : 'Couldn’t save'}</span>
          <button type="button" className={actionClass} onClick={(e) => andStay(retry, e)}>
            Try again
          </button>
        </>
      )}
      {shown && status === 'signin' && (
        <>
          <span>{undone ? 'Sign in again to take it off' : 'Sign in again to save it'}</span>
          <Link className={actionClass} to={ROUTES.signIn}>
            Sign in
          </Link>
        </>
      )}
      {shown && status === 'dropped' && (
        <span className="text-danger-fg">Not saved: the game isn’t in the collection now</span>
      )}
      {shown && status === 'refused' && (
        <span className="text-danger-fg">Not saved: the log can’t take this result</span>
      )}
    </span>
  );
}
