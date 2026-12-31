import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { playFanfare, playPop, playTick, unlockSound } from '../../client/tableSound';
import { REDUCED_MOTION, useMediaQuery } from '../../hooks/useMediaQuery';
import { pickFinger } from '../../utils/firstPlayer';
import ActionRow from './ActionRow';
import { panelClass, timerQuietClass } from '../timerClasses';
import Confetti from './Confetti';
import { teamInkClass, type PanelProps } from './panelTypes';
import { must, present } from '../../../shared/must.ts';

interface Finger {
  id: number;
  x: number;
  y: number;
}

const HOLD_MS = 3000;
/** The highlight's step runs from this many ms at the start to this many more at the last, slowing down. */
const STEP_MS = 90;
const SLOW_MS = 260;
/** Half the circle's 80px (size-20), in px. */
const FINGER_RADIUS = 40;
const COLOURS = ['bg-team-1', 'bg-team-2', 'bg-team-3', 'bg-team-4', 'bg-team-5'];

/**
 * Fingers: once the count holds about 3 seconds, a ticking highlight slows onto one, with fanfare.
 * It waits for all players. Offered only up to 5 players (phone room), never in team games.
 */
export default function FingersPanel({ players, sound, random, timerHref, onPicked }: PanelProps) {
  const [fingers, setFingers] = useState<Finger[]>([]);
  const [winner, setWinner] = useState<number | null>(null);
  // The finger the highlight is on while it runs round, until the pick lands.
  const [cursor, setCursor] = useState<number | null>(null);
  const reduced = useMediaQuery(REDUCED_MOTION);
  const area = useRef<HTMLDivElement>(null);
  const hold = useRef(0);
  const fingersRef = useRef<Finger[]>([]);

  useEffect(() => () => window.clearTimeout(hold.current), []);
  // iOS starts sound on a finger lifting, never on one touching down, so any lift on the page does it.
  useEffect(() => {
    if (!sound) return;
    const lift = () => void unlockSound();
    document.addEventListener('pointerup', lift);
    return () => document.removeEventListener('pointerup', lift);
  }, [sound]);

  function set(next: Finger[]) {
    fingersRef.current = next;
    setFingers(next);
  }
  function land(chosen: Finger) {
    setWinner(chosen.id);
    onPicked?.();
    if (sound) playFanfare();
  }
  /** Runs the highlight round the fingers twice and on to the pick, each step slower. */
  function run(now: Finger[], chosen: Finger) {
    const stop = 2 * now.length + now.indexOf(chosen);
    const step = (n: number) => {
      setCursor(must(now[n % now.length]).id);
      if (sound) playTick();
      if (n === stop) {
        hold.current = window.setTimeout(() => land(chosen), SLOW_MS);
        return;
      }
      hold.current = window.setTimeout(() => step(n + 1), STEP_MS + (n / stop) ** 2 * SLOW_MS);
    };
    step(0);
  }
  function settle() {
    window.clearTimeout(hold.current);
    if (fingersRef.current.length < players) return;
    hold.current = window.setTimeout(() => {
      const now = fingersRef.current;
      const chosen = pickFinger(now, random);
      if (reduced) land(chosen);
      else run(now, chosen);
    }, HOLD_MS);
  }
  function position(e: PointerEvent): { x: number; y: number } {
    const box = present(area.current).getBoundingClientRect();
    // A finger's circle stays inside the pad: its centre is kept a radius from every edge.
    const keep = (at: number, size: number) => Math.min(Math.max(at, FINGER_RADIUS), size - FINGER_RADIUS);
    return { x: keep(e.clientX - box.left, box.width), y: keep(e.clientY - box.top, box.height) };
  }
  function down(e: PointerEvent) {
    // After a pick the fingers are left as they were until Pick again: all of them are down.
    if (fingersRef.current.length >= players || fingersRef.current.some((f) => f.id === e.pointerId)) return;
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
    set([...fingersRef.current, { id: e.pointerId, ...position(e) }]);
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
    words = `Finger ${n} goes first`;
  } else if (cursor !== null) words = 'Picking…';
  else if (fingers.length === players) words = 'Hold still…';
  else if (fingers.length > 0) words = `Waiting for ${players - fingers.length} more`;
  return (
    <>
      <div className={`${panelClass} gap-4`}>
        {fingers.length === 0 && (
          <span className="text-center text-[14px] text-text2">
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
                className={`absolute grid size-20 -translate-1/2 place-items-center rounded-full text-[16px] font-bold ${teamInkClass(i, 'text')} ${COLOURS[i % COLOURS.length]} ${dim ? 'opacity-30' : ''} ${isWinner || f.id === cursor ? 'shadow-[0_0_0_6px_var(--color-surface),0_0_0_9px_var(--color-text)]' : ''}`}
                style={{ left: f.x, top: f.y }}
              >
                {isWinner ? '1st' : ''}
              </div>
            );
          })}
        </div>
        <b className="text-center text-[16px]" role="status">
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
