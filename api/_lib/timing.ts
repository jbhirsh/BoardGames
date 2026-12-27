// Times each phase and working GraphQL field into `Server-Timing` (api/_api.ts) and Sentry
// spans. curl, dev tools and jbhirsh/ci's probe (ci#151, #354) read it.
//
// Imports only Node and Sentry: only the API loads it, never build scripts.

import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import * as Sentry from '@sentry/node';

/** One timed phase of a request. */
export interface Phase {
  name: string;
  ms: number;
  /** When it started, in ms from the request's start: phase() always records it. */
  startMs?: number;
}

/** One field's time in a request, added up across the times it ran. */
export interface FieldTime {
  /** Its response path without list item numbers, such as `games.wishlist.votes`. */
  path: string;
  /** The schema's `Type.field`, such as `Games.wishlist`. */
  label: string;
  ms: number;
  calls: number;
  slowestMs: number;
  /** When its first call started, in ms from the request's start: timeField() always records it. */
  startMs?: number;
  /** First call's start to last's end; under `ms` (the sum) when calls ran side by side. */
  spanMs?: number;
}

/** What a response's `Server-Timing` says. */
export interface Timing {
  /** Whether this was the instance's first API request. */
  cold: boolean;
  /** On a cold request, how long loading took: not the time a ready instance then waited. */
  loadedMs?: number;
  phases: readonly Phase[];
  /** The fields the header shows: every root field, then the slowest others (fieldsShown). */
  fields: readonly FieldTime[];
  /** The request's time so far: when headers go out, everything before them. */
  totalMs: number;
}

/** How many fields besides the root ones a header shows, at most. */
export const FIELDS_SHOWN = 10;
/** A field besides a root one shows once its time in a request reaches this. */
export const FIELD_SHOWN_MS = 1;
/** The most characters of a `field.<path>` name, as a path holds client aliases of any length. */
export const FIELD_NAME_LENGTH = 64;
/** A call of a field besides a root one gets a span once it takes this long. */
export const FIELD_SPAN_MS = 1;

const PHASE_OP = 'phase';
const FIELD_OP = 'graphql.field';

interface Request {
  /** When it started, on performance.now()'s clock. */
  start: number;
  phases: Phase[];
  fields: Map<string, FieldTime>;
}

const store = new AsyncLocalStorage<Request>();
let loadedAt: number | undefined;
let served = false;

/** When the function began loading, which api/_loadStart.mjs notes; process start without it. */
const loadStart = () => (globalThis as { apiLoadStart?: number }).apiLoadStart ?? 0;

/**
 * Call once, at the end of module load. The instance's first request is flagged `cold` with
 * `loaded`: a health check may be it. Requests waiting beside it aren't cold.
 */
export function markLoaded(now: number = performance.now(), started: number = loadStart()): void {
  loadedAt ??= now - started;
}

/**
 * Runs a request with fresh phases and fields. The returned function reads them so far, and may
 * be called again.
 */
export function timeRequest<T>(work: (timing: () => Timing) => Promise<T>): Promise<T> {
  const start = performance.now();
  const request: Request = { start, phases: [], fields: new Map() };
  const cold = !served;
  served = true;
  const active = Sentry.getActiveSpan();
  if (cold && loadedAt !== undefined && active) Sentry.getRootSpan(active).setAttribute('instance.loaded_ms', loadedAt);
  const timing = (): Timing => ({
    cold,
    ...(cold && loadedAt !== undefined ? { loadedMs: loadedAt } : {}),
    phases: request.phases,
    fields: fieldsShown([...request.fields.values()]),
    totalMs: performance.now() - start,
  });
  return store.run(request, () => work(timing));
}

/** A phase's span: its name alone. */
const phaseSpan = (name: string) => ({ name, op: PHASE_OP, onlyIfParent: true });

/** Times `work` as phase `name` and a span, passing result or error through; outside a request, just runs it. */
export async function phase<T>(name: string, work: () => Promise<T> | T): Promise<T> {
  const request = store.getStore();
  const start = performance.now();
  try {
    return await Sentry.startSpan(phaseSpan(name), work);
  } finally {
    request?.phases.push({ name, ms: performance.now() - start, startMs: start - request.start });
  }
}

/** phase() for work that doesn't wait: times it and returns its result as it is. */
export function phaseSync<T>(name: string, work: () => T): T {
  const request = store.getStore();
  const start = performance.now();
  try {
    return Sentry.startSpan(phaseSpan(name), work);
  } finally {
    request?.phases.push({ name, ms: performance.now() - start, startMs: start - request.start });
  }
}

/** A field's path without list numbers, so an N+1 list shows as one large entry. */
export function fieldPath(responsePath: string): string {
  return responsePath
    .split('.')
    .filter((key) => !/^\d+$/.test(key))
    .join('.');
}

/** Adds a field call. Calls end out of start order, so keep the earliest start and latest end. */
export function addFieldCall(
  fields: Map<string, FieldTime>,
  call: { responsePath: string; label: string; ms: number; startMs?: number },
): void {
  const path = fieldPath(call.responsePath);
  const known = fields.get(path);
  if (known) {
    known.ms += call.ms;
    known.calls += 1;
    known.slowestMs = Math.max(known.slowestMs, call.ms);
    if (call.startMs !== undefined && known.startMs !== undefined && known.spanMs !== undefined) {
      const endMs = Math.max(known.startMs + known.spanMs, call.startMs + call.ms);
      known.startMs = Math.min(known.startMs, call.startMs);
      known.spanMs = endMs - known.startMs;
    }
  } else {
    const startMs = call.startMs === undefined ? {} : { startMs: call.startMs, spanMs: call.ms };
    fields.set(path, { path, label: call.label, ms: call.ms, calls: 1, slowestMs: call.ms, ...startMs });
  }
}

/**
 * Every root field, then up to FIELDS_SHOWN others of at least FIELD_SHOWN_MS, slowest first.
 * limits.ts's alias cap keeps headers small.
 */
export function fieldsShown(fields: readonly FieldTime[]): FieldTime[] {
  const isRoot = (field: FieldTime) => !field.path.includes('.');
  const others = fields
    .filter((field) => !isRoot(field) && field.ms >= FIELD_SHOWN_MS)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, FIELDS_SHOWN);
  return [...fields.filter(isRoot), ...others];
}

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as { then?: unknown } | null)?.then === 'function';

/** A field's span carries name and path only, never arguments or values, and only inside a traced request. */
const fieldSpan = (label: string, path: string) => ({
  name: label,
  op: FIELD_OP,
  onlyIfParent: true,
  attributes: { 'graphql.field.path': path },
});

/** A time on performance.now()'s clock as Sentry takes one: ms since the epoch. */
const epochMs = (at: number) => performance.timeOrigin + at;

/**
 * Times one field call, sync or async, passing result or error through; outside a request, just
 * runs the resolver.
 */
export function timeField<T>(label: string, responsePath: string, resolve: () => T): T {
  const request = store.getStore();
  if (!request) return resolve();
  const path = fieldPath(responsePath);
  const root = !path.includes('.');
  // Root fields always get a span; others only once worth one (FIELD_SPAN_MS), so long lists
  // don't flood.
  const parent = root ? undefined : Sentry.getActiveSpan();
  const start = performance.now();
  const done = () => {
    const end = performance.now();
    addFieldCall(request.fields, { responsePath, label, ms: end - start, startMs: start - request.start });
    if (parent && end - start >= FIELD_SPAN_MS) {
      Sentry.startInactiveSpan({ ...fieldSpan(label, path), parentSpan: parent, startTime: epochMs(start) }).end(
        epochMs(end),
      );
    }
  };
  let result: T;
  try {
    result = root ? Sentry.startSpan(fieldSpan(label, path), resolve) : resolve();
  } catch (err) {
    done();
    throw err;
  }
  // Any thenable counts: a resolver may hand back a query builder unawaited.
  if (!isThenable(result)) {
    done();
    return result;
  }
  return Promise.resolve(result).then(
    (value: unknown) => {
      done();
      return value;
    },
    (err: unknown) => {
      done();
      throw err;
    },
  ) as T;
}

// A header field's metric name is an RFC 9110 token.
const NOT_TOKEN = /[^!#$%&'*+.^_`|~0-9A-Za-z-]/g;

/**
 * A phase name as a `Server-Timing` metric name: anything but a token
 * character becomes `-`. The names are this function's own literals; this
 * keeps the header's syntax whatever one is renamed to.
 */
export function metricName(name: string): string {
  return name.replace(NOT_TOKEN, '-') || '-';
}

/** A duration as the header writes it: milliseconds to one decimal, never negative or not a number. */
export function durationText(ms: number): string {
  return Number.isFinite(ms) && ms > 0 ? String(Math.round(ms * 10) / 10) : '0';
}

/**
 * The header: `cold, loaded` if cold, phases in end order, fields, `total`. Counts are
 * parameters, not in `desc`, so no comma splits entries. Browsers show `dur` and `desc`; the rest
 * is for the probe.
 */
export function serverTimingHeader({ cold, loadedMs, phases, fields, totalMs }: Timing): string {
  const entries: string[] = [];
  const startText = (startMs: number | undefined) => (startMs === undefined ? '' : `;start=${durationText(startMs)}`);
  if (cold) entries.push('cold');
  if (cold && loadedMs !== undefined) entries.push(`loaded;dur=${durationText(loadedMs)}`);
  for (const { name, ms, startMs } of phases) {
    entries.push(`${metricName(name)};dur=${durationText(ms)}${startText(startMs)}`);
  }
  for (const { path, label, ms, calls, slowestMs, startMs, spanMs } of fields) {
    const span = calls > 1 && spanMs !== undefined ? `;span=${durationText(spanMs)}` : '';
    const slowest = calls > 1 ? `;slowest=${durationText(slowestMs)}${span}` : '';
    const name = metricName(`field.${path}`).slice(0, FIELD_NAME_LENGTH);
    entries.push(`${name};dur=${durationText(ms)};desc="${label}";calls=${calls}${slowest}${startText(startMs)}`);
  }
  entries.push(`total;dur=${durationText(totalMs)}`);
  return entries.join(', ');
}
