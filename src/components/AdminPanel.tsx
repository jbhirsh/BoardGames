import { useCallback, useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { GAME_MAX, GAME_MIN, NAME_MAX, NOTE_MAX } from '../data/suggestionLimits';
import { getDisplayName, setDisplayName } from '../client/displayName';
import { useWishlistItems } from '../context/useWishlistItems';
import { useAlreadyListed } from '../context/useAlreadyListed';
import { isValidDisplayName, NAME_HINT } from '../utils/displayName';
import { lookupNotice, type LookupOutcome, type PreviewDetails } from '../utils/lookupNotice';
import { normalizeName } from '../utils/normalizeName';
import {
  addGame,
  decideSuggestion,
  fetchPending,
  previewGame,
  type ApprovalChoice,
  type BoxArtPick,
  type PendingSuggestion,
} from '../client/adminApi';
import BoxArtPicker from './BoxArtPicker';
import Notice from './Notice';
import PreviewCard from './PreviewCard';
import BggMatchSheet from './BggMatchSheet';
import {
  adminActionsClass,
  adminButtonClass,
  adminErrorClass,
  adminGhostClass,
  adminLookUpClass,
  adminMutedClass,
  adminSubtitleClass,
  fieldClass,
  fieldLabelClass,
  fieldsClass,
  formActionsClass,
  formStatusClass,
  optionalClass,
  submitClass,
} from './formClasses';
import Clearable from './Clearable';

type Queue = { kind: 'loading' } | { kind: 'ready'; items: PendingSuggestion[] } | { kind: 'error' };

type Decide = (item: PendingSuggestion, decision: 'approve' | 'deny', choice?: ApprovalChoice) => void;
/** Runs a task once the ones queued before it have settled. */
type InTurn = <T>(task: () => Promise<T>) => Promise<T>;

/**
 * A pending suggestion: editable name, BGG's match, approve/deny. The
 * spelling is looked up in turn, to avoid bursts; other names on request
 * or before approving. Approved mid-lookup or after outage, the server
 * looks up. Unannounced, as rows load together.
 */
function QueueRow({
  item,
  busy,
  onDecide,
  inTurn,
}: {
  item: PendingSuggestion;
  busy: boolean;
  onDecide: Decide;
  inTurn: InTurn;
}) {
  const listed = useAlreadyListed();
  const [game, setGame] = useState(item.game);
  const [looked, setLooked] = useState<Looked | null>(null);
  // The name a lookup is out for; the friend's from the start.
  const [lookingFor, setLookingFor] = useState<string | null>(item.game);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  // The cover the owner picked and framed for this game's box art, if any.
  const [art, setArt] = useState<BoxArtPick | null>(null);
  const [artOpen, setArtOpen] = useState(false);
  const [artSrc, setArtSrc] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  // Sends a lookup (`queued` waits for earlier rows), replacing any
  // pending; a newer one or unmount aborts.
  const fetchPreview = useCallback(
    (name: string, queued = false) => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      const send = () => (controller.signal.aborted ? Promise.resolve(null) : previewGame(name, controller.signal));
      void (queued ? inTurn(send) : send()).then((result) => {
        if (!result || controller.signal.aborted) return;
        setLookingFor(null);
        if (result.ok) {
          setLooked({
            game: name,
            outcome: result.data.outcome,
            details: result.data.details,
            matches: result.data.matches,
          });
        } else setError(result.error);
      });
    },
    [inTurn],
  );

  useEffect(() => {
    fetchPreview(item.game, true);
    return () => inFlight.current?.abort();
  }, [item.game, fetchPreview]);

  const lookUp = (name: string) => {
    setLookingFor(name);
    setError(null);
    fetchPreview(name);
  };

  const typed = game.trim();
  const renamed = typed !== item.game;
  // A lookup only counts for the name it was made for, as on the add form.
  const current = looked?.game === typed ? looked : null;
  const lookingUp = lookingFor === typed;

  const approve = () => {
    if (renamed) {
      // The server only checks stored entries, as for an add.
      const known = listed(typed);
      if (known) {
        setError(known);
        return;
      }
    }
    const rename = renamed ? { game: typed } : {};
    // Several games share the name: the owner says which, never a guess.
    if (current?.outcome === 'ambiguous') {
      setChoosing(true);
      return;
    }
    // After an outage the server retries; other misses approve without
    // details, as shown.
    if (current?.outcome === 'unavailable') onDecide(item, 'approve', rename);
    else if (current) {
      const bggId = current.details?.bggId;
      onDecide(item, 'approve', {
        ...rename,
        details: current.details ?? null,
        ...(art && bggId !== undefined ? { art } : {}),
      });
    } else if (renamed && !lookingUp) lookUp(typed);
    else onDecide(item, 'approve', rename);
  };

  const notice = current && !current.details ? lookupNotice(current.outcome, current.game, 'queue') : null;
  return (
    <li className="flex flex-col flex-nowrap items-stretch justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <form
          className="flex min-w-0 flex-[1_1_220px] items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            lookUp(typed);
          }}
        >
          <Clearable
            className="flex-1"
            value={game}
            onClear={() => {
              setGame('');
              setError(null);
            }}
          >
            <input
              className={`${fieldClass} h-11 flex-1 font-semibold sm:h-8.5`}
              aria-label={`Game name for ${item.name}'s suggestion “${item.game}”`}
              value={game}
              onChange={(e) => {
                setGame(e.target.value);
                setError(null);
              }}
              required
              minLength={GAME_MIN}
              maxLength={GAME_MAX}
            />
          </Clearable>
          <button
            type="submit"
            className={adminLookUpClass}
            aria-label={`Look up the name for ${item.name}'s suggestion “${item.game}”`}
          >
            Look up
          </button>
        </form>
        <div className={adminActionsClass}>
          <button
            type="button"
            className={adminButtonClass}
            aria-label={`Approve ${typed || item.game}`}
            disabled={busy}
            onClick={approve}
          >
            Approve
          </button>
          <button
            type="button"
            className={adminGhostClass}
            aria-label={`Deny ${typed || item.game}`}
            disabled={busy}
            onClick={() => onDecide(item, 'deny')}
          >
            Deny
          </button>
        </div>
      </div>
      <p className={adminMutedClass}>
        from {item.name}
        {/* Only a real rename says what the friend typed: a change of case
            or punctuation is BoardGameGeek's spelling, applied already. */}
        {renamed && normalizeName(typed) !== normalizeName(item.game) && ` as “${item.game}”`}
        {item.note ? `: “${item.note}”` : ''}
      </p>
      <div className="empty:hidden">
        {lookingUp && <p className={adminMutedClass}>Looking up “{typed}” on BoardGameGeek…</p>}
        {!lookingUp && current?.details && (
          <PreviewCard details={current.details} queued artSrc={artSrc} onEditArt={() => setArtOpen(true)} />
        )}
        {!lookingUp && current?.details && (
          <BoxArtPicker
            bggId={current.details.bggId}
            name={current.details.name || typed}
            onChange={setArt}
            open={artOpen}
            onClose={() => setArtOpen(false)}
            onCover={setArtSrc}
          />
        )}
        {!lookingUp && notice && (
          <Notice tone="warning" live={false} className="mt-1 max-w-[60ch]">
            {notice}
            {current?.matches && (
              <>
                {' '}
                <button type="button" className={adminGhostClass} onClick={() => setChoosing(true)}>
                  Choose which one
                </button>
              </>
            )}
          </Notice>
        )}
        {choosing && current?.matches && (
          <ChooseMatch
            looked={current}
            matches={current.matches}
            onPick={setLooked}
            onClose={() => setChoosing(false)}
          />
        )}
        {!lookingUp && !current && renamed && !error && (
          <p className={adminMutedClass}>Look the corrected name up to check its details; Approve does that first.</p>
        )}
        {error && <p className={adminErrorClass}>{error}</p>}
      </div>
    </li>
  );
}

/** The pending suggestions, each with what BoardGameGeek has for it and the same approve/deny choice the email offers. */
function PendingQueue({ onWaiting }: { onWaiting: (waiting: number) => void }) {
  const { reload } = useWishlistItems();
  const [queue, setQueue] = useState<Queue>({ kind: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // An approval whose BoardGameGeek lookup filled nothing in, said here
  // since the row it came from is gone.
  const [notice, setNotice] = useState<string | null>(null);
  // The rows' first lookups, one at a time in row order.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback<InTurn>((task) => {
    const run = line.current.then(task);
    line.current = run.catch(() => undefined);
    return run;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchPending(controller.signal)
      .then((items) => setQueue({ kind: 'ready', items }))
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setQueue({ kind: 'error' });
      });
    return () => controller.abort();
  }, []);

  const waiting = queue.kind === 'ready' ? queue.items.length : 0;
  useEffect(() => onWaiting(waiting), [onWaiting, waiting]);

  const decide = async (...[item, decision, choice]: Parameters<Decide>) => {
    if (busy) return;
    setBusy(item.id);
    setError(null);
    setNotice(null);
    const result = await decideSuggestion(item.id, decision, choice);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setQueue((q) => (q.kind === 'ready' ? { kind: 'ready', items: q.items.filter((i) => i.id !== item.id) } : q));
    if (decision === 'approve') {
      setNotice(lookupNotice(result.data.lookup, choice?.game ?? item.game, 'approved'));
      reload();
    }
  };

  return (
    <div className="admin-queue">
      <h4 className={adminSubtitleClass}>Waiting for a decision</h4>
      {queue.kind === 'loading' && <p className={adminMutedClass}>Loading…</p>}
      {queue.kind === 'error' && (
        <p className={adminMutedClass}>Couldn't load the queue. Reload the page to try again.</p>
      )}
      {queue.kind === 'ready' && queue.items.length === 0 && <p className={adminMutedClass}>Nothing waiting.</p>}
      {queue.kind === 'ready' && queue.items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {queue.items.map((item) => (
            <QueueRow
              key={item.id}
              item={item}
              busy={busy !== null}
              onDecide={(i, d, c) => void decide(i, d, c)}
              inTurn={inTurn}
            />
          ))}
        </ul>
      )}
      {/*
       * Only decision outcomes are announced, by this region, so the notice
       * doesn't double.
       */}
      <div aria-live="polite">
        {notice && (
          <Notice tone="warning" live={false} className="mt-3 max-w-[60ch]">
            {notice}
          </Notice>
        )}
        {error && (
          <p className={adminErrorClass} role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

type AddStatus =
  { kind: 'idle' } | { kind: 'busy' } | { kind: 'added'; game: string } | { kind: 'error'; message: string };

/** A lookup's answer, kept for the name it was made for: typing another name sets it aside. */
interface Looked {
  game: string;
  outcome: LookupOutcome;
  details?: PreviewDetails;
  /** With `ambiguous`: every game BoardGameGeek has under the name, until the owner picks one. */
  matches?: PreviewDetails[];
}

/**
 * Sheet for several matches: the pick replaces the lookup as the only one,
 * and closes.
 */
function ChooseMatch({
  looked,
  matches,
  onPick,
  onClose,
}: {
  looked: Looked;
  matches: PreviewDetails[];
  onPick: (found: Looked) => void;
  onClose: () => void;
}) {
  return (
    <BggMatchSheet
      name={looked.game}
      matches={matches}
      onPick={(details) => {
        onPick({ game: looked.game, outcome: 'found', details });
        onClose();
      }}
      onClose={onClose}
    />
  );
}

/**
 * Adds straight to the wishlist: first press shows BGG's finding, the next
 * adds, with details or without.
 */
function AddGameForm() {
  const { reload } = useWishlistItems();
  const listed = useAlreadyListed();
  const [game, setGame] = useState('');
  const [name, setName] = useState(() => getDisplayName() ?? 'Jess');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<AddStatus>({ kind: 'idle' });
  const [looked, setLooked] = useState<Looked | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [choosing, setChoosing] = useState(false);
  // The cover the owner picked and framed for the game's box art, if any.
  const [art, setArt] = useState<BoxArtPick | null>(null);
  const [artOpen, setArtOpen] = useState(false);
  const [artSrc, setArtSrc] = useState<string | null>(null);
  const uid = useId();

  const typed = game.trim();
  const current = looked?.game === typed ? looked : null;
  const busy = status.kind === 'busy';

  const lookUp = async () => {
    setStatus({ kind: 'busy' });
    setLookingUp(true);
    const result = await previewGame(typed);
    setLookingUp(false);
    if (!result.ok) {
      setStatus({ kind: 'error', message: result.error });
      return;
    }
    setLooked({
      game: typed,
      outcome: result.data.outcome,
      details: result.data.details,
      matches: result.data.matches,
    });
    setStatus({ kind: 'idle' });
  };

  const onSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmedName = name.trim();
    if (!isValidDisplayName(trimmedName)) {
      setStatus({ kind: 'error', message: NAME_HINT });
      return;
    }
    // The server refuses a game we own or one already on the wishlist too;
    // this says so before asking.
    const known = listed(game);
    if (known) {
      setStatus({ kind: 'error', message: known });
      return;
    }
    if (!current) {
      await lookUp();
      return;
    }
    // Several games share the name: the owner says which, never a guess.
    if (current.outcome === 'ambiguous') {
      setChoosing(true);
      return;
    }
    setStatus({ kind: 'busy' });
    const result = await addGame({
      game: typed,
      name: trimmedName,
      note: note.trim(),
      details: current.details ?? null,
      ...(art && current.details?.bggId !== undefined ? { art } : {}),
    });
    if (!result.ok) {
      setStatus({ kind: 'error', message: result.error });
      return;
    }
    setDisplayName(trimmedName);
    setStatus({ kind: 'added', game: typed });
    setGame('');
    setNote('');
    setLooked(null);
    reload();
  };

  const found = current?.details;
  const notice = current && !found ? lookupNotice(current.outcome, current.game, 'preview') : null;
  let label = 'Look up';
  if (busy) label = lookingUp ? 'Looking up…' : 'Adding…';
  else if (current) label = found ? 'Add to wishlist' : current.matches ? 'Choose which one' : 'Add anyway';

  return (
    <form className="mt-2" onSubmit={(e) => void onSubmit(e)} aria-labelledby={`${uid}-title`}>
      <h4 id={`${uid}-title`} className={adminSubtitleClass}>
        Add a game
      </h4>
      <div className={fieldsClass}>
        <label className={fieldLabelClass} htmlFor={`${uid}-game`}>
          Game
        </label>
        <Clearable value={game} onClear={() => setGame('')}>
          <input
            id={`${uid}-game`}
            className={`${fieldClass} h-11`}
            value={game}
            onChange={(e) => setGame(e.target.value)}
            required
            minLength={GAME_MIN}
            maxLength={GAME_MAX}
            placeholder="Ark Nova"
          />
        </Clearable>
        <label className={fieldLabelClass} htmlFor={`${uid}-name`}>
          Added by
        </label>
        <Clearable value={name} onClear={() => setName('')}>
          <input
            id={`${uid}-name`}
            className={`${fieldClass} h-11`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={NAME_MAX}
          />
        </Clearable>
        <label className={fieldLabelClass} htmlFor={`${uid}-note`}>
          Note <span className={optionalClass}>(optional)</span>
        </label>
        <Clearable value={note} onClear={() => setNote('')}>
          <input
            id={`${uid}-note`}
            className={`${fieldClass} h-11`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={NOTE_MAX}
            placeholder="Shown in quotes"
          />
        </Clearable>
      </div>
      {/* One live region for the lookup's answer, so the notice in it doesn't announce itself twice. */}
      <div aria-live="polite">
        {found && <PreviewCard details={found} artSrc={artSrc} onEditArt={() => setArtOpen(true)} />}
        {found && (
          <BoxArtPicker
            bggId={found.bggId}
            name={found.name || typed}
            onChange={setArt}
            open={artOpen}
            onClose={() => setArtOpen(false)}
            onCover={setArtSrc}
          />
        )}
        {notice && (
          <Notice tone="warning" live={false} className="mt-3 max-w-[60ch]">
            {notice}
          </Notice>
        )}
      </div>
      {choosing && current?.matches && (
        <ChooseMatch looked={current} matches={current.matches} onPick={setLooked} onClose={() => setChoosing(false)} />
      )}
      <div className={formActionsClass}>
        <button type="submit" className={submitClass} disabled={busy}>
          {label}
        </button>
        {current && !found && !current.matches && (
          <button type="button" className={adminGhostClass} disabled={busy} onClick={() => void lookUp()}>
            Look up again
          </button>
        )}
        <span className={formStatusClass} role="status" aria-live="polite">
          {status.kind === 'added' && `${status.game} is on the wishlist.`}
          {status.kind === 'error' && status.message}
        </span>
      </div>
    </form>
  );
}

/** Everything the signed-in owner can do that isn't tied to one card. */
export default function AdminPanel({ onWaiting }: { onWaiting: (waiting: number) => void }) {
  return (
    <section className="px-5 py-4" aria-label="Owner tools">
      <h3 className="mb-3 text-[22px] font-bold text-dark">Owner tools</h3>
      <PendingQueue onWaiting={onWaiting} />
      <AddGameForm />
    </section>
  );
}
