import { useState } from 'react';
import { useNavigate } from 'react-router';
import { createPoll } from '../client/adminApi';
import { pollImage } from '../client/pollImage';
import type { Game } from '../data/types';
import { pollFilters } from '../utils/poll';
import type { FilterState } from '../data/types';
import SheetFrame from './SheetFrame';
import Notice from './Notice';
import TickBox from './TickBox';
import { fieldLabelClass, sheetFieldClass, sheetMainClass, sheetQuietClass } from './formClasses';
import Clearable from './Clearable';

/** The most games a poll starts with (api/_lib/polls.ts's POLL_GAMES_MAX, written again here: `api` and `src` import nothing of each other). */
const MAX = 40;

/**
 * "Start a poll": the filtered games, all ticked ("N of M"), untickable; name it and Create opens
 * its page. At most 40.
 */
export default function StartPollSheet({
  games,
  state,
  onClose,
}: {
  games: readonly Game[];
  /** The filter bar that picked these games: its filters are kept with the poll. */
  state: FilterState;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [title, setTitle] = useState('Game night');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = games.filter((g) => !off.has(g.slug));
  const tooMany = picked.length > MAX;

  const create = async () => {
    setBusy(true);
    setError(null);
    const slugs = picked.map((g) => g.slug);
    const image = await pollImage(
      title,
      picked.map((g) => g.img),
    );
    const result = await createPoll(title, slugs, pollFilters(state), image);
    if (result.ok) {
      onClose();
      void navigate(`/poll/${result.data}`);
    } else {
      setBusy(false);
      setError(result.error);
    }
  };

  const flip = (slug: string) =>
    setOff((s) => {
      const next = new Set(s);
      if (!next.delete(slug)) next.add(slug);
      return next;
    });

  return (
    <SheetFrame title="Start a poll" onClose={onClose}>
      <p className="-mt-2 text-[14px] text-text2">
        {picked.length} of {games.length} games ticked. Untick any to drop.
      </p>
      <div className="flex flex-col gap-2">
        <label className={fieldLabelClass} htmlFor="poll-title">
          Name
        </label>
        <Clearable value={title} onClear={() => setTitle('')}>
          <input
            id="poll-title"
            className={sheetFieldClass}
            value={title}
            maxLength={60}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Clearable>
      </div>
      {tooMany && (
        <Notice tone="warning">
          A poll holds at most {MAX} games: untick {picked.length - MAX} more.
        </Notice>
      )}
      <ul className="flex max-h-72 flex-col overflow-y-auto rounded-xl border border-border">
        {games.map((g) => (
          <li key={g.slug} className="border-b border-border last:border-b-0">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3.5 text-[14px] text-text">
              <TickBox checked={!off.has(g.slug)} onChange={() => flip(g.slug)} />
              <span className="min-w-0 flex-1 wrap-anywhere">{g.name}</span>
              <span className="text-[12px] text-text3">{g.players}</span>
            </label>
          </li>
        ))}
      </ul>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={sheetQuietClass} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={sheetMainClass}
          disabled={busy || picked.length === 0 || tooMany}
          onClick={() => void create()}
        >
          Create poll
        </button>
      </div>
    </SheetFrame>
  );
}
