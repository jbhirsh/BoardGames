import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { request, type Result } from '../client/graphql';
import { safeStorage } from '../client/safeStorage';
import { DeletePlayDocument, EditPlayDocument, LogPlayDocument } from '../gql/graphql';
import { forgetPadPlays } from '../hooks/useSaveToLog';
import { enqueue, idOf, readQueue, waitingFor, type LoggedPlay, type QueueItem } from '../utils/playQueue';
import { PlayLogContext, type PlayLog, type PlayStatus } from './playLogValue';

/** Where the queue is kept, so a play saved offline survives a reload and is sent on the next visit. */
export const QUEUE_KEY = 'gameroom:plays:queue';

/**
 * The answers worth sending again: a lapsed session (FORBIDDEN), a fault or
 * a timeout on the server, and no answer at all (no code). Any other refusal
 * (the game is gone, the play breaks a rule) will be the same next time.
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

function stored(): QueueItem[] {
  try {
    return readQueue(JSON.parse(safeStorage.get(QUEUE_KEY) ?? 'null'));
  } catch {
    return [];
  }
}

/**
 * The owner's play log on this phone (#627): what her pads save, sent one at
 * a time from a queue kept in localStorage (utils/playQueue.ts says how a play's
 * items fold together), so a play saved at a table with no signal is sent
 * later: when the phone is back online, when the app comes back to the
 * front, when another page opens (as after signing in again), and on the
 * next visit. Nothing is sent on a timer. Around every
 * page (App), as a queued play goes on waiting after its pad has closed.
 *
 * An item the server will never take (its game was removed, or it breaks a
 * rule) is dropped, and its pad says so; an edit of a play it never got is
 * sent as a save, and a delete of one is done; one it might take later stays first, and nothing behind it
 * goes until it does: a lapsed session waits for the owner to sign in again,
 * a fault for her Try again or the next of those moments.
 */
export function PlayLogProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(stored);
  const queue = useRef<QueueItem[]>(initial);
  // The queue as the page draws it; the ref is what the sends read, never stale between two of them.
  const [pending, setPending] = useState<readonly QueueItem[]>(initial);
  const [statuses, setStatuses] = useState<Record<string, PlayStatus>>({});
  const busy = useRef(false);

  const write = useCallback((next: QueueItem[]) => {
    queue.current = next;
    if (next.length > 0) safeStorage.set(QUEUE_KEY, JSON.stringify(next));
    else safeStorage.remove(QUEUE_KEY);
    setPending(next);
  }, []);

  const mark = useCallback((ids: string[], status: PlayStatus) => {
    setStatuses((was) => ({ ...was, ...Object.fromEntries(ids.map((id) => [id, status])) }));
  }, []);

  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (queue.current.length > 0) {
        const item = queue.current[0];
        const id = idOf(item);
        const result = await send(item);
        // Cleared while it was out (signing out): what's first now is another item, not sent yet.
        if (queue.current[0] !== item) continue;
        const code = result.ok ? undefined : result.code;
        // An edit of a play the server never got (its save was cleared): saved whole instead.
        if (code === 'NO_PLAY' && item.kind === 'edit') {
          write([{ kind: 'log', play: item.play }, ...queue.current.slice(1)]);
          continue;
        }
        // A delete of one it hasn't got is as good as done.
        const done = result.ok || (code === 'NO_PLAY' && item.kind === 'delete');
        if (done || !AGAIN.has(code)) {
          write(queue.current.slice(1));
          if (!waitingFor(queue.current, id)) {
            const refused = GAME_GONE.has(code ?? '') ? 'dropped' : 'refused';
            mark([id], !done ? refused : item.kind === 'delete' ? 'undone' : 'saved');
          }
          continue;
        }
        const status = code === 'FORBIDDEN' ? 'signin' : navigator.onLine ? 'failed' : 'queued';
        mark(queue.current.map(idOf), status);
        return;
      }
    } finally {
      busy.current = false;
    }
  }, [mark, write]);

  const add = useCallback(
    (item: QueueItem) => {
      const id = idOf(item);
      write(enqueue(queue.current, item, busy.current));
      // A delete that took back a save not sent yet leaves nothing to send: it's done.
      // An edit of a saved play goes on saying saved, so its line doesn't blink out while it's sent.
      const status = !waitingFor(queue.current, id) ? 'undone' : item.kind === 'edit' ? 'saved' : 'sending';
      setStatuses((was) => ({ ...was, [id]: status === 'saved' && was[id] !== 'saved' ? 'sending' : status }));
      void pump();
    },
    [pump, write],
  );

  // Each page opened is a moment to try again: back from signing in, a play waiting for it goes.
  const { pathname } = useLocation();
  useEffect(() => {
    if (queue.current.length > 0) void pump();
  }, [pathname, pump]);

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
