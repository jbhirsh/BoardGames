import CoverCarousel from './CoverCarousel';
import { homeHeroClass, homeHeroTitleClass } from './heroClasses';

/**
 * The page's title over a moving row of box covers. `want` is true while
 * the Own/Want toggle shows the wishlist, which is where a shared wishlist
 * link lands: a subtitle then speaks to the friend who opened it, and the
 * covers are the wishlist's. The collection has no subtitle. The
 * covers run small under it on a phone (heroClasses.ts), so four games show
 * under Safari's bars where three did.
 */
export default function Hero({ want }: { want: boolean }) {
  return (
    <header className={`${homeHeroClass} border-b border-border`}>
      <h1 className={homeHeroTitleClass}>
        Our <em className="text-blue italic">Game</em> Room
      </h1>
      <CoverCarousel want={want} />
    </header>
  );
}
