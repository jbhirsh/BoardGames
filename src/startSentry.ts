// main.tsx's first import, so errors (client/sentry.ts) are caught before app modules run, even
// load-time crashes.
import { startSentry } from './client/sentry';

startSentry();
