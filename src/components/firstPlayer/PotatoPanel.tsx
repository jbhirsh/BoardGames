import { useEffect, useRef, useState } from 'react';
import { playPotatoBeat, playPotatoEnd, unlockSound } from '../../client/tableSound';
import { potatoBeatMs, potatoMs } from '../../utils/firstPlayer';
import ActionRow from './ActionRow';
import { panelClass, timerMainClass, timerQuietClass } from '../timerClasses';
import Confetti from './Confetti';
import type { PanelProps } from './panelTypes';

/**
 * Hot potato: a hidden random time (10 to 40 seconds) in which the phone is
 * passed round to a bass line that quickens over the first 8 seconds and then
 * holds its pace, so it never hints at the end, which is a buzz and a ping.
 * Whoever holds it goes first. The length is never shown, so nobody can time it.
 */
export default function PotatoPanel({ sound, random, timerHref, onPicked }: PanelProps) {
  const [state, setState] = useState<'idle' | 'running' | 'ended'>('idle');
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function go() {
    if (sound) unlockSound();
    const total = potatoMs(random);
    const began = performance.now();
    setState('running');
    let n = 0;
    const beat = () => {
      const elapsed = performance.now() - began;
      if (elapsed >= total) {
        setState('ended');
        onPicked?.();
        if (sound) playPotatoEnd();
        return;
      }
      const gap = potatoBeatMs(elapsed);
      if (sound) playPotatoBeat(n++, gap);
      timer.current = window.setTimeout(beat, Math.min(gap, total - elapsed));
    };
    beat();
  }

  const ended = state === 'ended';
  return (
    <>
      <div className={`${panelClass} justify-center gap-4`}>
        <div className="relative flex-1">
          {ended && <Confetti y="calc(50% - 40.75px)" />}
          {/* The disc is the Start button: tapped to begin, it says the potato is baking while it runs, and Boom! at the end. */}
          <button
            type="button"
            onClick={go}
            disabled={state !== 'idle'}
            className={`absolute top-[calc(50%-40.75px)] left-1/2 grid size-50 -translate-1/2 place-items-center rounded-full px-8 pb-0.5 text-center font-bold text-on-fill focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue ${state === 'idle' ? 'cursor-pointer text-[30px]' : 'text-[22px]'} ${ended ? 'bg-danger-fill shadow-[0_0_0_12px] shadow-danger-fill/25' : state === 'running' ? 'animate-potato-ring bg-blue-fill' : 'bg-blue-fill shadow-[0_0_0_12px] shadow-blue-fill/25'}`}
          >
            {ended ? 'Boom!' : state === 'running' ? 'The potato is baking…' : 'Start'}
          </button>
          <div className="absolute inset-x-0 top-[calc(50%+112px)] bottom-0 flex flex-col items-center justify-center gap-1 pt-[14.5px] text-center">
            <b className="text-[16px]" role="status">
              {state === 'idle' ? 'Ready when you are' : ended ? 'Time’s up' : 'Timer is running…'}
            </b>
            <span className="text-[14px] text-text2">
              {ended ? 'Whoever is holding the phone goes first.' : 'Whoever holds the phone when it ends goes first.'}
            </span>
          </div>
        </div>
      </div>
      {ended && (
        <ActionRow timerHref={timerHref}>
          <button type="button" className={timerHref ? timerQuietClass : timerMainClass} onClick={go}>
            Play again
          </button>
        </ActionRow>
      )}
    </>
  );
}
