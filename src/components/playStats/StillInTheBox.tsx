import type { ReactNode } from 'react';
import { playDay, playsCount } from '../../utils/playLog';
import { MOST_PLAYED_AT, PODIUM_AT, type unlocked } from '../../utils/playStats';
import { MEEPLE, Meeple, panelClass, panelTitleClass } from './statsParts';

const ghostClass = 'fill-none stroke-text3';

function TowersPicture() {
  return (
    <svg
      className={`h-19 w-20 ${ghostClass}`}
      viewBox="0 0 80 76"
      strokeWidth="1.8"
      strokeDasharray="4 3.5"
      aria-hidden="true"
    >
      {[
        [5, 14],
        [31, 34],
        [56, 44],
      ].map(([x, y]) => (
        <rect key={x} x={x} y={y} width="20" height="20" rx="3" />
      ))}
      {[
        [4, 37],
        [6, 47],
        [4, 57],
        [4, 67],
        [30, 57],
        [29, 67],
        [55, 67],
      ].map(([x, y]) => (
        <rect key={`${x} ${y}`} x={x} y={y} width="22" height="7" rx="2" />
      ))}
    </svg>
  );
}

function PodiumPicture() {
  return (
    <svg
      className={`h-20 w-21 ${ghostClass}`}
      viewBox="0 0 84 80"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path strokeDasharray="4 3.5" d="M4 80V58h24v22M28 58V46h28v34M56 64h24v16" />
      <path d={MEEPLE} strokeWidth="5" transform="translate(5.5 36) scale(.33)" />
      <path d={MEEPLE} strokeWidth="4.6" transform="translate(30 21) scale(.38)" />
      <path d={MEEPLE} strokeWidth="5" transform="translate(57.5 42) scale(.33)" />
      <path className="stroke-crown" d="m34 19-2-10 5.5 4L42 5l4.5 8L52 9l-2 10z" />
    </svg>
  );
}

function ShelfPicture() {
  return (
    <svg
      className={`h-22 w-23 ${ghostClass}`}
      viewBox="0 0 92 88"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 74h84M12 74v8M80 74v8" />
      <path
        strokeDasharray="4 3.5"
        d="M14 42a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v32H14zM30 34a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v40H30zM47 43l11-3.5 11 33L58 76z"
      />
      <path strokeWidth="1.2" d="M92 4 62 9M92 4 70 24M92 4l-8 30M72 8q0 8 6 9M78 17q7 2 9 6" />
    </svg>
  );
}

/** One view the log hasn't opened yet: what it will show, how far along it is, and what opens it. */
function Locked({
  picture,
  title,
  line,
  when,
  plays = 0,
  goal = 0,
  people = 1,
}: {
  picture: ReactNode;
  title: string;
  line: string;
  when: string;
  plays?: number;
  goal?: number;
  people?: number;
}) {
  return (
    <section aria-label={title} className={`${panelClass} flex items-center gap-3.5 p-3.5`}>
      <div className="flex h-22 w-23 flex-none items-end justify-center overflow-hidden rounded-xl bg-bg2">
        {picture}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-[14px] leading-[1.3] font-bold text-dark">{title}</h3>
        <p className="mt-1 mb-2 text-[14px] leading-[1.35] text-text2">{line}</p>
        {goal > 0 && (
          <div className="mb-2 flex flex-wrap gap-1" aria-hidden="true">
            {Array.from({ length: goal }, (_, i) =>
              i < plays ? (
                <Meeple key={i} index={i % people} className="size-4" />
              ) : (
                <svg key={i} className={`size-4 ${ghostClass}`} viewBox="0 0 64 64">
                  <path d={MEEPLE} strokeWidth="5" />
                </svg>
              ),
            )}
          </div>
        )}
        <p className="text-[14px] font-semibold text-gold-text">{when}</p>
      </div>
    </section>
  );
}

const toGo = (goal: number, plays: number) => playsCount(goal - plays).replace(' ', ' more ') + ' to go';

/** The views still to open as the log grows, each saying what opens it. Nothing once all have. */
export default function StillInTheBox({
  plays,
  people,
  open,
  today,
}: {
  plays: number;
  /** How many people have played: the meeples take turns in their colours. */
  people: number;
  open: ReturnType<typeof unlocked>;
  today: string;
}) {
  // The podium opens after most played, so it stands for both.
  if (open.podium && open.dusty) return null;
  const crowd = Math.max(1, people);
  return (
    <div className="max-sm:mt-3.5 sm:col-span-2">
      <h2 className={panelTitleClass}>Still in the box</h2>
      <p className="mt-1 mb-3.5 text-[14px] text-text2">These open as you log more games</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {!open.mostPlayed && (
          <Locked
            picture={<TowersPicture />}
            title="Most played"
            line="A tower of boxes, one for each play"
            when={toGo(MOST_PLAYED_AT, plays)}
            plays={plays}
            goal={MOST_PLAYED_AT}
            people={crowd}
          />
        )}
        {!open.podium && (
          <Locked
            picture={<PodiumPicture />}
            title="The winners' podium"
            line="Who takes the crown, and at which game"
            when={toGo(PODIUM_AT, plays)}
            plays={plays}
            goal={PODIUM_AT}
            people={crowd}
          />
        )}
        {!open.dusty && (
          <Locked
            picture={<ShelfPicture />}
            title="The dusty shelf"
            line="Games that haven't been out for a while"
            when={open.dustyOn ? `Opens ${playDay(open.dustyOn, today)}` : 'Opens a month after the first play'}
          />
        )}
      </div>
    </div>
  );
}
