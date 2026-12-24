import CoverCarousel from './CoverCarousel';
import { homeHeroClass, homeHeroTitleClass } from './heroClasses';

/**
 * Title over moving covers. `want` (shared wishlist links) adds a subtitle
 * and wishlist covers. Covers are small on phones: four show under Safari's
 * bars.
 */
export default function Hero({ want }: { want: boolean }) {
  return (
    <header className={`${homeHeroClass} border-b border-border`}>
      <h1 className={homeHeroTitleClass}>
        Our <span className="text-blue">Game</span> Room
      </h1>
      <CoverCarousel want={want} />
    </header>
  );
}
