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
import RouteAnnouncer from './components/RouteAnnouncer';
import InstantRouteScroll from './components/InstantRouteScroll';
import { Analytics } from '@vercel/analytics/react';
import { withoutToken } from './utils/emailedLinks';

export function HomePage() {
  // Measured here, not inside FilterBar, so ActiveTags counts toward the offset.
  const stickyRef = useRef<HTMLDivElement>(null);
  useStickyOffset(stickyRef);
  // Only the Own/Want choice, so a filter change doesn't redraw the page.
  const { collection } = useFilterLayout();
  // On phones active tags repeat the Filters count, so scroll away
  // instead of sticking.
  const isPhone = useIsPhone();

  // Both sections stay mounted, so the Own/Want toggle never refetches.
  // The session check is here: only this page, /sign-in and emailed links
  // need it.
  return (
    <AuthProvider>
      <WishlistProvider>
        <title>The Game Room</title>
        {/*
         * On phones the page at least fills the screen, keeping the bottom
         * bar down when the list is short.
         */}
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
 * The shell round every page: games query (GamesProvider), URL-mirrored
 * filters, scroll restoration and Vercel Analytics. InstantRouteScroll must
 * come just before ScrollRestoration. Analytics never records emailed-link
 * tokens. PlayLogProvider (#627) wraps all so offline plays keep sending.
 */
export default function App() {
  return (
    <GamesProvider>
      <PlayLogProvider>
        <FilterProvider>
          <InstantRouteScroll />
          <ScrollRestoration />
          <RouteAnnouncer />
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
