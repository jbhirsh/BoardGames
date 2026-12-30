import type { CSSProperties, ReactNode } from 'react';
import { GAME_WINDOWS, arch, type Hair, type Walk } from '../data/castleDrawing';
import { must } from '../../shared/must.ts';

// The people in the castle's lit windows. All are original figures, none of them a character of the books.

/** A limb or a stick of furniture: a rounded line. */
function Line({
  d,
  width,
  className = '',
  style,
}: {
  d: string;
  width: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <path
      className={`fill-none stroke-castle-figure ${className}`}
      style={style}
      d={d}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** A head and its hair, long or short. It is drawn as it sits, and `lift` raises it for someone standing. */
function Head({ hair, long = false, lift = 0 }: { hair: Hair; long?: boolean; lift?: number }) {
  const HAIR_CLASS: Record<Hair, string> = {
    brown: 'fill-castle-hair-brown',
    auburn: 'fill-castle-hair-auburn',
    black: 'fill-castle-hair-black',
    fair: 'fill-castle-hair-fair',
  };
  return (
    <g transform={`translate(0 ${-lift})`}>
      {long && <path className={HAIR_CLASS[hair]} d="M.8-18.5C-2.4-18.9-3.6-15.6-3.1-13.4L-3.9-11L-.8-12.4Z" />}
      <circle className="fill-castle-figure" cy="-15.6" r="2.2" />
      <path
        className={HAIR_CLASS[hair]}
        d={
          long
            ? 'M-2.3-15.8C-2.2-19 2-19 2.3-16.5C.8-16.9-.6-16.6-2.3-15.8Z'
            : 'M-2.4-15C-2.8-18.4 1-19.2 2.5-17.2L1.9-16.5C.4-16.9-1.2-16.4-1.4-14.9Z'
        }
      />
    </g>
  );
}

/** Where a figure stands in its room, facing right unless `left`. */
const place = (x: number, left: boolean, y = 0) => `translate(${x} ${y}) scale(${left ? -1 : 1} 1)`;

interface PersonProps {
  x: number;
  left?: boolean;
  hair: Hair;
  woman?: boolean;
  /** The arm, and whatever it holds. */
  arm?: ReactNode;
}

/** Someone on a chair. */
function Seated({ x, left = false, hair, woman = false, arm }: PersonProps) {
  return (
    <g transform={place(x, left)}>
      <Line d="M-3-12V0M-3-5.5H1.5V0" width={1} />
      <Line d="M-.5-6.2H3.6V0H5" width={woman ? 2.6 : 1.9} />
      <g className="animate-castle-breathe">
        <path className="fill-castle-figure" d="M-2-13.2H1.6L1.4-5.5H-1.8Z" />
        {arm}
        <Head hair={hair} long={woman} />
      </g>
    </g>
  );
}

/** Someone on their feet: a woman in a long dress, or a man on two legs. */
function Standing({ x, left = false, hair, woman = false, arm }: PersonProps) {
  return (
    <g transform={place(x, left)}>
      {!woman && <Line d="M-.9-6L-1.3 0M.9-6L1.5 0" width={1.3} />}
      <g className="animate-castle-breathe">
        <path
          className="fill-castle-figure"
          d={woman ? 'M-1-14.2H1.2L1.8-9.5L3.6 0H-3.6L-1.8-9.5Z' : 'M-2-14.2H2L1.7-6H-1.7Z'}
        />
        {arm}
        <Head hair={hair} long={woman} lift={1} />
      </g>
    </g>
  );
}

/** An arm that moves now and then, turning at the shoulder, `shoulder` above the floor. */
function Arm({
  motion,
  shoulder,
  delay = 0,
  children,
}: {
  motion: 'eat' | 'toast' | 'stir' | 'reach';
  shoulder: number;
  delay?: number;
  children: ReactNode;
}) {
  const ARM_MOTIONS = {
    eat: 'animate-castle-eat',
    toast: 'animate-castle-toast',
    stir: 'animate-castle-stir',
    reach: 'animate-castle-reach',
  };
  return (
    <g className={ARM_MOTIONS[motion]} style={{ transformOrigin: `0px ${-shoulder}px`, animationDelay: `${delay}s` }}>
      {children}
    </g>
  );
}

function Flame({ x, y, size, delay = 0 }: { x: number; y: number; size: number; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <g className="animate-castle-flick" style={{ animationDelay: `${delay}s` }}>
        <path className="fill-castle-fire" d="M0-5C1.6-2.6 2.6-1.4 2.2 0C1.7 1.4-1.7 1.4-2.2 0C-2.4-1.2-.8-2.4 0-5Z" />
        <path className="fill-castle-flame-core" d="M0-2.8C.9-1.5 1.3-.7 1 .2C.6.9-.6.9-1 .2C-1.2-.6-.3-1.6 0-2.8Z" />
      </g>
    </g>
  );
}

/** A cup raised in a toast. */
function Goblet() {
  return (
    <>
      <Line d="M0-13L2.6-12L4.3-15" width={1.2} />
      <path className="fill-castle-red stroke-castle-red" d="M3-18.2H5.6L5-16H3.6ZM4.3-16V-14.6" strokeWidth=".6" />
    </>
  );
}

/** A won game's window, opened wide on what goes on inside, with the game's number under it. */
export function GameRoom({ n }: { n: number }) {
  // What goes on in each game's room, Game 1 to Game 7.
  const scenes: readonly ReactNode[] = [
    // Supper by candlelight.
    <>
      <Line d="M-3.6-7H3.6M0-7V0" width={1.2} />
      <rect className="fill-castle-wax" x="-.5" y="-9.6" width="1" height="2.6" />
      <Flame x={0} y={-10.2} size={0.5} />
      <Seated
        x={-7}
        hair="brown"
        arm={
          <Arm motion="eat" shoulder={12}>
            <Line d="M0-12L2-9.2L4.6-9" width={1.2} />
          </Arm>
        }
      />
      <Seated
        x={7}
        left
        woman
        hair="auburn"
        arm={
          <Arm motion="eat" shoulder={12} delay={-1.7}>
            <Line d="M0-12L2-9.2L4.6-9" width={1.2} />
          </Arm>
        }
      />
    </>,
    // Reading by the fire.
    <>
      <path className="fill-castle-hearth" d="M2 0V-11Q6.5-16 11-11V0Z" />
      <path className="fill-castle-hearth-dark" d="M3.6 0V-8.5Q6.5-11.5 9.4-8.5V0Z" />
      <Flame x={5.4} y={-1.6} size={1} delay={-0.3} />
      <Flame x={7.6} y={-1.6} size={0.8} delay={-1.1} />
      <Seated
        x={-5}
        woman
        hair="brown"
        arm={
          <g className="animate-castle-breathe">
            <Line d="M0-12L1.6-8.6L4-9.4" width={1.2} />
            <path className="fill-castle-red" d="M3.2-12L6-11.2L5.4-8.4L2.8-9.2Z" />
          </g>
        }
      />
    </>,
    // Stirring a potion.
    <>
      <path className="fill-castle-cauldron" d="M1-7.5H10C10.5-3 8.5-1 5.5-1S.5-3 1-7.5Z" />
      <path className="stroke-castle-potion" d="M1-7.5H10" strokeWidth="1.4" />
      <Flame x={4} y={0.2} size={0.55} delay={-0.2} />
      <Flame x={7} y={0.2} size={0.55} delay={-0.9} />
      {[
        { x: 4, r: 1, delay: '0s' },
        { x: 7, r: 0.8, delay: '-1.4s' },
        { x: 5.6, r: 0.6, delay: '-2.6s' },
      ].map(({ x, r, delay }) => (
        <circle
          key={x}
          className="animate-castle-rise fill-castle-potion"
          style={{ animationDelay: delay }}
          cx={x}
          cy="-9"
          r={r}
        />
      ))}
      <Standing
        x={-4.5}
        woman
        hair="black"
        arm={
          <Arm motion="stir" shoulder={13}>
            <Line d="M0-13L3-10.5L8-8" width={1.2} />
          </Arm>
        }
      />
    </>,
    // A toast.
    <>
      <Standing
        x={-5}
        hair="black"
        arm={
          <Arm motion="toast" shoulder={13}>
            <Goblet />
          </Arm>
        }
      />
      <Standing
        x={5}
        left
        woman
        hair="fair"
        arm={
          <Arm motion="toast" shoulder={13} delay={-0.25}>
            <Goblet />
          </Arm>
        }
      />
    </>,
    // A game across the table.
    <>
      <Line d="M-3.6-7H3.6M0-7V0" width={1.2} />
      <path className="stroke-castle-wax" d="M-3-7.6H3" strokeWidth="1" strokeDasharray="1 1" />
      <Line d="M-1.6-8V-10M1.4-8V-9.4" width={1} />
      <Seated
        x={-7}
        woman
        hair="black"
        arm={
          <Arm motion="reach" shoulder={12}>
            <Line d="M0-12L2.4-10L5-9.6" width={1.2} />
          </Arm>
        }
      />
      <Seated x={7} left hair="auburn" arm={<Line d="M0-12L2-9L1.4-13.6" width={1.2} />} />
    </>,
    // Homework.
    <>
      <Line d="M-4-7H4M0-7V0" width={1.2} />
      <rect className="fill-castle-wax" x="2.5" y="-9.6" width="1" height="2.6" />
      <Flame x={3} y={-10.2} size={0.5} />
      <path className="fill-castle-wax" d="M-3-9L-.5-7.8L2-9V-8L-.5-6.8L-3-8Z" />
      <Seated
        x={-6}
        hair="fair"
        arm={
          <Arm motion="reach" shoulder={12} delay={-2}>
            <Line d="M0-12L2.4-8.6L4-8.4" width={1.2} />
          </Arm>
        }
      />
    </>,
    // At the telescope.
    <>
      <Line d="M4-9L2 0M4-9L7 0M4-9V0" width={0.9} />
      <Line d="M1-7.5L9.5-14" width={2.4} />
      <Standing
        x={-4}
        woman
        hair="auburn"
        arm={
          <Arm motion="reach" shoulder={13} delay={-1}>
            <Line d="M0-13L2.8-10L5-10.5" width={1.2} />
          </Arm>
        }
      />
      <Standing x={8} left hair="brown" />
    </>,
  ];
  const { cx, top } = must(GAME_WINDOWS[n - 1]);
  const outline = arch(0, -38, 28, 38);
  return (
    <g transform={`translate(${cx} ${top + 29})`}>
      <path className="fill-castle-lit stroke-castle-frame" d={outline} strokeWidth="1.8" />
      <clipPath id={`castle-room-${n}`}>
        <path d={outline} />
      </clipPath>
      <g clipPath={`url(#castle-room-${n})`}>
        <g transform="translate(0 -1.5) scale(1.15)">{scenes[n - 1]}</g>
      </g>
      <circle className="fill-castle-lit stroke-castle-frame" cy="3" r="8" strokeWidth="1.4" />
      <text className="fill-castle-lit-ink text-[12px] font-bold" y="7.2" textAnchor="middle">
        {n}
      </text>
    </g>
  );
}

/** Someone walking past a window of the great hall, their legs and arms swinging. */
export function Walker({ hall, left, woman, hair, seconds, delay }: Walk) {
  return (
    <g transform={place(hall, left, 290)}>
      <g
        className="animate-castle-walk"
        style={{ '--far': '12px', animationDuration: `${seconds}s`, animationDelay: `${delay}s` } as CSSProperties}
      >
        {['0s', '-1.1s'].map((stride) => (
          <Line
            key={stride}
            className="origin-[0px_-6px] animate-castle-step"
            style={{ animationDelay: stride }}
            d="M0-6L0 0H1.4"
            width={1.3}
          />
        ))}
        <g className="animate-castle-stride">
          <path
            className="fill-castle-figure"
            d={woman ? 'M-1-14.2H1.2L1.8-9.5L3.6-3H-3.6L-1.8-9.5Z' : 'M-2-14.2H2L1.7-6H-1.7Z'}
          />
          {['0s', '-1.1s'].map((swing) => (
            <Line
              key={swing}
              className="origin-[0px_-13px] animate-castle-step"
              style={{ animationDelay: swing }}
              d="M0-13L.4-7.5"
              width={1.2}
            />
          ))}
          <Head hair={hair} long={woman} lift={1} />
        </g>
      </g>
    </g>
  );
}
