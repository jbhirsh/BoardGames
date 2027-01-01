import { useId, useState, type SubmitEvent } from 'react';
import { searchPollGames, type GameMatch } from '../client/pollApi';
import { NAME_RE } from '../utils/displayName';
import SheetFrame from './SheetFrame';
import Notice from './Notice';
import { fieldLabelClass, sheetFieldClass, sheetMainClass, sheetQuietClass } from './formClasses';
import Clearable from './Clearable';

/**
 * "Suggest a game": a friend picks from up to ten BGG games. It searches on Search,
 * not while typing (no timed wait). A first name, which may be left blank, is asked until the
 * friend has voted.
 */
export default function AddGameSheet({
  name: known,
  remembered = '',
  onAdd,
  onClose,
}: {
  /** The name this friend votes under, "" when anonymous; null before they vote, which asks. */
  name: string | null;
  /** The name this browser gave before, to start the field from. */
  remembered?: string;
  onAdd: (bggId: number, name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const uid = useId();
  const [name, setName] = useState(known ?? remembered);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GameMatch[] | null>(null);
  const [busy, setBusy] = useState<number | 'search' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = async (e: SubmitEvent) => {
    e.preventDefault();
    if (busy !== null) return;
    setBusy('search');
    setError(null);
    const result = await searchPollGames(query.trim());
    setBusy(null);
    if (result.ok) setResults(result.data);
    else setError(result.error);
  };

  const add = async (id: number) => {
    if (busy !== null) return;
    if (name.trim() !== '' && !NAME_RE.test(name.trim())) {
      setError("Use a first name: letters, numbers, spaces and . ' - (up to 30), or leave it blank.");
      return;
    }
    setBusy(id);
    setError(null);
    const problem = await onAdd(id, name.trim());
    setBusy(null);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <SheetFrame title="Suggest a game" onClose={onClose}>
      <p className="-mt-2 text-[14px] text-text2">
        Search BoardGameGeek for a game of yours. Everyone with the link can tick it.
      </p>
      {known === null && (
        <div className="flex flex-col gap-2">
          <label className={fieldLabelClass} htmlFor={`${uid}-name`}>
            Your first name (optional)
          </label>
          <Clearable>
            <input
              id={`${uid}-name`}
              className={sheetFieldClass}
              value={name}
              maxLength={30}
              autoComplete="given-name"
              onChange={(e) => setName(e.target.value)}
            />
          </Clearable>
        </div>
      )}
      <form className="flex flex-col gap-2" onSubmit={(e) => void search(e)}>
        <label className={fieldLabelClass} htmlFor={`${uid}-q`}>
          Search
        </label>
        <div className="flex items-center gap-2">
          <Clearable className="flex-1">
            <input
              id={`${uid}-q`}
              className={`${sheetFieldClass} flex-1`}
              type="search"
              value={query}
              maxLength={80}
              enterKeyHint="search"
              onChange={(e) => setQuery(e.target.value)}
            />
          </Clearable>
          <button
            type="submit"
            className={`${sheetMainClass} w-24! flex-none`}
            disabled={query.trim().length < 2 || busy !== null}
          >
            {busy === 'search' ? '…' : 'Search'}
          </button>
        </div>
      </form>
      {error && <Notice tone="error">{error}</Notice>}
      {results && results.length === 0 && !error && (
        <Notice tone="info">BoardGameGeek has no game by that name.</Notice>
      )}
      {results && results.length > 0 && (
        <ul className="flex flex-col rounded-xl border border-border" aria-label="Search results">
          {results.map((g) => (
            <li key={g.id} className="flex items-start gap-3 border-b border-border p-3 last:border-b-0">
              {g.img ? (
                <img
                  src={g.img}
                  alt=""
                  className="size-16 flex-none rounded-xl border border-border bg-art-matte object-contain"
                  loading="lazy"
                />
              ) : (
                <span
                  className="block size-16 flex-none rounded-xl border border-border bg-art-matte"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[14px] leading-tight font-bold wrap-anywhere text-dark">
                  {g.name}
                  {g.year ? <span className="font-sans text-[12px] font-normal text-text3"> ({g.year})</span> : null}
                </div>
                <div className="mt-1 text-[12px] text-text3">
                  {g.players} players{g.dur ? ` · ${g.dur}` : ''}
                </div>
                {g.desc && <p className="mt-1 text-[14px] leading-normal text-text2">{g.desc}</p>}
              </div>
              <button
                type="button"
                className={`${sheetQuietClass} h-10! w-18! flex-none`}
                aria-label={`Add ${g.name}`}
                disabled={busy !== null}
                onClick={() => void add(g.id)}
              >
                {busy === g.id ? '…' : 'Add'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={sheetQuietClass} onClick={onClose}>
        Close
      </button>
    </SheetFrame>
  );
}
