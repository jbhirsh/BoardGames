// Sentry replay (rrweb), a third of its weight. instrument.ts imports it only after an error,
// keeping it out of the main bundle.
export { replayIntegration } from '@sentry/react';
