import { useId, useState, type FormEvent } from 'react';
import { previewBggId, previewGame, type Preview } from '../client/adminApi';
import { lookupNotice, type PreviewDetails } from '../utils/lookupNotice';
import { SearchIcon } from './Icons';
import Notice from './Notice';
import PickerSheet from './PickerSheet';
import { adminErrorClass, sheetFieldClass } from './formClasses';

interface Props {
  /** The game's name, which the search starts from. */
  name: string;
  /** The BoardGameGeek id it has now: marked with a tick. */
  current?: number;
  /** A game was picked: its details fill the form, as saving will store them. */
  onPick: (details: PreviewDetails) => void;
  onClose: () => void;
}

/** A BoardGameGeek link or a number is looked up by id; anything else is a name. */
const isIdOrLink = (text: string) => /^\d+$/.test(text) || /boardgamegeek\.com/i.test(text);

/**
 * The sheet behind the link icon after the title (#456): one search field
 * that takes a name, a BoardGameGeek link or its id, and the games it finds
 * as a list, the current match ticked. Tapping one fills the form with its
 * details. It starts from the game's own name, so the list is there to open.
 */
export default function BggLinkSheet({ name, current, onPick, onClose }: Props) {
  const fieldId = useId();
  const [text, setText] = useState(name);
  const [found, setFound] = useState<readonly PreviewDetails[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async (e?: FormEvent) => {
    e?.preventDefault();
    const query = text.trim();
    if (busy || !query) return;
    setBusy(true);
    setError(null);
    if (isIdOrLink(query)) {
      const result = await previewBggId(query);
      setBusy(false);
      if (!result.ok) return setError(result.error);
      const details = (result.data as Preview).details;
      if (details) return onPick(details);
      return setError(lookupNotice(result.data.outcome, query, 'preview'));
    }
    const result = await previewGame(query);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    const list = result.data.matches ?? (result.data.details ? [result.data.details] : []);
    if (list.length === 0) return setError(lookupNotice(result.data.outcome, query, 'preview'));
    setFound([...list].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.bggId - b.bggId));
  };

  return (
    <PickerSheet title="BoardGameGeek" onClose={onClose}>
      <form onSubmit={(e) => void search(e)} role="search" aria-label="BoardGameGeek search" className="relative">
        <label className="sr-only" htmlFor={fieldId}>
          Name or BoardGameGeek ID
        </label>
        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-text3" aria-hidden="true">
          <SearchIcon />
        </span>
        <input
          id={fieldId}
          className={`${sheetFieldClass} w-full pl-10`}
          type="search"
          enterKeyHint="search"
          placeholder="Name or BoardGameGeek ID"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </form>
      {error && (
        <p className={adminErrorClass} role="alert">
          {error}
        </p>
      )}
      {!error && !found && current === undefined && (
        <Notice tone="warning" className="mt-3 justify-center text-[14px] [&_.notice-text]:flex-none">
          No matches
        </Notice>
      )}
      {found && (
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border" aria-label="Games found">
          {found.map((m) => (
            <li key={m.bggId}>
              <button
                type="button"
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2"
                aria-label={`Use ${m.name}${m.year === undefined ? '' : ` (${m.year})`}, BGG ${m.bggId}`}
                onClick={() => onPick(m)}
              >
                {m.img ? (
                  <img className="size-10 flex-none rounded-control bg-art-matte object-contain" src={m.img} alt="" />
                ) : (
                  <span className="size-10 flex-none rounded-control bg-bg2" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-dark">{m.name}</span>
                  <span className="block truncate text-[12px] text-text2">
                    {[m.year, `${m.min === m.max ? m.min : `${m.min}–${m.max}`} players`].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {m.bggId === current && (
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-label="Current match"
                    className="size-4 flex-none text-ok-fg"
                  >
                    <path
                      d="M3.5 8.5 6.5 11.5 12.5 4.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </PickerSheet>
  );
}
