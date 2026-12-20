// Sentry's SDK, set up when this module loads. Nothing imports it
// statically: src/client/sentry.ts fetches it once the page is up, so it
// builds into a chunk of its own, and reports through the two functions
// below, sending what was reported before it came.
//
// What it sends (#354):
//   - Every page load and navigation is traced, named by its route's
//     pattern (src/routes.ts) rather than its address (namePageLoad,
//     nameNavigation). The page load
//     continues the trace src/client/graphql.ts began at start-up, which the
//     page's first requests to the API carried before this loaded.
//   - Console warnings and errors go to Sentry as logs.
//   - DATA_COLLECTION, as the API's (api/_lib/sentry.ts), keeps personal
//     data out: no user, cookies, bodies or query strings, only the headers
//     listed, no GraphQL variables. An emailed link's page carries its token
//     in its address, so every span, log, event and breadcrumb also goes
//     through filterTokens, and span headers are cut to the exact names
//     listed (dataCollection's list matches by substring).
//   - A click's or an input's breadcrumb keeps the tapped element's labels
//     out (withoutNamedAttributes), as a pad's labels can name its players
//     (#626); replay already masks text, inputs and aria-labels.
import * as Sentry from '@sentry/react';
import type { ErrorEvent, Log, Span } from '@sentry/react';
import { endStartupTrace, startupPath } from './client/graphql';
import { routeName } from './routes';
import { withoutToken, filterTokens } from './utils/emailedLinks';
import { withoutNamedAttributes } from './utils/breadcrumbNames';

export { captureException } from '@sentry/react';

/** What a message report carries: its level, tags, extra data and the fingerprint that groups it. */
export interface MessageContext {
  level?: Sentry.SeverityLevel;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
  fingerprint?: string[];
}

/**
 * Reports something gone wrong that isn't an error thrown. It sends the
 * message as an event of its own, not Sentry's captureMessage, whose
 * synthetic stack trace gives the issue the title "<anonymous>" in place of
 * the message.
 */
export function captureMessage(message: string, context: MessageContext = {}): void {
  Sentry.captureEvent({ message, ...context });
}

/** Tags the visit: every event and trace after this carries it. */
export function tagVisit(key: string, value: string): void {
  Sentry.setTag(key, value);
}

type Replay = ReturnType<typeof import('./sentryReplay').replayIntegration>;

type StartSpanOptions = Parameters<typeof Sentry.startSpan>[0];
type StreamedSpanJSON = Parameters<NonNullable<Sentry.BrowserOptions['beforeSendSpan']>>[0];

/** The replay integration, once added. */
let replay: Replay | undefined;
let loading: Promise<void> | undefined;

// How long an error event waits for replay to load, so it can carry the
// replay's id, before it goes without.
const REPLAY_WAIT_MS = 3000;
// Replay's own limits: a session idle this long, or running this long, is
// over and won't be continued.
const REPLAY_IDLE_MS = 15 * 60 * 1000;
const REPLAY_MAX_MS = 60 * 60 * 1000;

/**
 * Session replay, fetched (from our own origin, src/sentryReplay.ts) and
 * added once, on the first error, so only sessions that hit an error are
 * recorded and the replay code isn't in the main bundle.
 *
 * Added after init with replaysOnErrorSampleRate set, replay starts in
 * buffer mode, which would send only if a further error followed. flush()
 * sends what it has and switches to session mode (start() does nothing
 * while buffering), so the rest of the session is recorded. The cost:
 * replay records only from the moment it loads, so it never shows the
 * lead-up to the first error. Loading it at start-up would catch that, but
 * put rrweb back in every visit's bundle.
 *
 * Without a DSN nothing is sent, so nothing is recorded either.
 */
export function loadReplay(): Promise<void> {
  if (!Sentry.getClient()?.getDsn()) return Promise.resolve();
  loading ??= import('./sentryReplay').then(
    ({ replayIntegration }) => {
      // Replay allows one instance a page, so once constructed it is never
      // tried again, whatever fails from here.
      try {
        const integration = replayIntegration();
        Sentry.addIntegration(integration);
        replay = integration;
        integration.flush().catch(() => {});
      } catch {
        // Go without.
      }
    },
    // Offline, or a newer deploy has replaced the chunk: go without, and
    // let a later error try again.
    () => {
      loading = undefined;
    },
  );
  return loading;
}

/**
 * An event at error level or above (Sentry's default when none is set), an
 * exception or a message; not a warning. Not "has an exception": the SDK
 * attaches a stack to messages too, as a synthetic exception.
 */
function startsReplay(event: ErrorEvent): boolean {
  const level = event.level ?? 'error';
  return level === 'error' || level === 'fatal';
}

/**
 * A replay this tab was recording before a reload (replay keeps its session
 * in sessionStorage): load replay again so the recording carries on.
 */
function resumeReplay(): void {
  try {
    const session = JSON.parse(sessionStorage.getItem('sentryReplaySession') ?? 'null') as {
      segmentId?: number;
      lastActivity?: number;
      started?: number;
    } | null;
    const now = Date.now();
    if (
      session &&
      (session.segmentId ?? 0) > 0 &&
      now - (session.lastActivity ?? 0) < REPLAY_IDLE_MS &&
      now - (session.started ?? 0) < REPLAY_MAX_MS
    ) {
      void loadReplay();
    }
  } catch {
    // No sessionStorage, or nothing readable in it.
  }
}

/** The event with any emailed link's token taken out of the address it records. */
function scrubbed<E extends { request?: { url?: string } }>(event: E): E {
  if (event.request?.url) event.request.url = withoutToken(event.request.url);
  return event;
}

/**
 * A value with any emailed link's token taken out: each text in it, in
 * lists and objects however deep, as an error logged with console.error
 * is an attribute Sentry serializes only after beforeSendLog.
 */
function scrubValue(value: unknown): unknown {
  if (typeof value === 'string') return filterTokens(value);
  if (Array.isArray(value)) return value.map(scrubValue);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, inner]) => [key, scrubValue(inner)]),
  );
}

/** Each attribute with any emailed link's token taken out. */
const scrubAttributes = (attributes: Record<string, unknown>) => scrubValue(attributes) as Record<string, unknown>;

const HEADER_ATTRIBUTE = /^http\.(request|response)\.header\.([\s\S]+)$/;

/** Whether an attribute is a header, by a name not on its list: dataCollection's allow-list matches by substring. */
function unlistedHeader(key: string): boolean {
  const [, direction, name] = HEADER_ATTRIBUTE.exec(key) ?? [];
  return !!name && !(direction === 'request' ? REQUEST_HEADERS : RESPONSE_HEADERS).includes(name.toLowerCase());
}

/** A span with any emailed link's token taken out of its name and attributes, and only the headers listed. */
function scrubSpan(span: StreamedSpanJSON): StreamedSpanJSON {
  const attributes = Object.fromEntries(Object.entries(span.attributes).filter(([key]) => !unlistedHeader(key)));
  return { ...span, name: filterTokens(span.name), attributes: scrubAttributes(attributes) };
}

/** A log with any emailed link's token taken out of its message and attributes. */
function scrubLog(log: Log): Log {
  return {
    ...log,
    message: typeof log.message === 'string' ? filterTokens(log.message) : log.message,
    ...(log.attributes ? { attributes: scrubAttributes(log.attributes) } : {}),
  };
}

/** Request headers Sentry may record on the page's own requests; every other is left out. */
const REQUEST_HEADERS = ['accept', 'content-type', 'user-agent'];
const RESPONSE_HEADERS = ['content-type', 'content-length', 'cache-control', 'server-timing'];

/** What Sentry may collect, as on the API (api/_lib/sentry.ts). */
const DATA_COLLECTION: Sentry.BrowserOptions['dataCollection'] = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: REQUEST_HEADERS }, response: { allow: RESPONSE_HEADERS } },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: true, variables: false },
  genAI: { inputs: false, outputs: false },
  stackFrameVariables: false,
};

/**
 * A page load's span, named by the route of the page the visit began on
 * (startupPath): this loads after the first paint, by when the visitor
 * may have moved on.
 */
function namePageLoad(options: StartSpanOptions): StartSpanOptions {
  return options.op === 'pageload' ? { ...options, name: routeName(startupPath ?? window.location.pathname) } : options;
}

/**
 * A navigation's span, renamed by its route as it starts, from the path
 * the SDK gave it: beforeStartSpan can't name one, as a navigation's span
 * starts before the address changes and isn't handed the new one.
 */
function nameNavigation(span: Span): void {
  const { attributes } = Sentry.spanToJSON(span);
  const path = attributes?.['url.path'];
  const op = attributes?.['sentry.op'];
  // A redirect's span (`navigation.redirect`) too.
  if (typeof op === 'string' && op.startsWith('navigation') && typeof path === 'string')
    span.updateName(routeName(path));
}

Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  // Vercel's own (production, preview or development), from the build.
  environment: __VERCEL_ENV__ ?? undefined,
  integrations: [
    Sentry.browserTracingIntegration({
      beforeStartSpan: namePageLoad,
      // A span for every image is mostly the lazy-loaded box art, many a
      // visit, now that every visit is traced: the quota's, not ours to use.
      ignoreResourceSpans: ['resource.img'],
    }),
    Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
  ],
  // Every visit: traffic is low, so a sample saw almost none (#354).
  tracesSampleRate: 1,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
  dataCollection: DATA_COLLECTION,
  // An emailed link's page carries its token in the address; no span, log,
  // event or breadcrumb takes it to Sentry.
  beforeSendSpan: scrubSpan,
  beforeSendLog: scrubLog,
  beforeBreadcrumb(breadcrumb) {
    const data: Record<string, unknown> | undefined = breadcrumb.data;
    for (const key of ['from', 'to', 'url']) {
      const value = data?.[key];
      if (data && typeof value === 'string') data[key] = withoutToken(value);
    }
    // A tapped element's labels can name a player (#626): a click's or an input's message keeps the bare attribute.
    if (breadcrumb.category?.startsWith('ui.') && typeof breadcrumb.message === 'string') {
      breadcrumb.message = withoutNamedAttributes(breadcrumb.message);
    }
    return breadcrumb;
  },
  // Called for error events only, never for transactions. The one that
  // starts replay waits for it (briefly), so it is linked to the replay.
  async beforeSend(event) {
    scrubbed(event);
    if (!startsReplay(event)) return event;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      loadReplay(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, REPLAY_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
    const replayId = replay?.getReplayId();
    if (replayId) event.tags = { ...event.tags, replayId };
    return event;
  },
});

Sentry.getClient()?.on('spanStart', nameNavigation);
// The SDK traces the page's requests from here on.
endStartupTrace();

resumeReplay();
