import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { playFanfare, playPop, playTick, unlockSound } from '../../client/tableSound';
import { REDUCED_MOTION, useMediaQuery } from '../../hooks/useMediaQuery';
import { fingerTeams, pickFinger } from '../../utils/firstPlayer';
import ActionRow from './ActionRow';
import { panelClass, timerQuietClass } from '../timerClasses';
import Confetti from './Confetti';
import { teamClass, teamInkClass, type PanelProps } from './panelTypes';

interface Finger {
  id: number;
  x: number;
  y: number;
  /** Which team this finger is on, for a team game. */
  team: number;
}

const HOLD_MS = 3000;
/** The highlight's step runs from this many ms at the start to this many more at the last, slowing down. */
const STEP_MS = 90;
const SLOW_MS = 260;
/** Half the circle's 80px (size-20), in px. */
const FINGER_RADIUS = 40;
const COLOURS = ['bg-team-1', 'bg-team-2', 'bg-team-3', 'bg-team-4', 'bg-team-5'];

/**
 * Fingers: everyone puts a finger down on the panel; once the count has
 * held still for about 3 seconds, a highlight runs round the fingers with a
 * tick each, slowing down, and lands on the one picked, with a fanfare. It
 * waits for every player's finger, and a team game also deals the fingers into
 * teams. More than 5 won't fit on a phone, so the picker offers this way
 * only up to 5 players.
 */
export default function FingersPanel({ players, teams, sound, random, timerHref }: PanelProps) {
  const [fingers, setFingers] = useState<Finger[]>([]);
  const [winner, setWinner] = useState<number | null>(null);
  // The finger the highlight is on while it runs round, until the pick lands.
  const [cursor, setCursor] = useState<number | null>(null);
  const reduced = useMediaQuery(REDUCED_MOTION);
  const area = useRef<HTMLDivElement>(null);
  const hold = useRef(0);
  const fingersRef = useRef<Finger[]>([]);

  useEffect(() => () => window.clearTimeout(hold.current), []);

  function set(next: Finger[]) {
    fingersRef.current = next;
    setFingers(next);
  }
  function land(now: Finger[], chosen: Finger) {
    setCursor(null);
    if (teams > 0) {
      const split = fingerTeams(now.length, teams, random);
      set(now.map((f, i) => ({ ...f, team: split[i]! })));
    }
    setWinner(chosen.id);
    if (sound) playFanfare();
  }
  /** Runs the highlight round the fingers twice and on to the pick, each step slower. */
  function run(now: Finger[], chosen: Finger) {
    const stop = 2 * now.length + now.indexOf(chosen);
    const step = (n: number) => {
      setCursor(now[n % now.length]!.id);
      if (sound) playTick();
      if (n === stop) {
        hold.current = window.setTimeout(() => land(now, chosen), SLOW_MS);
        return;
      }
      hold.current = window.setTimeout(() => step(n + 1), STEP_MS + (n / stop) ** 2 * SLOW_MS);
    };
    step(0);
  }
  function settle() {
    window.clearTimeout(hold.current);
    setWinner(null);
    setCursor(null);
    if (fingersRef.current.length < players) return;
    hold.current = window.setTimeout(() => {
      const now = fingersRef.current;
      if (now.length < players) return;
      const chosen = pickFinger(now, random);
      if (reduced) land(now, chosen);
      else run(now, chosen);
    }, HOLD_MS);
  }
  function position(e: PointerEvent): { x: number; y: number } {
    const box = area.current!.getBoundingClientRect();
    // A finger's circle stays inside the pad: its centre is kept a radius from every edge.
    const keep = (at: number, size: number) => Math.min(Math.max(at, FINGER_RADIUS), size - FINGER_RADIUS);
    return { x: keep(e.clientX - box.left, box.width), y: keep(e.clientY - box.top, box.height) };
  }
  function down(e: PointerEvent) {
    // After a pick the fingers are left as they were until Pick again.
    if (
      winner !== null ||
      cursor !== null ||
      fingersRef.current.length >= players ||
      fingersRef.current.some((f) => f.id === e.pointerId)
    )
      return;
    if (sound) {
      unlockSound();
      playPop();
    }
    // A mouse dragged off the panel still reports its release here.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone (a touch that lifted at once), so there is nothing to capture.
    }
    set([...fingersRef.current, { id: e.pointerId, ...position(e), team: 0 }]);
    settle();
  }
  function move(e: PointerEvent) {
    if (!fingersRef.current.some((f) => f.id === e.pointerId)) return;
    set(fingersRef.current.map((f) => (f.id === e.pointerId ? { ...f, ...position(e) } : f)));
  }
  function up(e: PointerEvent) {
    if (!fingersRef.current.some((f) => f.id === e.pointerId)) return;
    // A finger lifted after the pick leaves the result standing; before it, the count starts over.
    if (winner !== null || cursor !== null) return;
    set(fingersRef.current.filter((f) => f.id !== e.pointerId));
    settle();
  }
  function again() {
    window.clearTimeout(hold.current);
    set([]);
    setWinner(null);
    setCursor(null);
  }

  const picked = fingers.find((f) => f.id === winner);
  let words = 'Put a finger down';
  if (picked) {
    const n = fingers.indexOf(picked) + 1;
    words = teams > 0 ? `Finger ${n} (Team ${'ABCDEF'[picked.team]}) goes first` : `Finger ${n} goes first`;
  } else if (cursor !== null) words = 'Picking…';
  else if (fingers.length === players) words = 'Hold still…';
  else if (fingers.length > 0) words = `Waiting for ${players - fingers.length} more`;
  return (
    <>
      <div className={`${panelClass} gap-4`}>
        {fingers.length === 0 && (
          <span className="text-center text-[13px] text-text2">
            Everyone puts a finger down at once: {players} in all.
          </span>
        )}
        <div
          ref={area}
          role="group"
          aria-label="Touch area"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className="relative flex-1 touch-none select-none"
        >
          {picked && <Confetti x={`${picked.x}px`} y={`${picked.y}px`} />}
          {fingers.map((f, i) => {
            const isWinner = f.id === winner;
            const dim = winner !== null && !isWinner;
            return (
              <div
                key={f.id}
                className={`absolute grid size-20 -translate-1/2 place-items-center rounded-full text-[17px] font-bold ${teamInkClass(teams > 0 && winner !== null ? f.team : i, 'text')} ${teams > 0 && winner !== null ? teamClass(f.team) : COLOURS[i % COLOURS.length]} ${dim ? 'opacity-30' : ''} ${isWinner || f.id === cursor ? 'shadow-[0_0_0_6px_var(--color-surface),0_0_0_9px_var(--color-text)]' : ''}`}
                style={{ left: f.x, top: f.y }}
              >
                {winner !== null && (teams > 0 ? 'ABCDEF'[f.team] : isWinner ? '1st' : '')}
              </div>
            );
          })}
        </div>
        <b className="text-center text-[17px]" role="status">
          {words}
        </b>
      </div>
      <ActionRow timerHref={winner !== null ? timerHref : undefined}>
        <button type="button" className={timerQuietClass} onClick={again}>
          Pick again
        </button>
      </ActionRow>
    </>
  );
}
