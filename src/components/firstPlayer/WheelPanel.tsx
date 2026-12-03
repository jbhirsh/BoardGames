import { useEffect, useRef, useState } from 'react';
import { playFanfare, playTick, unlockSound } from '../../client/tableSound';
import { REDUCED_MOTION, useMediaQuery } from '../../hooks/useMediaQuery';
import { spin, splitTeams } from '../../utils/firstPlayer';
import ActionRow from './ActionRow';
import { timerMainClass, timerQuietClass, panelClass } from '../timerClasses';
import Confetti from './Confetti';
import { resultWords, teamClass, teamInkClass, type PanelProps } from './panelTypes';

const SIZE = 340;
const R = 150;
const C = SIZE / 2;
const SPIN_MS = 4200;
const TEAM_FILLS = ['fill-team-1', 'fill-team-2', 'fill-team-3', 'fill-team-4', 'fill-team-5', 'fill-team-6'];
const TEAM_DIM = [
  'fill-team-1/35',
  'fill-team-2/35',
  'fill-team-3/35',
  'fill-team-4/35',
  'fill-team-5/35',
  'fill-team-6/35',
];

const point = (deg: number, radius: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + radius * Math.cos(a), C + radius * Math.sin(a)] as const;
};

/**
 * The wheel: one slice a player, turning a few seconds with a tick as each
 * slice passes the pointer and a chime when it stops. In a team game the
 * slices take their team's colour, and as individuals each takes the next of six. Someone who asked for less motion sees
 * it jump to the result. The angle is driven by hand each frame (not a CSS
 * transition) so a tick can sound exactly when a slice crosses the pointer.
 */
export default function WheelPanel({ players, teams, sound, random, timerHref }: PanelProps) {
  const [split] = useState(() => (teams > 0 ? splitTeams(players, teams, random) : null));
  const [winner, setWinner] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const rotor = useRef<SVGGElement>(null);
  const angle = useRef(0);
  const frame = useRef(0);
  const reduced = useMediaQuery(REDUCED_MOTION);
  const slice = 360 / players;

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function turnTo(deg: number) {
    angle.current = deg;
    rotor.current?.setAttribute('transform', `rotate(${deg} ${C} ${C})`);
    // Each number turns back by as much, so it stays upright however the wheel rests.
    rotor.current?.querySelectorAll('text').forEach((label) => {
      label.setAttribute('transform', `rotate(${-deg} ${label.dataset.cx} ${label.dataset.cy})`);
    });
  }

  function go() {
    if (sound) unlockSound();
    const pick = spin(players, random);
    const rest = angle.current % 360;
    setWinner(null);
    const finish = () => {
      turnTo(pick.degrees % 360);
      setSpinning(false);
      setWinner(pick.index);
      if (sound) playFanfare();
    };
    if (reduced) {
      finish();
      return;
    }
    setSpinning(true);
    const began = performance.now();
    let last = Math.floor(rest / slice);
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / SPIN_MS);
      const eased = 1 - (1 - t) ** 3;
      const deg = rest + (pick.degrees - rest) * eased;
      turnTo(deg);
      const crossed = Math.floor(deg / slice);
      if (crossed !== last) {
        last = crossed;
        if (sound) playTick();
      }
      if (t < 1) frame.current = requestAnimationFrame(step);
      else finish();
    };
    frame.current = requestAnimationFrame(step);
  }

  const small = players > 12;
  let words = '';
  if (winner !== null) words = resultWords(winner, split ? split[winner]! : null);
  else if (spinning) words = 'Spinning…';
  return (
    <>
      <div className={`${panelClass} justify-center gap-4`}>
        {split && (
          <ul className="absolute top-3 right-3 left-3 flex flex-wrap gap-2">
            {Array.from({ length: teams }, (_, t) => (
              <li
                key={t}
                className="flex items-center gap-2 rounded-full border border-border2 bg-bg2 py-1.5 pr-3.5 pl-2.5 text-[15px] font-semibold text-text shadow-(--shadow-sm)"
              >
                <span className={`size-4 rounded-full shadow-[0_0_0_2px_var(--color-bg2)] ${teamClass(t)}`} />
                Team {'ABCDEF'[t]}
              </li>
            ))}
          </ul>
        )}
        <div className="relative mx-auto w-full max-w-85">
          {winner !== null && <Confetti x="50%" y="24%" />}
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full" aria-hidden>
            <g ref={rotor}>
              {Array.from({ length: players }, (_, i) => {
                const [x0, y0] = point(i * slice, R);
                const [x1, y1] = point((i + 1) * slice, R);
                const [tx, ty] = point((i + 0.5) * slice, R * 0.6);
                // A team game's slices take their team's colour; as individuals each
                // takes the next of the six, and once someone wins the others dim.
                const colour = split ? split[i]! : i;
                const faded = !split && winner !== null && winner !== i;
                const fill = (faded ? TEAM_DIM : TEAM_FILLS)[colour % TEAM_FILLS.length]!;
                const ink = faded ? 'fill-text' : teamInkClass(colour, 'fill');
                return (
                  <g key={i}>
                    <path
                      d={`M${C} ${C} L${x0} ${y0} A${R} ${R} 0 ${slice > 180 ? 1 : 0} 1 ${x1} ${y1} Z`}
                      strokeWidth="2"
                      className={`${fill} stroke-surface`}
                    />
                    <text
                      x={tx}
                      y={ty + (small ? 7 : 11.5)}
                      data-cx={tx}
                      data-cy={ty}
                      textAnchor="middle"
                      fontSize={small ? 20 : 32}
                      fontWeight="700"
                      className={ink}
                    >
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </g>
            <circle cx={C} cy={C} r="22" strokeWidth="3" className="fill-surface stroke-text" />
            <path d={`M${C - 12} 4 L${C + 12} 4 L${C} 28 Z`} className="fill-text" />
          </svg>
        </div>
        <b className="text-center text-[17px] empty:-mt-4" role="status">
          {words}
        </b>
      </div>
      <ActionRow timerHref={winner !== null ? timerHref : undefined}>
        <button
          type="button"
          className={winner !== null && timerHref ? timerQuietClass : timerMainClass}
          onClick={go}
          disabled={spinning}
        >
          {winner !== null && timerHref ? 'Spin again' : 'Spin'}
        </button>
      </ActionRow>
    </>
  );
}
