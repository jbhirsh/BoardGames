import { useEffect, useId, useState, type FormEvent } from 'react';
import { previewBggId, previewGame, type Preview } from '../client/adminApi';
import { lookupNotice, type PreviewDetails } from '../utils/lookupNotice';
import { SearchIcon } from './Icons';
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

/** What a search answers: one game picked outright, a list to choose from, or why not. */
interface Lookup {
  pick?: PreviewDetails;
  found?: readonly PreviewDetails[];
  error?: string | null;
}

/** Looks `query` up: a link or id gives its one game, a name the games that have it (each once, newest first). */
async function lookup(query: string, asName = false): Promise<Lookup> {
  if (!query) return {};
  if (!asName && isIdOrLink(query)) {
    const result = await previewBggId(query);
    if (!result.ok) return { error: result.error };
    const details = (result.data as Preview).details;
    return details ? { pick: details } : { error: lookupNotice(result.data.outcome, query, 'preview') };
  }
  const result = await previewGame(query);
  if (!result.ok) return { error: result.error };
  const list = result.data.matches ?? (result.data.details ? [result.data.details] : []);
  if (list.length === 0) return { error: lookupNotice(result.data.outcome, query, 'preview') };
  const once = list.filter((m, i) => list.findIndex((o) => o.bggId === m.bggId) === i);
  return { found: once.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.bggId - b.bggId) };
}

/**
 * The sheet behind the link icon after the title (#456): one search field
 * that takes a name, a BoardGameGeek link or its id, and the games it finds
 * as a list, the current match ticked. Tapping one fills the form with its
 * details. It searches the game's own name as it opens, so the list is
 * there at once, with the current match highlighted.
 */
export default function BggLinkSheet({ name, current, onPick, onClose }: Props) {
  const fieldId = useId();
  const [text, setText] = useState(name);
  const [found, setFound] = useState<readonly PreviewDetails[] | null>(null);
  // The sheet opens searching the game's name.
  const [busy, setBusy] = useState(name.trim() !== '');
  const [error, setError] = useState<string | null>(null);

  const apply = (r: Lookup) => {
    setBusy(false);
    if (r.pick) return onPick(r.pick);
    if (r.error) return setError(r.error);
    setFound(r.found ?? null);
  };

  const search = async (e: FormEvent) => {
    e.preventDefault();
    const query = text.trim();
    if (busy || !query) return;
    setBusy(true);
    setError(null);
    apply(await lookup(query));
  };

  // The game's own name is searched as the sheet opens.
  useEffect(() => {
    let live = true;
    void lookup(name.trim(), true).then((r) => {
      if (!live) return;
      setBusy(false);
      // The game's name is searched as a name even when it is all digits ("1830"), never as an id.
      if (r.error) setError(r.error);
      else setFound(r.found ?? null);
    });
    return () => {
      live = false;
    };
  }, [name]);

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
      {busy && !found && (
        <p className="mt-3 text-center text-[14px] text-text2" role="status">
          Searching…
        </p>
      )}
      {found && (
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border" aria-label="Games found">
          {found.map((m) => (
            <li key={m.bggId}>
              <button
                type="button"
                aria-current={m.bggId === current ? 'true' : undefined}
                className={`flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2 ${m.bggId === current ? 'bg-blue-bg' : ''}`}
                onClick={() => onPick(m)}
              >
                {m.img ? (
                  <img className="size-10 flex-none rounded-control bg-art-matte object-contain" src={m.img} alt="" />
                ) : (
                  <span className="size-10 flex-none rounded-control bg-bg2" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="sr-only">Use</span>{' '}
                  <span className="block truncate text-[14px] font-semibold text-dark">{m.name}</span>{' '}
                  <span className="block truncate text-[12px] text-text2">
                    {[m.year, `${m.min === m.max ? m.min : `${m.min}–${m.max}`} players`].filter(Boolean).join(' · ')}
                  </span>{' '}
                  <span className="sr-only">{`BGG ${m.bggId}`}</span>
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
