import { Link } from 'react-router';
import type { Game } from '../../data/types';
import { weeksAgo } from '../../utils/playStats';
import { ArrowRightSmallIcon } from '../PlayLogIcons';
import { panelTitleClass } from './statsParts';
import { svgMask } from '../../utils/svgMask';

/** The cobweb in the panel's corner, as a mask: scenery, not an icon beside the heading. */
const WEB_MASK = svgMask(
  92,
  92,
  '<path d="M92 0 8 14M92 0 26 50M92 0 60 78M92 0 86 88M34 10q0 18 9 27M43 37q14 4 25 22M68 59q8-2 19 8M54 6q0 13 6 20M60 26q10 3 17 14M77 40q5-1 12 4M73 3q0 7 4 9M77 12q6 1 10 8" fill="none" stroke="#000" stroke-width="1.2" stroke-linecap="round"/>',
);

const TILTS = ['-rotate-2', 'rotate-[1.5deg]', '-rotate-1'];

/** The games longest off the table, their covers faded, and for the owner the way to the dusty shelf. */
export default function MissingTable({
  games,
  today,
  shelf,
}: {
  games: readonly { game: Game; last: string }[];
  today: string;
  /** The dusty shelf's link, the owner's alone. */
  shelf: boolean;
}) {
  return (
    <section
      aria-label="Not played lately"
      className="relative overflow-hidden rounded-panel border border-border bg-dust-bg max-sm:mt-4"
    >
      <span
        className="absolute top-0 right-0 size-23 bg-(--stats-web)"
        style={{ maskImage: WEB_MASK }}
        aria-hidden="true"
      />
      <div className="relative px-4 pt-4.5">
        <h2 className={`${panelTitleClass} mr-19`}>Missing the table</h2>
        <p className="mt-1 mr-19 text-[14px] text-dust-text">
          {games.length > 0
            ? 'Longest since the last play, whatever you pick above'
            : "Every game we've logged has been out in the last two weeks"}
        </p>
        <ul className="mt-4.5 grid grid-cols-3 items-start gap-2.5 empty:hidden">
          {games.map(({ game, last }, i) => (
            <li key={game.slug} className="min-w-0">
              <span className={`relative block origin-bottom ${TILTS[i]}`} aria-hidden="true">
                <span className="block aspect-square overflow-hidden rounded-control bg-art-matte shadow-(--shadow-md)">
                  {game.img && (
                    <img
                      className="size-full object-cover brightness-102 grayscale-55 sepia-18 dark:brightness-86"
                      src={game.img}
                      alt=""
                    />
                  )}
                </span>
              </span>
              <p className="mt-2.5 text-[14px] leading-tight font-semibold wrap-break-word text-dark">{game.name}</p>
              <p className="text-[12px] text-dust-text">{weeksAgo(last, today)}</p>
            </li>
          ))}
        </ul>
      </div>
      {shelf ? (
        <Link
          to="/shelf"
          className="relative mt-4 flex min-h-13 items-center border-t border-border px-4 py-2 text-[14px] font-medium text-blue focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
        >
          <span className="flex-1">See the dusty shelf</span>
          <ArrowRightSmallIcon className="size-4" />
        </Link>
      ) : (
        <div className="h-4.5" />
      )}
    </section>
  );
}
