// The VITE_ variables the client reads, typed: vite/client's ImportMetaEnv
// gives any other name the type `any`.
interface ImportMetaEnv {
  /** Sentry's browser DSN; unset, the client reports nothing. */
  readonly VITE_SENTRY_DSN?: string;
}

/** Vercel's environment at build time (production, preview or development), null outside Vercel: vite.config.ts's define. */
declare const __VERCEL_ENV__: string | null;

// Set by the script in the page's head (index.html), before the app's code runs.
interface Window {
  gamesEarly?: Promise<Response> | undefined;
  startupTrace?: Record<string, string> | undefined;
}
