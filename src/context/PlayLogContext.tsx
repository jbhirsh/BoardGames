import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { request, type Result } from '../client/graphql';
import { safeStorage } from '../client/safeStorage';
import { DeletePlayDocument, EditPlayDocument, LogPlayDocument } from '../gql/graphql';
import { forgetPadPlays } from '../hooks/useSaveToLog';
import { enqueue, idOf, readQueue, waitingFor, type LoggedPlay, type QueueItem } from '../utils/playQueue';
import { PlayLogContext, type PlayLog, type PlayStatus } from './playLogValue';
import { must } from '../../shared/must.ts';

/** Where the queue is kept, so a play saved offline survives a reload and is sent on the next visit. */
export const QUEUE_KEY = 'gameroom:plays:queue';
/** The play being sent, by any tab: maybe received already, so a later change goes behind it. */
const SENDING_KEY = 'gameroom:plays:sending';
/** Plays deleted here, so an edit from a tab that hasn't caught up can't save one again. */
const DELETED_KEY = 'gameroom:plays:deleted';
const DELETED_KEPT = 100;
/** Written and removed at once: tells the other tabs how a play ended. */
const ENDED_KEY = 'gameroom:plays:ended';
const ENDED: ReadonlySet<PlayStatus> = new Set(['saved', 'undone', 'dropped', 'refused']);

/** Runs `send` when no other tab is sending. A browser without Web Locks sends at once. */
const alone = (send: () => Promise<boolean>): Promise<boolean> =>
  'locks' in navigator ? navigator.locks.request(QUEUE_KEY, send) : send();

/**
 * Retryable answers: lapsed session (FORBIDDEN), server fault or timeout, or no answer (no code).
 * Other refusals repeat.
 */
const AGAIN = new Set<string | undefined>([
  undefined,
  'FORBIDDEN',
  'INTERNAL_SERVER_ERROR',
  'TIMEOUT',
  'UNAVAILABLE',
  'BAD_GATEWAY',
  'RATE_LIMITED',
]);

/** The refusals that say the play's game has gone from the collection (or was never in it). */
const GAME_GONE = new Set(['NO_GAME', 'NOT_IN_COLLECTION']);

/** One item sent: a save, an edit (its game left out) or a delete. */
function send(item: QueueItem): Promise<Result<unknown>> {
  if (item.kind === 'delete') return request(DeletePlayDocument, { id: item.id });
  if (item.kind === 'log') return request(LogPlayDocument, { play: item.play });
  const { id, part, playedOn, players } = item.play;
  return request(EditPlayDocument, { play: { id, part, playedOn, players } });
}

function parsed(json: string | null): unknown {
  try {
    return JSON.parse(json ?? 'null') as unknown;
  } catch {
    return null;
  }
}

const stored = (): QueueItem[] => readQueue(parsed(safeStorage.get(QUEUE_KEY)));

function deleted(): string[] {
  const ids = parsed(safeStorage.get(DELETED_KEY));
  return Array.isArray(ids) ? ids.filter((id: unknown) => typeof id === 'string') : [];
}

/** How another tab says a play ended, or null for anything else. */
function endedOf(json: string | null): { id: string; status: PlayStatus } | null {
  const r = parsed(json) as { id?: unknown; status?: unknown } | null;
  return typeof r?.id === 'string' && ENDED.has(r.status as PlayStatus)
    ? { id: r.id, status: r.status as PlayStatus }
    : null;
}

/** How a play that left the queue ended. */
function endedAs(item: QueueItem, done: boolean, code: string | undefined): PlayStatus {
  if (done) return item.kind === 'delete' ? 'undone' : 'saved';
  return GAME_GONE.has(code ?? '') ? 'dropped' : 'refused';
}

/** What a play that stays queued waits for. */
function stuckAs(code: string | undefined): PlayStatus {
  if (code === 'FORBIDDEN') return 'signin';
  return navigator.onLine ? 'failed' : 'queued';
}

/**
 * The owner's play queue on this phone (#627), sent one at a time. Sends follow reconnect, return,
 * navigation or visit, never a timer. Open tabs share it, and one tab sends at a time.
 */
export function PlayLogProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(stored);
  const queue = useRef<QueueItem[]>(initial);
  // The queue as the page draws it; the ref is what the sends read, never stale between two of them.
  const [pending, setPending] = useState<readonly QueueItem[]>(initial);
  const [statuses, setStatuses] = useState<Record<string, PlayStatus>>({});
  const busy = useRef(false);
  // Whether storage took the last write. When it didn't (full or blocked), this tab's memory is the queue.
  const kept = useRef(true);

  const read = useCallback(() => (kept.current ? stored() : queue.current), []);

  const write = useCallback((next: QueueItem[]) => {
    queue.current = next;
    if (next.length > 0) kept.current = safeStorage.set(QUEUE_KEY, JSON.stringify(next));
    else {
      safeStorage.remove(QUEUE_KEY);
      kept.current = true;
    }
    setPending(next);
  }, []);

  const mark = useCallback((ids: string[], status: PlayStatus) => {
    setStatuses((was) => ({ ...was, ...Object.fromEntries(ids.map((id) => [id, status])) }));
  }, []);

  /** Marks how a play ended, and tells the other tabs. */
  const end = useCallback(
    (id: string, status: PlayStatus) => {
      mark([id], status);
      safeStorage.set(ENDED_KEY, JSON.stringify({ id, status }));
      safeStorage.remove(ENDED_KEY);
    },
    [mark],
  );

  /** Sends the first item. False when it stays put, to be tried at a later moment. */
  const sendFirst = useCallback(async () => {
    const item = read()[0];
    // Another tab sent the rest while this one waited its turn.
    if (!item) return true;
    const id = idOf(item);
    safeStorage.set(SENDING_KEY, id);
    const result = await send(item);
    safeStorage.remove(SENDING_KEY);
    const now = read();
    // Cleared while it was out (signing out): what's first now is another item, not sent yet.
    if (JSON.stringify(now[0]) !== JSON.stringify(item)) return true;
    const code = result.ok ? undefined : result.code;
    // An edit of a play the server never got (its save was cleared): saved whole instead.
    if (code === 'NO_PLAY' && item.kind === 'edit') {
      write([{ kind: 'log', play: item.play }, ...now.slice(1)]);
      return true;
    }
    // A delete of one it hasn't got is as good as done.
    const done = result.ok || (code === 'NO_PLAY' && item.kind === 'delete');
    if (done || !AGAIN.has(code)) {
      write(now.slice(1));
      // Its pad says how it ended; one the server will never take is dropped.
      if (!waitingFor(now.slice(1), id)) end(id, endedAs(item, done, code));
      return true;
    }
    // A retryable item stays first, blocking the rest until sign-in, Try again or a send moment.
    mark(now.map(idOf), stuckAs(code));
    return false;
  }, [end, mark, read, write]);

  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (read().length > 0) if (!(await alone(sendFirst))) return;
    } finally {
      busy.current = false;
    }
  }, [read, sendFirst]);

  const add = useCallback(
    (item: QueueItem) => {
      const id = idOf(item);
      const gone = deleted();
      if (item.kind === 'edit' && gone.includes(id)) {
        mark([id], 'undone');
        return;
      }
      if (item.kind === 'delete') safeStorage.set(DELETED_KEY, JSON.stringify([...gone, id].slice(-DELETED_KEPT)));
      const was = read();
      const out = busy.current || (was.length > 0 && idOf(must(was[0])) === safeStorage.get(SENDING_KEY));
      const next = enqueue(was, item, out);
      write(next);
      // A delete that took back a save not sent yet leaves nothing to send: it's done.
      // An edit of a saved play goes on saying saved, so its line doesn't blink out while it's sent.
      const status = !waitingFor(next, id) ? 'undone' : item.kind === 'edit' ? 'saved' : 'sending';
      if (status === 'undone') end(id, status);
      setStatuses((s) => ({ ...s, [id]: status === 'saved' && s[id] !== 'saved' ? 'sending' : status }));
      void pump();
    },
    [end, mark, pump, read, write],
  );

  // Each page opened is a moment to try again: back from signing in, a play waiting for it goes.
  const { pathname } = useLocation();
  useEffect(() => {
    if (read().length > 0) void pump();
  }, [pathname, pump, read]);

  // What another tab queued, sent or cleared.
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      // Not over a queue storage wouldn't take: this tab's memory holds plays the stored one lacks.
      if ((e.key === QUEUE_KEY || e.key === null) && kept.current) {
        queue.current = stored();
        setPending(queue.current);
      }
      const ended = e.key === ENDED_KEY ? endedOf(e.newValue) : null;
      if (ended) mark([ended.id], ended.status);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [mark]);

  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === 'visible') void pump();
    };
    const online = () => void pump();
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [pump]);

  const value = useMemo<PlayLog>(
    () => ({
      log: (play: LoggedPlay) => add({ kind: 'log', play }),
      edit: (play: LoggedPlay) => add({ kind: 'edit', play }),
      remove: (id: string) => add({ kind: 'delete', id }),
      retry: () => void pump(),
      clear: () => {
        // A queued delete never goes now, so its play must take edits again.
        safeStorage.remove(DELETED_KEY);
        write([]);
        forgetPadPlays();
      },
      // A play saved on an earlier visit and still waiting reads as queued until this visit tries it.
      status: (id: string) => statuses[id] ?? (waitingFor(pending, id) ? 'queued' : undefined),
      waiting: pending.length,
      pending,
    }),
    [add, pump, statuses, pending, write],
  );
  return <PlayLogContext.Provider value={value}>{children}</PlayLogContext.Provider>;
}
