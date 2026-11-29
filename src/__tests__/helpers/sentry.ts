import * as Sentry from '@sentry/node';

// A fake transport for the API's real Sentry setup (api/_lib/sentry.ts's
// initSentry): it keeps every envelope the SDK would have sent, and read()
// hands back what they held, by kind, once the SDK has flushed; peek()
// what has been sent so far, without flushing. Nothing leaves the process.

/** A span as the SDK streams it: its name, and its attributes as `{ value, type }`. */
export interface SentSpan {
  name: string;
  trace_id: string;
  span_id: string;
  parent_span_id?: string;
  is_segment: boolean;
  attributes: Record<string, { value: unknown }>;
}

/** A profile chunk as the SDK sends it: its profiler's id, and what it sampled. */
interface SentProfileChunk {
  profiler_id: string;
  profile: { samples: unknown[]; frames: Array<{ function?: string }> };
}

/** What the SDK sent: each span, log, error event and profile chunk, and every envelope's raw text. */
export interface Sent {
  spans: SentSpan[];
  profileChunks: SentProfileChunk[];
  logs: Array<{ body: string; level: string; attributes?: Record<string, { value: unknown }> }>;
  events: Array<Record<string, unknown>>;
  /** Each envelope's trace header: its trace's dynamic sampling context. */
  traces: Array<Record<string, string>>;
  /** Every envelope, as sent: what a check for a leak reads. */
  raw: string;
}

export interface Capture {
  transport: NonNullable<Sentry.NodeOptions['transport']>;
  /** Flushes the SDK, then reads every envelope sent since the last clear(). */
  read(): Promise<Sent>;
  /** Reads what has been sent so far, without flushing. */
  peek(): Sent;
  clear(): void;
}

export function sentryCapture(): Capture {
  const bodies: string[] = [];
  const transport: Capture['transport'] = (options) =>
    Sentry.createTransport(options, async ({ body }) => {
      bodies.push(typeof body === 'string' ? body : new TextDecoder().decode(body));
      return { statusCode: 200 };
    });
  return {
    transport,
    clear: () => bodies.splice(0),
    async read() {
      await Sentry.flush(5000);
      return parse(bodies);
    },
    peek: () => parse(bodies),
  };
}

function parse(bodies: readonly string[]): Sent {
  const sent: Sent = { spans: [], profileChunks: [], logs: [], events: [], traces: [], raw: bodies.join('\n') };
  for (const body of bodies) {
    // An envelope is its header, then each item's header and payload, one JSON line each.
    const [header, ...lines] = body.split('\n').filter(Boolean);
    const { trace } = JSON.parse(header) as { trace?: Record<string, string> };
    if (trace) sent.traces.push(trace);
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const { type } = JSON.parse(lines[i]) as { type: string };
      const payload = JSON.parse(lines[i + 1]) as { items?: unknown[] } & Record<string, unknown>;
      if (type === 'span') sent.spans.push(...(payload.items as SentSpan[]));
      else if (type === 'log') sent.logs.push(...(payload.items as Sent['logs']));
      else if (type === 'event') sent.events.push(payload);
      else if (type === 'profile_chunk') sent.profileChunks.push(payload as unknown as SentProfileChunk);
    }
  }
  return sent;
}
