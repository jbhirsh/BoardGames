import { useState } from 'react';
import { useNavigate } from 'react-router';
import { createPoll } from '../client/adminApi';
import type { Game } from '../data/types';
import SheetFrame from './SheetFrame';
import Notice from './Notice';
import { CheckIcon } from './Icons';
import { fieldLabelClass, sheetFieldClass, sheetMainClass, sheetQuietClass } from './formClasses';

/** The most games a poll starts with (api/_lib/polls.ts's POLL_GAMES_MAX, written again here: `api` and `src` import nothing of each other). */
const MAX = 40;

/**
 * "Start a poll": the owner's list of the games the filters show, all ticked
 * ("N of M"), to untick any and name the poll ("Game night"); Create poll
 * makes it and opens its page. At most 40 can be ticked.
 */
export default function StartPollSheet({ games, onClose }: { games: readonly Game[]; onClose: () => void }) {
  const navigate = useNavigate();
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [title, setTitle] = useState('Game night');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = games.filter((g) => !off.has(g.slug));
  const tooMany = picked.length > MAX;

  const create = async () => {
    if (busy || picked.length === 0 || tooMany) return;
    setBusy(true);
    setError(null);
    const result = await createPoll(
      title,
      picked.map((g) => g.slug),
    );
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
    <SheetFrame label="Start a poll" onClose={onClose}>
      <div>
        <h3 className="font-display text-[20px] leading-[1.2] font-bold text-dark">Start a poll</h3>
        <p className="mt-1 text-[13px] text-text2">
          {picked.length} of {games.length} games ticked. Untick any to drop.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label className={fieldLabelClass} htmlFor="poll-title">
          Name
        </label>
        <input
          id="poll-title"
          className={sheetFieldClass}
          value={title}
          maxLength={60}
          onChange={(e) => setTitle(e.target.value)}
        />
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
              <input
                type="checkbox"
                className="peer sr-only"
                checked={!off.has(g.slug)}
                onChange={() => flip(g.slug)}
              />
              <span className="grid size-5.5 flex-none place-items-center rounded-md border border-border2 bg-surface text-on-fill peer-checked:border-blue-fill peer-checked:bg-blue-fill peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue [&_svg]:hidden [&_svg]:size-3 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.8] peer-checked:[&_svg]:block">
                <CheckIcon />
              </span>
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
