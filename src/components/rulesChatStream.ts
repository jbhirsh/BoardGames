// One question to the rules chat (RulesChat.tsx): its stream, its stall timer and what failed.
import * as Sentry from '../client/sentry';
import { errorCode, openStream, readEvents } from '../client/graphql';
import { AskRulesDocument, type AskRulesSubscription } from '../gql/graphql';
import { present } from '../../shared/must.ts';

// Give up when a reply hasn't started, or stalls, this long. A reply starts only after the model
// thinks, so this outlasts MODEL_BUDGET_MS (api/_resolvers/chat.ts). Giving up sooner drops a paid
// answer still coming.
const STALL_MS = 50_000;

const FAILED = 'Sorry, something went wrong. Please try again.';
const RATE_LIMITED = 'Too many questions just now. Wait a minute, then try again.';
const TIMED_OUT = 'That took too long to answer. Please try again.';

/**
 * Why the assistant can't answer at all (not one failed question): no network, or the daily cap
 * (api/_resolvers/chat.ts). Shown by the box, unreported.
 */
export type Unavailable = 'offline' | 'resting';

export type Outcome =
  | { kind: 'answered'; whole: string }
  | { kind: 'failed'; notice: string }
  | { kind: 'refused'; why: Unavailable }
  /** Aborted by leaving the page: nobody is waiting for an answer. */
  | { kind: 'left' };

export interface Question {
  slug: string;
  message: string;
  history: { role: 'MODEL' | 'USER'; content: string }[];
  parts: string[];
}

/** What a refused request's status says of it, reporting what isn't the rate limiter's job. */
async function refusalOf(response: Response, slug: string): Promise<Outcome> {
  // A 429 is the rate limiter doing its job, not a fault to report.
  if (response.status === 429) {
    if ((await errorCode(response)) === 'DAILY_LIMIT') return { kind: 'refused', why: 'resting' };
    return { kind: 'failed', notice: RATE_LIMITED };
  }
  Sentry.captureMessage(`rules chat request failed: HTTP ${response.status}`, { level: 'error', tags: { slug } });
  return { kind: 'failed', notice: FAILED };
}

interface Listeners {
  /** The answer's stream has begun. */
  onStart: () => void;
  onText: (chunk: string) => void;
}

/** What a fault that stopped a request comes to. */
function faultOf(
  err: unknown,
  { slug, lost, received, timedOut }: { slug: string; lost: boolean; received: boolean; timedOut: boolean },
): Outcome {
  // fetch and cut streams reject with TypeError without network; offline, that is why.
  if (lost && (!navigator.onLine || (!received && err instanceof TypeError)))
    return { kind: 'refused', why: 'offline' };
  if (timedOut) {
    Sentry.captureMessage('rules chat request timed out', { level: 'warning', tags: { slug } });
    return { kind: 'failed', notice: TIMED_OUT };
  }
  Sentry.captureException(err, { tags: { slug } });
  return { kind: 'failed', notice: FAILED };
}

/**
 * The rules chat's subscription (Subscription.askRules) over server-sent events: one text chunk per
 * event. A refusal, or a failure before the answer starts, comes back with its status. Aborts when
 * nothing arrives for STALL_MS: no headers, or a stream gone quiet.
 */
export async function streamAnswer(
  { slug, message, history, parts }: Question,
  controller: AbortController,
  { onStart, onText }: Listeners,
): Promise<Outcome> {
  let timedOut = false as boolean;
  const giveUp = () => {
    timedOut = true;
    controller.abort();
  };
  let timer = setTimeout(giveUp, STALL_MS);
  const stillAlive = () => {
    clearTimeout(timer);
    timer = setTimeout(giveUp, STALL_MS);
  };
  // A network lost before any answer means no network; after, a broken answer.
  let received = false;
  // Only request failures (fetch or stream reading) can be blamed on the network; others are our
  // faults, for Sentry.
  let lost = false as boolean;
  const network = <T>(request: Promise<T>) =>
    request.catch((err: unknown) => {
      lost = true;
      throw err;
    });

  try {
    const response = await network(
      openStream(
        AskRulesDocument,
        { slug, message, history, ...(parts.length > 0 ? { parts } : {}) },
        controller.signal,
      ),
    );
    if (!response.ok) return await refusalOf(response, slug);
    const answers = readEvents<AskRulesSubscription>(present(response.body).getReader());
    onStart();
    let whole = '';
    // Each event is a chunk of the answer (readEvents joins a character a read cut in two). An error
    // in the stream is a fault of ours.
    for (;;) {
      const { done, value } = await network(answers.next());
      if (done) return { kind: 'answered', whole };
      stillAlive();
      const [error] = value.errors;
      if (error) throw new Error(`rules chat stream error: ${error.code ?? error.message}`);
      received = true;
      const chunk = value.data?.askRules ?? '';
      whole += chunk;
      onText(chunk);
    }
  } catch (err) {
    if (controller.signal.aborted && !timedOut) return { kind: 'left' };
    return faultOf(err, { slug, lost, received, timedOut });
  } finally {
    clearTimeout(timer);
  }
}
