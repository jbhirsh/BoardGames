import { useNavigate } from 'react-router';
import type { PlayStatus } from '../context/playLogValue';
import { usePlayLog } from '../context/usePlayLog';
import { idOf } from '../utils/playQueue';
import Notice, { type NoticeTone } from './Notice';

/**
 * What to say of unsaved plays: a never-accepted one, else the most
 * pressing pending.
 */
function queueNote(waiting: (PlayStatus | undefined)[], lost: (PlayStatus | undefined)[]) {
  const count = waiting.length === 1 ? 'A play waits' : `${waiting.length} plays wait`;
  if (lost.includes('dropped'))
    return { tone: 'error', text: "A play wasn't saved, as its game has left the collection" };
  if (lost.includes('refused')) return { tone: 'error', text: "A play wasn't saved: the log can't take it" };
  if (waiting.includes('signin'))
    return { tone: 'warning', text: `${count} on this phone: sign in again to send`, act: 'signin' };
  if (waiting.includes('failed'))
    return { tone: 'error', text: `${count} on this phone: sending didn't work`, act: 'retry' };
  if (waiting.includes('queued')) return { tone: 'info', text: `${count} on this phone, to send once it's online` };
  return null;
}

/** Says when plays wait on this phone, or when one this visit saved (`saved`, their ids) never reached the log. */
export default function PlayQueueNotice({ saved }: { saved: readonly string[] }) {
  const log = usePlayLog();
  const navigate = useNavigate();
  const note = queueNote(
    log.pending.map((item) => log.status(idOf(item))),
    saved.map((id) => log.status(id)),
  );
  if (!note) return null;
  return (
    <Notice
      tone={note.tone as NoticeTone}
      className="mb-4"
      action={
        note.act === 'signin'
          ? { label: 'Sign in', onClick: () => void navigate('/sign-in') }
          : note.act === 'retry'
            ? { label: 'Try again', onClick: log.retry }
            : undefined
      }
    >
      {note.text}
    </Notice>
  );
}
