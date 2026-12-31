import { useId, useState } from 'react';
import { ChevronIcon } from '../Icons';
import { countOf, playDay } from '../../utils/playLog';
import { championWords, placeWords, tierHeight, towerTiers, type PlayedGame } from '../../utils/playStats';
import { ArtGlow, BoxArt, panelClass } from './statsParts';
import { must } from '../../../shared/must.ts';

// Each tower's cover tilts its own way, and its boxes sit a little out of line.
const TILTS = ['-rotate-3', 'rotate-[2.5deg]', '-rotate-2', 'rotate-4'];
const NUDGES = [0, 3, -2, 1, -3, 2, 0, -1, 3, -2];

/** One game's tower: a box lying flat for each play, its cover standing on top. */
function Tower({
  played,
  at,
  tallest,
  on,
  onPick,
}: {
  played: PlayedGame;
  at: number;
  tallest: number;
  on: boolean;
  onPick: () => void;
}) {
  const { game, plays } = played;
  const tiers = towerTiers(plays.length, tallest);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className="row-span-2 grid min-w-0 cursor-pointer grid-rows-subgrid rounded-lg text-center text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      <span className="flex min-h-32.5 flex-col items-center justify-end border-b-3 border-white/55" aria-hidden="true">
        <BoxArt
          src={game.img}
          className={`mb-px aspect-square w-[calc(100%-18px)] max-w-15.5 rounded-lg shadow-(--shadow-box) ${TILTS[at]} ${on ? 'ring-3 ring-white' : ''}`}
        />
        {Array.from({ length: tiers }, (_, i) => (
          <span
            key={i}
            className="relative mt-px block w-[calc(100%-12px)] max-w-17 flex-none animate-tier-drop overflow-hidden rounded-[3px] bg-art-matte shadow-(--shadow-tier) motion-reduce:animate-none"
            style={{
              height: tierHeight(tallest),
              translate: `${NUDGES[(i * 3 + at) % 10]}px`,
              animationDelay: `${(tiers - i) * 0.03}s`,
            }}
          >
            {game.img && (
              <img
                className="size-full object-cover"
                src={game.img}
                alt=""
                style={{ objectPosition: `50% ${((i * 37 + at * 11) % 90) + 5}%` }}
              />
            )}
            <span className="absolute inset-0 rounded-[3px] shadow-(--shadow-tier-edge)" />
          </span>
        ))}
      </span>
      <span className="block pt-2">
        <span className="block text-[22px] leading-[1.1] font-bold">
          {plays.length} <span className="sr-only">{plays.length === 1 ? 'play' : 'plays'} of</span>
        </span>{' '}
        <span
          className={`mt-0.5 block text-[14px] leading-tight tracking-[-0.5px] wrap-anywhere sm:tracking-[0px] ${on ? 'font-bold' : ''}`}
        >
          {game.name}
        </span>
      </span>
    </button>
  );
}

/** Most played: the four tallest towers, the picked game over them, and every game's count behind a button. */
export default function MostPlayed({ games, today }: { games: readonly PlayedGame[]; today: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const chosen = games.find((g) => g.key === picked) ?? games[0];
  const tallest = must(games[0]).plays.length;
  return (
    <div>
      <section aria-label="Most played" className="relative rounded-panel text-white shadow-(--shadow-md)">
        <ArtGlow src={must(chosen).game.img} />
        <div className="relative p-4.5 pb-4">
          <div className="flex min-h-26 items-start gap-3" aria-live="polite">
            <div className="min-w-0 flex-1">
              <h2>
                <span className="block text-[14px] font-bold">{placeWords(games, must(chosen))}</span>{' '}
                <span className="mt-1 block text-[30px] leading-[1.1] font-extrabold tracking-[-0.5px] text-balance wrap-break-word">
                  {must(chosen).game.name}
                </span>
              </h2>
              <p className="mt-2 text-[14px] leading-[1.4]">
                {championWords(must(chosen))}Last out{' '}
                {playDay(must(must(chosen).plays[0]).playedOn, today).replace('Today', 'today')}.
              </p>
            </div>
            <p className="flex-none text-right">
              <span className="block text-[72px] leading-[0.86] font-extrabold tracking-[-3px] tabular-nums">
                {must(chosen).plays.length}
              </span>
              <span className="mt-2 block text-[14px] font-semibold">
                {must(chosen).plays.length === 1 ? 'play' : 'plays'}
              </span>
            </p>
          </div>
          <div className="-mx-3 mt-4.5 grid auto-cols-fr grid-flow-col grid-rows-[1fr_auto] sm:mx-0">
            {games.slice(0, TILTS.length).map((g, i) => (
              <Tower
                key={g.key}
                played={g}
                at={i}
                tallest={tallest}
                on={g === chosen}
                onPick={() => setPicked(g.key)}
              />
            ))}
          </div>
        </div>
      </section>

      <section aria-label="Every game played" className={`${panelClass} mt-3 overflow-hidden`}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
          className="flex min-h-13 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-[14px] text-blue focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
        >
          <span className="flex-1">
            {open
              ? 'Hide the list'
              : games.length === 1
                ? 'See the game we played'
                : `See all ${countOf(games.length, 'game')} we've played`}
          </span>
          <ChevronIcon open={open} />
        </button>
        <ul id={listId} hidden={!open} className="px-4 pb-2.5">
          {games.map(({ key, game, plays }) => (
            <li key={key} className="flex items-center gap-3 border-t border-border py-2">
              <BoxArt src={game.img} className="size-10 rounded-lg" />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold text-dark">{game.name}</div>
                <div
                  className="mt-1.25 h-2 rounded-r-sm bg-blue-fill"
                  style={{ width: `${(plays.length / tallest) * 100}%` }}
                />
              </div>
              <div className="text-[14px] font-bold text-dark tabular-nums">
                {plays.length} <span className="sr-only">{plays.length === 1 ? 'play' : 'plays'}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
