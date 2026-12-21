import './startSentry';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import App, { HomePage } from './App';
import {
  RulesPage,
  ScoreCalculatorPage,
  TimerPage,
  FirstPlayerPage,
  WordCheckerPage,
  SignInPage,
  EmailedDecisionPage,
  PollPage,
  WishPage,
  PlaysPage,
} from './lazyPages';
import NotFoundPage, { RouteError } from './components/NotFoundPage';
import PageFrame from './components/PageFrame';
import RouteFallback, { RulesFallback } from './components/RouteFallback';
import { AuthProvider } from './context/AuthContext';
import { WishlistProvider } from './context/WishlistContext';
import { SIGN_IN_INTRO, SIGN_IN_TITLE } from './data/signIn';
import { appRoutes } from './routes';
import { askGamesEarly } from './client/gamesQuery';
import { captureException } from './client/sentry';
import { reportWorkerFailures } from './client/swFailures';
import { opensFirstPlayer, opensRulesPage, opensScorePad, opensTimer } from './utils/subPages';

// The app's entry: error reporting first (./startSentry; client/sentry.ts
// fetches Sentry's SDK once the page is up), then the router, built from the
// route list in routes.ts (which also names the traces). Its pages:
//   /                    HomePage (App.tsx): the hero, the filter bar, then the
//                        collection or the wishlist
//   /rules/:slug/:part?  a game's rulebooks and the Rule Helper
//                        (components/RulesPage.tsx)
//   /timer/:slug         a game's table timer, data/timers.ts
//                        (components/TimerPage.tsx)
//   /first/:slug?        who goes first, a game's own or for any (components/FirstPlayerPage.tsx)
//   /score/:slug/:part?  the score pad for a game, or a game inside one (a
//                        deck's Hearts), in data/scoreCalculators.ts
//                        (components/ScoreCalculatorPage.tsx)
//   /word-checker        components/WordCheckerPage.tsx
//   /sign-in             the owner's sign-in, with Google or a passkey
//                        (components/SignInPage.tsx), which nothing on the
//                        site links to: the owner keeps it bookmarked
//   /approve, /deny      where a suggestion email's links lead
//                        (components/EmailedDecisionPage.tsx)
//   /wish/:id            a wishlist game's own page (components/WishPage.tsx)
//   /plays               the owner's play log (components/PlaysPage.tsx), which
//                        a game's Log a play sheet links to; the not-found page for anyone else
//   /poll/:id            a game night poll (components/PollPage.tsx): its id is
//                        the link, so it is no-referrer, noindex and scrubbed
//                        from analytics and Sentry (see vercel.json, routes.ts)
// The emailed links' pages read with a query and act only when their button
// is pressed, since mail scanners follow every link. They and /sign-in each
// sit in an AuthProvider (context/AuthContext.tsx), as the score pads do in a
// remembered one, which asks only in a browser that was the owner's (#627).
// Only the home page, and the not-found page the router's error page needs,
// are in the main bundle. The rest load on first open (lazyPages.ts) in their
// frame, the column and Back link (components/PageFrame.tsx), behind their
// header in grey (components/RouteFallback.tsx; the sign-in page's words come
// from data/signIn.ts for both), and code that won't load
// reaches RouteError (components/NotFoundPage.tsx), which reloads once.

// The games query, which every page's collection waits for, asked now
// rather than from GamesProvider's effect after the first render.
askGamesEarly();

const decision = (choice: 'approve' | 'deny') => (
  <AuthProvider>
    <PageFrame fallback={<RouteFallback title={choice === 'approve' ? 'Approve' : 'Deny'} art={false} />}>
      <EmailedDecisionPage />
    </PageFrame>
  </AuthProvider>
);

const router = createBrowserRouter(
  appRoutes(
    { element: <App />, errorElement: <RouteError /> },
    {
      home: <HomePage />,
      rules: (
        <PageFrame fallback={<RulesFallback />} opens={({ slug }, games) => opensRulesPage(slug, games)}>
          <RulesPage />
        </PageFrame>
      ),
      score: (
        // Remembered: it asks for the session only in a browser that was the owner's, for her play log.
        <AuthProvider remembered>
          <PageFrame
            fallback={<RouteFallback title="Score Calculator" />}
            opens={({ slug, part }, games) => opensScorePad(slug, part, games)}
          >
            <ScoreCalculatorPage />
          </PageFrame>
        </AuthProvider>
      ),
      timer: (
        <PageFrame fallback={<RouteFallback title="Table Timer" />} opens={({ slug }) => opensTimer(slug)}>
          <TimerPage />
        </PageFrame>
      ),
      first: (
        <PageFrame
          fallback={<RouteFallback title="Who goes first" art={false} />}
          opens={({ slug }, games) => opensFirstPlayer(slug, games)}
        >
          <FirstPlayerPage />
        </PageFrame>
      ),
      wordChecker: (
        <PageFrame fallback={<RouteFallback title="Word Checker" />}>
          <WordCheckerPage />
        </PageFrame>
      ),
      signIn: (
        <AuthProvider>
          <PageFrame fallback={<RouteFallback title={SIGN_IN_TITLE} desc={SIGN_IN_INTRO} art={false} narrow />}>
            <SignInPage />
          </PageFrame>
        </AuthProvider>
      ),
      approve: decision('approve'),
      deny: decision('deny'),
      poll: (
        <PageFrame fallback={<RouteFallback title="Game night" art={false} />}>
          <PollPage />
        </PageFrame>
      ),
      wish: (
        <AuthProvider>
          <WishlistProvider>
            <PageFrame fallback={<RouteFallback />}>
              <WishPage />
            </PageFrame>
          </WishlistProvider>
        </AuthProvider>
      ),
      plays: (
        // Remembered, as the score pads are: a visitor's page never asks for the session, and reads as not found.
        <AuthProvider remembered>
          <PageFrame fallback={<RouteFallback title="Plays" desc="" art={false} />}>
            <PlaysPage />
          </PageFrame>
        </AuthProvider>
      ),
      notFound: <NotFoundPage />,
    },
  ),
);

// Offline support (src/sw/sw.ts), for game nights with no signal. Production
// only: in dev it would serve yesterday's code over Vite's.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', reportWorkerFailures);
}

// React recovers from some errors by itself (a mismatch it re-renders past);
// they reach Sentry through client/sentry.ts like any other (#358).
createRoot(document.getElementById('root')!, {
  onRecoverableError: (error) => captureException(error, { tags: { kind: 'recoverable' } }),
}).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
