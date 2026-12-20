import './index.css';
import { useRef } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';
import { FilterProvider } from './context/FilterContext';
import { GamesProvider } from './context/GamesContext';
import { PlayLogProvider } from './context/PlayLogContext';
import { WishlistProvider } from './context/WishlistContext';
import { AuthProvider } from './context/AuthContext';
import { useStickyOffset } from './hooks/useStickyOffset';
import { useFilterLayout } from './context/useFilter';
import { useIsPhone } from './hooks/useIsPhone';
import Hero from './components/Hero';
import FilterBar from './components/FilterBar/FilterBar';
import ActiveTags from './components/ActiveTags';
import GameCollection from './components/GameCollection';
import Wishlist from './components/Wishlist';
import PhoneNav from './components/PhoneNav';
import InstantRouteScroll from './components/InstantRouteScroll';
import { Analytics } from '@vercel/analytics/react';
import { withoutToken } from './utils/emailedLinks';

export function HomePage() {
  // Measured here, not inside FilterBar, so ActiveTags counts toward the offset.
  const stickyRef = useRef<HTMLDivElement>(null);
  useStickyOffset(stickyRef);
  // Only the Own/Want choice, so a filter change doesn't redraw the page.
  const { collection } = useFilterLayout();
  // On a phone the active tags repeat what the Filters button counts, so
  // they scroll away with the page rather than taking a sticky row.
  const isPhone = useIsPhone();

  // Both sections stay mounted and the Own/Want toggle (on a phone, the
  // bar along the bottom) hides one, so a toggle never refetches. The
  // session check lives here rather than in App: only this page, /sign-in
  // and the emailed links' pages read it.
  return (
    <AuthProvider>
      <WishlistProvider>
        <title>The Game Room</title>
        {/* On a phone the page fills the screen at least, its list taking the
            room, so the bar along the bottom stays at the screen's foot when
            the list is short (no matches, a narrow filter). */}
        <div className="clip-wrap flex min-h-[calc(100svh-env(safe-area-inset-top,0px))] flex-col overflow-x-clip sm:block sm:min-h-0">
          <Hero want={collection === 'want'} />
          <div
            className="sticky-header sticky top-[env(safe-area-inset-top,0px)] z-200"
            ref={stickyRef}
            data-sticky-header
          >
            <FilterBar />
            {!isPhone && <ActiveTags />}
          </div>
          {isPhone && <ActiveTags />}
          <div className="mx-auto w-full max-w-340 flex-1 px-gutter pt-3.5 pb-12 sm:pt-7">
            <GameCollection hidden={collection !== 'own'} />
            <Wishlist hidden={collection !== 'want'} />
          </div>
          {/* Last, so its sticky bottom holds it on screen down the page. */}
          {isPhone && <PhoneNav />}
        </div>
      </WishlistProvider>
    </AuthProvider>
  );
}

/**
 * The layout shell around every page: the games query (GamesProvider,
 * whose answer the collection's difficulty and awards and the wishlist
 * come from), the filter store (FilterProvider,
 * mirrored to the URL so a view can be shared and Back restores it), scroll
 * restoration with smooth scrolling held off while the router moves the
 * page (InstantRouteScroll, which must come just before ScrollRestoration),
 * and Vercel Analytics, which never records an emailed link's token. The
 * owner's play log (PlayLogProvider, #627) is round them all, as a play saved
 * offline goes on waiting to be sent whatever page is open.
 */
export default function App() {
  return (
    <GamesProvider>
      <PlayLogProvider>
        <FilterProvider>
          <InstantRouteScroll />
          <ScrollRestoration />
          {/* The page's one main landmark, which takes no box of its own: each page lays itself out. */}
          <main className="contents">
            <Outlet />
          </main>
          <Analytics beforeSend={(event) => ({ ...event, url: withoutToken(event.url) })} />
        </FilterProvider>
      </PlayLogProvider>
    </GamesProvider>
  );
}
