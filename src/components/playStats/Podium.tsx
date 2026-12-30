import { useState } from 'react';
import { countOf } from '../../utils/playLog';
import { bestGame, crownWords, standings, type PlayedGame, type Standing } from '../../utils/playStats';
import { BoxArt, Meeple, panelClass, panelTitleClass } from './statsParts';
import { must } from '../../../shared/must.ts';

/** The podium's steps by how many people have more wins: gold, silver, bronze, and the floor's edge. */
const STEPS = [
  { step: 'h-28 bg-(image:--podium-1) text-(--podium-1-ink)', meeple: 'size-14.5' },
  { step: 'h-22 bg-(image:--podium-2) text-(--podium-2-ink)', meeple: 'size-12.5' },
  { step: 'h-17.5 bg-(image:--podium-3) text-(--podium-3-ink)', meeple: 'size-11.5' },
  { step: 'h-13.5 bg-bg3 text-text', meeple: 'size-10.5' },
];
/** Where the first four stand, left to right: second, first, third, fourth. */
const PLACES = [1, 0, 2, 3];

const CONFETTI = ['fill-win', 'fill-blue-fill', 'fill-team-text-2', 'fill-team-text-4', 'fill-team-text-3'];
/** Confetti falling clear of the crown: across from the podium's middle, down, and turned by. */
const PIECES = [
  [-160, 6, 0],
  [-137, 5, 53],
  [-99, 14, 86],
  [-155, 38, 92],
  [48, 13, 38],
  [87, 15, 61],
  [112, 19, 137],
  [51, 44, 45],
  [89, 44, 160],
  [152, 30, 65],
  [130, 58, 99],
];

/** The confetti, on a sheet laid over the whole podium. */
function Confetti() {
  return (
    <svg className="pointer-events-none absolute -inset-2 size-[calc(100%+16px)]" aria-hidden="true">
      <svg className="overflow-visible" x="50%">
        {PIECES.map(([x, y, turn], i) => (
          <rect
            key={x}
            className={CONFETTI[i % CONFETTI.length]}
            x={x}
            y={y}
            width="4"
            height={i % 3 ? 9 : 5}
            rx="1.5"
            transform={`rotate(${turn} ${x} ${y})`}
          />
        ))}
      </svg>
    </svg>
  );
}

function Crown() {
  return (
    <svg className="h-7.5 w-10.5" viewBox="0 0 42 30" aria-hidden="true">
      <path
        className="fill-win stroke-crown"
        d="M5 26 2 8l10 7L21 2l9 13 10-7-3 18z"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle className="fill-vote" cx="21" cy="19" r="2.6" />
      <circle className="fill-blue-fill" cx="12.5" cy="20.5" r="1.9" />
      <circle className="fill-blue-fill" cx="29.5" cy="20.5" r="1.9" />
    </svg>
  );
}

/** One person on the podium. Their name is a friend's, so it is only ever text here, never a label. */
function Place({ person, colour, on, onPick }: { person: Standing; colour: number; on: boolean; onPick: () => void }) {
  const { name, wins, played, rank } = person;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className="row-span-2 grid min-w-0 cursor-pointer grid-rows-subgrid rounded-lg text-center text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
    >
      <span className="flex flex-col items-center justify-end">
        {rank === 0 && wins > 0 && (
          <span className="relative -mb-0.75 flex-none">
            <Crown />
          </span>
        )}
        <Meeple index={colour} className={`-mb-0.5 ${must(STEPS[rank]).meeple}`} />
        <span
          className={`flex w-full flex-none animate-step-rise flex-col items-center rounded-t-lg pt-1.75 shadow-(--shadow-step) ${must(STEPS[rank]).step}`}
        >
          <span className="text-[30px] leading-none font-extrabold tracking-[-1px]">{wins}</span>{' '}
          <span className="mt-px text-[12px] font-semibold">{wins === 1 ? 'win' : 'wins'}</span>
        </span>
      </span>{' '}
      <span className="block border-t-2 border-text pt-2 pb-1.5">
        <span
          className={`inline-block max-w-full rounded-xl px-1.5 py-px text-[14px] font-bold wrap-anywhere ${on ? 'bg-text text-bg' : ''}`}
        >
          {name}
        </span>{' '}
        <span className="mt-0.5 block text-[12px] text-text2">of {countOf(played, 'game')}</span>
      </span>
    </button>
  );
}

/** Who wins, on a podium: everyone's wins but the co-op ones, and the picked person's best game. */
export default function Podium({ games, people }: { games: readonly PlayedGame[]; people: readonly string[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const versus = games.filter((g) => !g.game.coop);
  const plays = versus.flatMap((g) => g.plays);
  if (plays.length === 0) return null;
  const ranked = standings(plays);
  const who = ranked.find((p) => p.key === picked) ?? ranked[0];
  const best = bestGame(must(who).key, versus);
  return (
    <section aria-label="Who wins" className={`${panelClass} overflow-hidden shadow-(--shadow-md) max-sm:mt-4`}>
      <div className="relative px-4 pt-4.5 pb-4">
        <h2 className={`${panelTitleClass} text-center text-balance wrap-break-word`}>{crownWords(ranked)}</h2>
        <p className="mt-1 text-center text-[14px] text-text2">
          Across {countOf(plays.length, 'game')}
          {versus.length < games.length && ', co-op aside'}
        </p>
        <div className="relative mt-4 grid auto-cols-fr grid-flow-col grid-rows-[1fr_auto] gap-x-2">
          {must(ranked[0]).wins > 0 && <Confetti />}
          {PLACES.flatMap((i) => ranked[i] ?? []).map((p) => (
            <Place
              key={p.key}
              person={p}
              colour={people.indexOf(p.key)}
              on={p === who}
              onPick={() => setPicked(p.key)}
            />
          ))}
        </div>
        <div aria-live="polite" className="mt-3 flex min-h-17 items-center gap-3 rounded-xl bg-bg2 px-3 py-2.5">
          {best ? (
            <>
              <BoxArt src={best.game.img} className="size-12 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] leading-[1.3] font-semibold wrap-break-word text-dark">
                  {must(who).name} wins most at {best.game.name}
                </p>
                <p className="text-[14px] text-text2">
                  Won {best.wins} of {best.played}
                </p>
              </div>
            </>
          ) : (
            <p className="flex-1 text-center text-[14px] wrap-break-word text-text2">
              {must(who).name}'s first win here is still to come
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
