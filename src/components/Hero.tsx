import CoverCarousel from './CoverCarousel';
import type { Game } from '../data/types';
import { homeHeroClass, homeHeroTitleClass } from './heroClasses';

/**
 * Title over moving covers. `want` (shared wishlist links) adds a subtitle
 * and wishlist covers. Covers are small on phones: four show under Safari's
 * bars. A game night poll passes its own `games`,
 * so no other cover shows.
 */
export default function Hero({ want, games }: { want: boolean; games?: readonly Game[] }) {
  return (
    <header className={`${homeHeroClass} border-b border-border`}>
      <h1 className={homeHeroTitleClass}>
        Our <span className="text-blue">Game</span> Room
      </h1>
      <CoverCarousel want={want} games={games} />
    </header>
  );
}
