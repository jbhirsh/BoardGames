import './startSentry';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
// The DOM's own, which can draw a navigation at once (the filters' address, useFilterUrlSync).
import { RouterProvider } from 'react-router/dom';
import App, { HomePage } from './App';
import {
  RulesPage,
  ScoreCalculatorPage,
  TimerPage,
  FirstPlayerPage,
  SignInPage,
  EmailedDecisionPage,
  PollPage,
  WishPage,
  PlaysPage,
  PlayStatsPage,
  DustyShelfPage,
  HogwartsCampaignPage,
} from './lazyPages';
import NotFoundPage, { RouteError } from './components/NotFoundPage';
import PageFrame from './components/PageFrame';
import RouteFallback, { RulesFallback } from './components/RouteFallback';
import { AuthProvider } from './context/AuthContext';
import { WishlistProvider } from './context/WishlistContext';
import { CAMPAIGN_TITLE } from './data/hogwartsCampaign';
import { SIGN_IN_INTRO, SIGN_IN_TITLE } from './data/signIn';
import { appRoutes } from './routes';
import { askGamesEarly } from './client/gamesQuery';
import { captureException } from './client/sentry';
import { reportWorkerFailures } from './client/swFailures';
import { reportArtFailures } from './client/loadFailures';
import { opensFirstPlayer, opensRulesPage, opensScorePad, opensTimer } from './utils/subPages';

// The app's entry: error reporting (./startSentry), then routes.ts's router. Home and not-found are in
// the main bundle, the rest lazy (lazyPages.ts). /sign-in is bookmarked, unlinked. It, emailed links and
// score pads have AuthProviders. /poll/:id is secret (routes.ts).

// The games query, which every page's collection waits for, asked now
// rather than from GamesProvider's effect after the first render.
askGamesEarly();

/** The stats page's Back link goes to the log it counts. */
const BACK_TO_PLAYS = { to: '/plays', label: 'Plays' };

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
        <PageFrame
          fallback={<RouteFallback title="Table Timer" />}
          opens={({ slug }, games) => opensTimer(slug, games)}
        >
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
      // What the play log adds up to; the owner's alone, as the log is.
      stats: (
        <AuthProvider remembered>
          <PageFrame fallback={<RouteFallback title="Play stats" desc="" art={false} />} back={BACK_TO_PLAYS}>
            <PlayStatsPage />
          </PageFrame>
        </AuthProvider>
      ),
      shelf: (
        <AuthProvider remembered>
          <PageFrame fallback={<RouteFallback title="The dusty shelf" desc="" art={false} />}>
            <DustyShelfPage />
          </PageFrame>
        </AuthProvider>
      ),
      campaign: (
        // As /plays: the owner's alone.
        <AuthProvider remembered>
          <PageFrame fallback={<RouteFallback title={CAMPAIGN_TITLE} desc="" />}>
            <HogwartsCampaignPage />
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

// Box art that fails to load reaches Sentry too, from the first picture on.
reportArtFailures();

// React's self-recovered errors reach Sentry too (#358).
createRoot(document.getElementById('root')!, {
  onRecoverableError: (error) => captureException(error, { tags: { kind: 'recoverable' } }),
}).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
