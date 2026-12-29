import type { Game } from '../../data/types';
import { playDay, type ShownPlay } from '../../utils/playLog';
import { playGameOf } from '../../utils/playGames';
import { nameKey } from '../../utils/playerNames';
import { firstPlaysWords, resultWords } from '../../utils/playStats';
import { ArtGlow, BoxArt, Meeple, panelClass } from './statsParts';
import LogPlayButton from './LogPlayButton';

// How the first boxes lean on each other, up to four.
const LEANS = ['-rotate-9', 'translate-y-0.75 rotate-4', 'translate-y-0.75 -rotate-4', 'rotate-10'];

/** The first few plays, before there's enough to count: their boxes, then each with who won. */
export default function FirstPlays({
  plays,
  collection,
  people,
  today,
  onLog,
}: {
  plays: readonly ShownPlay[];
  collection: readonly Game[];
  people: readonly string[];
  today: string;
  onLog: () => void;
}) {
  const first = [...plays].reverse().map((play) => ({ play, game: playGameOf(collection, play.gameId, play.part) }));
  return (
    <>
      <section aria-label="Plays so far" className="relative rounded-panel text-white shadow-(--shadow-md)">
        <ArtGlow src={first[0]?.game.img} />
        <div className="relative px-4.5 pt-5 pb-4.5">
          <h2 className="text-[30px] leading-[1.12] font-extrabold tracking-[-0.5px] text-balance">
            {firstPlaysWords(plays)}
          </h2>
          <p className="mt-2 text-[16px] leading-[1.4]">
            {first.length > 0
              ? "A lovely start. Here's every box you've opened so far."
              : 'Log a game when the box goes back on the shelf, and see who wins here.'}
          </p>
          {first.length > 0 && (
            <div
              className="mt-5 flex h-30.5 items-end justify-center border-b-3 border-white/55 px-1.75 pb-1.75"
              aria-hidden="true"
            >
              {first.map(({ play, game }, i) => (
                <BoxArt
                  key={play.id}
                  src={game.img}
                  className={`-mx-1.75 aspect-square w-24 min-w-0 shrink! animate-tier-drop rounded-control shadow-(--shadow-box) motion-reduce:animate-none ${LEANS[i]}`}
                />
              ))}
            </div>
          )}
          <LogPlayButton onLog={onLog} />
        </div>
      </section>
      {first.length > 0 && (
        <section aria-label="The first plays" className={`${panelClass} self-start px-4 py-1 max-sm:-mt-1`}>
          <ul className="divide-y divide-border">
            {first.map(({ play, game }) => (
              <li key={play.id} className="flex items-center gap-3 py-2.5">
                <BoxArt src={game.img} className="size-11 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] leading-[1.3] font-semibold text-dark">{game.name}</p>
                  <p className="text-[14px] wrap-break-word text-text2">{resultWords(play, game.coop === true)}</p>
                </div>
                <span className="flex flex-none pl-2.75" aria-hidden="true">
                  {play.players
                    .filter((p) => p.won)
                    .slice(0, 4)
                    .map((p, i) => (
                      <Meeple key={i} index={people.indexOf(nameKey(p.name))} className="-ml-2.75 size-6" />
                    ))}
                </span>
                <span className="min-w-11 flex-none text-right text-[12px] text-text3">
                  {playDay(play.playedOn, today)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
