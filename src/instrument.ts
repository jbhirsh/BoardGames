// Sentry's SDK, set up on load; only client/sentry.ts fetches it, lazily. Sends (#354): traces
// named by route (src/routes.ts), continuing client/graphql.ts's; console warnings and errors.
// DATA_COLLECTION keeps personal data out (like api/_lib/sentry.ts); filterTokens scrubs emailed
// tokens; breadcrumbs drop element labels (player names, #626).
import * as Sentry from '@sentry/react';
import type { ErrorEvent, Log, Span } from '@sentry/react';
import { endStartupTrace, startupPath } from './client/graphql';
import { routeName, ROUTES } from './routes';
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
 * Reports a non-thrown problem as its own event: captureMessage's synthetic stack titles issues
 * "<anonymous>".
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

// How long errors wait for replay, to carry its id.
const REPLAY_WAIT_MS = 3000;
// Replay's own limits: a session idle this long, or running this long, is
// over and won't be continued.
const REPLAY_IDLE_MS = 15 * 60 * 1000;
const REPLAY_MAX_MS = 60 * 60 * 1000;

/** A poll's address is its whole secret, and replay records addresses: no replay there (#291). */
const onPoll = (path = window.location.pathname) => routeName(path) === ROUTES.poll;

/**
 * Replay (src/sentryReplay.ts), loaded on the first error. flush() records the rest of the session;
 * start() does nothing while buffering. No lead-up, as early loading puts rrweb in every visit.
 * Nothing without a DSN.
 */
export function loadReplay(): Promise<void> {
  if (!Sentry.getClient()?.getDsn() || onPoll()) return Promise.resolve();
  loading ??= import('./sentryReplay').then(
    ({ replayIntegration }) => {
      // Replay allows one instance a page, so once constructed it is never
      // tried again, whatever fails from here.
      if (onPoll()) {
        loading = undefined;
        return;
      }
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
 * Error level or above (the default when unset), not warnings. Not "has exception": messages get
 * synthetic stacks too.
 */
function startsReplay(event: ErrorEvent): boolean {
  const level = event.level ?? 'error';
  return level === 'error' || level === 'fatal';
}

/** This tab recorded before reload (sessionStorage): reload replay to continue. */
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
 * Strips emailed tokens from all nested text, since console.error attributes serialize after
 * beforeSendLog.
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

/** Page load span, named by startupPath, since the visitor may have moved on. */
function namePageLoad(options: StartSpanOptions): StartSpanOptions {
  return options.op === 'pageload' ? { ...options, name: routeName(startupPath ?? window.location.pathname) } : options;
}

/**
 * Renames a navigation span by route once started: beforeStartSpan runs before the address changes.
 */
function nameNavigation(span: Span): void {
  const { attributes } = Sentry.spanToJSON(span);
  const path = attributes?.['url.path'];
  const op = attributes?.['sentry.op'];
  // A redirect's span (`navigation.redirect`) too.
  if (typeof op === 'string' && op.startsWith('navigation') && typeof path === 'string') {
    span.updateName(routeName(path));
    // The span starts before the address changes, so replay stops before it can record a poll's.
    // Unsent, as a flush would read the poll's address by the time it ran.
    if (onPoll(path)) void replay?.stop({ flush: false });
  }
}

Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  // Vercel's own (production, preview or development), from the build.
  environment: __VERCEL_ENV__ ?? undefined,
  integrations: [
    Sentry.browserTracingIntegration({
      beforeStartSpan: namePageLoad,
      // Image spans are mostly lazy box art, many per traced visit: skip to save quota.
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
