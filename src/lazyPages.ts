import { lazyPage as page } from './lazyPage';

// Lazy pages beyond home, with header placeholders (RouteFallback.tsx). The service worker saves
// them at install (vite.config.ts). Failed code reaches the error page, which reloads once
// (utils/chunkReload.ts); success resets that. Not-found is in the main bundle.

export const RulesPage = page(() => import('./components/RulesPage'));
export const ScoreCalculatorPage = page(() => import('./components/ScoreCalculatorPage'));
export const TimerPage = page(() => import('./components/TimerPage'));
export const FirstPlayerPage = page(() => import('./components/FirstPlayerPage'));
export const SignInPage = page(() => import('./components/SignInPage'));
export const EmailedDecisionPage = page(() => import('./components/EmailedDecisionPage'));
export const PollPage = page(() => import('./components/PollPage'));
export const WishPage = page(() => import('./components/WishPage'));
export const PlaysPage = page(() => import('./components/PlaysPage'));
export const PlayStatsPage = page(() => import('./components/PlayStatsPage'));
export const DustyShelfPage = page(() => import('./components/DustyShelfPage'));
