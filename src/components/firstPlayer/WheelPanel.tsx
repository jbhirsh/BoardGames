import { present } from '../../../shared/must.ts';
import { useRef, useState } from 'react';
import { playFanfare, unlockSound } from '../../client/tableSound';
import { pickIndex } from '../../utils/firstPlayer';
import { compactMainClass, compactQuietClass } from '../formClasses';
import { ClockIcon } from '../TimerIcons';
import { panelClass, timerMainClass } from '../timerClasses';
import Wheel, { type WheelHandle } from '../Wheel';
import Confetti from './Confetti';
import TimerLink from './TimerLink';
import { playerName, resultWords, teamClass, teamInkClass, teamName, type PanelProps } from './panelTypes';

/**
 * The wheel: Pick for us's drum, with a line to each player or team. Their colors are the six team
 * colors in turn.
 * Flick it or press Spin; Stop ends a spin early.
 */
export default function WheelPanel({
  players,
  teams,
  sound,
  random,
  timerHref,
  names,
  teamNames,
  onPicked,
}: PanelProps) {
  const split = teams > 0;
  const [winner, setWinner] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const wheel = useRef<WheelHandle>(null);
  const picked = useRef(0);
  const lines = Array.from({ length: players }, (_, i) => ({
    key: String(i),
    name: split ? teamName(teamNames, i) : playerName(names, i),
    mark: { text: split ? present('ABCDEF'[i]) : String(i + 1), tone: `${teamClass(i)} ${teamInkClass(i, 'text')}` },
  }));
  let words = '';
  if (winner !== null)
    words = split ? `${teamName(teamNames, winner)} goes first` : resultWords(winner, null, names, teamNames);
  const afterPick = winner !== null && timerHref !== undefined;
  const press = () => {
    if (spinning) {
      setStopped(true);
      present(wheel.current).stop();
      return;
    }
    if (sound) unlockSound();
    present(wheel.current).spin();
  };
  let label = 'Spin';
  if (stopped) label = 'Stopping…';
  else if (spinning) label = 'Stop';
  else if (afterPick) label = 'Spin again';
  return (
    <div className={`${panelClass} justify-center gap-4 in-has-data-rule:min-h-90`}>
      <div className="relative">
        {winner !== null && <Confetti x="50%" y="50%" />}
        <Wheel
          ref={wheel}
          lines={lines}
          pick={() => (picked.current = pickIndex(players, random))}
          sound={sound}
          onStart={() => {
            setWinner(null);
            setSpinning(true);
          }}
          onLand={() => {
            setSpinning(false);
            setStopped(false);
            setWinner(picked.current);
            onPicked?.();
            if (sound) playFanfare();
          }}
          // Rows shrink to keep the page from scrolling; a rule box over the picker takes from them too.
          className="[--row:clamp(var(--row-min,46px),calc((100dvh-466px-var(--above,0px))/5.6),72px)]"
        />
      </div>
      {/* The result's line is always there, so a winner never pushes the buttons down. */}
      <b className="-my-1 flex h-6 items-center justify-center text-center text-[16px]" role="status">
        {words}
      </b>
      {/* Before a pick, Spin is full-size; after, timer games get the compact pair. */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-4">
        <button
          type="button"
          className={afterPick ? compactQuietClass : timerMainClass}
          onClick={press}
          disabled={stopped}
        >
          {label}
        </button>
        {afterPick && (
          <TimerLink
            to={timerHref}
            className={compactMainClass}
            data-lint-ok="thumb-zone: kept as it is. Jess replied Approved to this exception (jbhirsh/ci#399)"
          >
            <ClockIcon /> Start the timer
          </TimerLink>
        )}
      </div>
    </div>
  );
}
