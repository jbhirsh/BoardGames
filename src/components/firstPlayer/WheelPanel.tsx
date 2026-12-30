import { useEffect, useRef, useState } from 'react';
import { playFanfare, playTick, unlockSound } from '../../client/tableSound';
import { REDUCED_MOTION, useMediaQuery } from '../../hooks/useMediaQuery';
import { spin, spinEase, spinMs } from '../../utils/firstPlayer';
import { Link } from 'react-router';
import { compactMainClass, compactQuietClass } from '../formClasses';
import { ClockIcon } from '../TimerIcons';
import { panelClass, timerMainClass } from '../timerClasses';
import Confetti from './Confetti';
import { resultWords, teamClass, teamInkClass, teamName, type PanelProps } from './panelTypes';
import { must } from '../../../shared/must.ts';

const SIZE = 340;
const R = 150;
const C = SIZE / 2;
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
 * The wheel: a slice per player, spinning 3.5–7 seconds, varying, ticking past the pointer and chiming. Team colors, or
 * six in turn. Reduced motion jumps to the result. Frames are hand-driven, not CSS, so ticks align with slices.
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
  // A team game picks a team: one slice each, so slice i is team i.
  const split = teams > 0 ? Array.from({ length: players }, (_, i) => i) : null;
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
    const duration = spinMs(random);
    const rest = angle.current % 360;
    setWinner(null);
    const finish = () => {
      turnTo(pick.degrees % 360);
      setSpinning(false);
      setWinner(pick.index);
      onPicked?.();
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
      const t = Math.min(1, (now - began) / duration);
      const eased = spinEase(t);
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
  if (winner !== null)
    words = split ? `${teamName(teamNames, winner)} goes first` : resultWords(winner, null, names, teamNames);
  const afterPick = winner !== null && timerHref !== undefined;
  return (
    <>
      <div className={`${panelClass} justify-center gap-4`}>
        {split && (
          <ul className="flex flex-wrap justify-center gap-2">
            {Array.from({ length: teams }, (_, t) => (
              <li
                key={t}
                className={`rounded-full px-3.5 py-1.5 text-[14px] font-semibold shadow-(--shadow-sm) ${teamClass(t)} ${teamInkClass(t, 'text')}`}
              >
                {teamName(teamNames, t)}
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
                // Team games: team colors; individuals cycle six. Others dim once one wins.
                const colour = split ? must(split[i]) : i;
                const faded = !split && winner !== null && winner !== i;
                const fill = must((faded ? TEAM_DIM : TEAM_FILLS)[colour % TEAM_FILLS.length]);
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
                      y={ty + (small ? 8 : 10.8)}
                      data-cx={tx}
                      data-cy={ty}
                      textAnchor="middle"
                      fontSize={small ? 22 : 30}
                      fontWeight="700"
                      className={ink}
                    >
                      {split ? 'ABCDEF'[i] : i + 1}
                    </text>
                  </g>
                );
              })}
            </g>
            <circle cx={C} cy={C} r="22" strokeWidth="3" className="fill-surface stroke-text" />
            <path d={`M${C - 12} 4 L${C + 12} 4 L${C} 28 Z`} className="fill-text" />
          </svg>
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
            onClick={go}
            disabled={spinning}
          >
            {spinning ? 'Spinning…' : afterPick ? 'Spin again' : 'Spin'}
          </button>
          {afterPick && (
            <Link
              to={timerHref}
              className={compactMainClass}
              data-lint-ok="thumb-zone: kept as it is. Jess replied Approved to this exception (jbhirsh/ci#399)"
            >
              <ClockIcon /> Start the timer
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
