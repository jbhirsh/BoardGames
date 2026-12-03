import { useId, useState, type FormEvent } from 'react';
import type { KeywordId, WishlistItem } from '../data/types';
import { WISHLIST_SECTIONS, WISHLIST_TYPES } from '../data/keywords';
import { DESC_MAX, GAME_MAX, GAME_MIN, MINS_MAX, PLAYERS_MAX } from '../data/suggestionLimits';
import { useAuth } from '../context/useAuth';
import { useWishlistItems } from '../context/useWishlistItems';
import { focusSection } from '../client/focus';
import {
  editGame,
  moveGame,
  previewBggId,
  previewGame,
  removeGame,
  type BoxArtPick,
  type Preview,
} from '../client/adminApi';
import { lookupNotice, type PreviewDetails } from '../utils/lookupNotice';
import { groupForSection } from '../utils/moveGroup';
import BggMatchSheet from './BggMatchSheet';
import BoxArtPicker from './BoxArtPicker';
import KeywordsPicker from './KeywordsPicker';
import MoveSheet from './MoveSheet';
import { BinIcon, BoxIcon, PencilIcon } from './Icons';
import ConfirmRemove from './ConfirmRemove';
import { binOpenClass, ownerIconClass } from './sharedClasses';
import {
  adminActionsClass,
  adminButtonClass,
  adminErrorClass,
  adminGhostClass,
  adminMutedClass,
  fieldClass,
  fieldLabelClass,
  sheetMainClass,
  sheetQuietClass,
} from './formClasses';

interface Props {
  item: WishlistItem;
  /**
   * The footer is too narrow for the buttons at their full size (the
   * desktop's narrowest card): they are drawn 28px and 4px apart from `sm` up.
   * A phone's are never made smaller, as its taps need the room.
   */
  compact?: boolean;
}

/**
 * We bought it, Edit and Remove for one wishlist game, whichever way it got
 * there, as a box, a pencil and a bin, each named in full ("Edit SETI: Search
 * for Extraterrestrial Intelligence"), matching the cart and YouTube buttons
 * they share a line with: 32px drawn, 44px to tap (ownerIconClass). We
 * bought it opens MoveSheet, which asks for the collection group and the
 * due label, then moves the game to Coming Soon (#375). Rendered into a footer that wraps: the three buttons
 * sit in its line, and Remove's question or the Edit form takes a
 * full-width line of its own below it. Renders nothing unless the owner is
 * signed in, and holds no state until then.
 */
export default function AdminItemControls({ item, compact = false }: Props) {
  const { admin } = useAuth();
  if (!admin) return null;
  return <Controls item={item} compact={compact} />;
}

type Mode = 'idle' | 'editing' | 'confirming';

function Controls({ item, compact }: Required<Props>) {
  const { reload } = useWishlistItems();
  const [mode, setMode] = useState<Mode>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const removeId = useId();

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await removeGame(item.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    reload();
  };

  const open = (next: Mode) => {
    setError(null);
    setMode((m) => (m === next ? 'idle' : next));
  };

  return (
    <>
      <span className={`flex items-center gap-3 ${compact ? 'sm:gap-1' : 'sm:gap-1.5'}`}>
        <button
          type="button"
          className={`${ownerIconClass} ${compact ? 'sm:size-7' : ''}`}
          aria-label={`We bought ${item.name}`}
          title={`We bought ${item.name}`}
          aria-haspopup="dialog"
          onClick={() => setBuying(true)}
        >
          <BoxIcon />
        </button>
        <button
          type="button"
          className={`${ownerIconClass} ${compact ? 'sm:size-7' : ''}`}
          aria-label={`Edit ${item.name}`}
          title={`Edit ${item.name}`}
          aria-expanded={mode === 'editing'}
          onClick={() => open('editing')}
        >
          <PencilIcon />
        </button>
        <button
          type="button"
          className={`${mode === 'confirming' ? binOpenClass : ownerIconClass} ${compact ? 'sm:size-7' : ''}`}
          aria-label={`Remove ${item.name}`}
          title={`Remove ${item.name}`}
          aria-expanded={mode === 'confirming'}
          aria-controls={mode === 'confirming' ? removeId : undefined}
          onClick={() => open('confirming')}
        >
          <BinIcon />
        </button>
      </span>
      {buying && (
        <MoveSheet
          name={item.name}
          title="We bought it"
          submitLabel="Move to Coming Soon"
          group={groupForSection(item.type)}
          onSubmit={async (group, arriving) => {
            const result = await moveGame(item.id, 'arriving', { group, arriving });
            if (!result.ok) return result.error;
            reload();
            // The card is about to leave the wishlist, taking focus with it: the list's heading gets it.
            focusSection();
            return null;
          }}
          onClose={() => setBuying(false)}
        />
      )}
      {(mode !== 'idle' || error) && (
        <div className="order-last basis-full">
          {mode === 'confirming' && (
            <ConfirmRemove
              id={removeId}
              name={item.name}
              from="the wishlist"
              busy={busy}
              onRemove={() => void remove()}
              onKeep={() => setMode('idle')}
            />
          )}
          {/* Mounted only while open, so every Edit starts from the entry as it is now. */}
          {mode === 'editing' && <EditForm item={item} onDone={() => setMode('idle')} />}
          {error && (
            <p className={adminErrorClass} role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </>
  );
}

function EditForm({ item, onDone }: Props & { onDone: () => void }) {
  const { reload } = useWishlistItems();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [game, setGame] = useState(item.name);
  const [type, setType] = useState<string>(item.type === 'suggested' ? '' : item.type);
  const [min, setMin] = useState(String(item.min));
  const [max, setMax] = useState(String(item.max));
  const [mins, setMins] = useState(String(item.mins));
  const [desc, setDesc] = useState(item.blurb);
  const [kw, setKw] = useState<Set<KeywordId>>(() => new Set(item.kw));
  const uid = useId();
  // The BoardGameGeek game the owner picked or pasted, saved with the form.
  const [picked, setPicked] = useState<PreviewDetails | null>(null);
  const [matches, setMatches] = useState<PreviewDetails[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const [bggError, setBggError] = useState<string | null>(null);
  // The cover the owner picked and framed for the box art; without one the art stays as it is.
  const [art, setArt] = useState<BoxArtPick | null>(null);
  const [artOpen, setArtOpen] = useState(false);
  const [artSrc, setArtSrc] = useState<string | null>(null);

  // The picked game's players, time and description fill the form, as saving
  // will store them; whatever the owner then types over them is kept.
  const choose = (d: PreviewDetails) => {
    setPicked(d);
    setMin(String(d.min));
    setMax(String(d.max));
    setMins(String(d.mins));
    setDesc(d.desc);
    setMatches(null);
    setBggError(null);
  };

  const findMatches = async () => {
    if (searching) return;
    setSearching(true);
    setBggError(null);
    const result = await previewGame(item.name);
    setSearching(false);
    if (!result.ok) return setBggError(result.error);
    const found = result.data.matches ?? (result.data.details ? [result.data.details] : []);
    if (found.length > 0) return setMatches(found);
    setBggError(lookupNotice(result.data.outcome, item.name, 'preview'));
  };

  const lookUpLink = async () => {
    if (searching) return;
    setSearching(true);
    setBggError(null);
    const result = await previewBggId(link);
    setSearching(false);
    if (!result.ok) return setBggError(result.error);
    const details = (result.data as Preview).details;
    if (details) return choose(details);
    setBggError(lookupNotice(result.data.outcome, link.trim(), 'preview'));
  };

  const shownMatch: PreviewDetails | null =
    picked ??
    (item.bgg === undefined
      ? null
      : {
          bggId: item.bgg,
          name: item.name,
          year: item.year,
          min: item.min,
          max: item.max,
          mins: item.mins,
          desc: '',
          kw: [],
          img: item.img,
          section: item.type,
          honours: [],
        });

  const toggleKw = (id: KeywordId) =>
    setKw((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await editGame({
      id: item.id,
      game: game.trim(),
      details: {
        min: Number(min),
        max: Number(max),
        mins: Number(mins),
        desc: desc.trim(),
        kw: [...kw],
        type: type || null,
        ...(picked && picked.bggId !== item.bgg ? { bgg: String(picked.bggId) } : {}),
        ...(art ? { art } : {}),
      },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
    reload();
  };

  const facts = shownMatch
    ? [
        `${shownMatch.min === shownMatch.max ? shownMatch.min : `${shownMatch.min}–${shownMatch.max}`} players`,
        ...(shownMatch.mins > 0 ? [`${shownMatch.mins} min`] : []),
        ...(shownMatch.year === undefined ? [] : [`${shownMatch.year}`]),
      ].join(' · ')
    : '';
  const numberClass = `${fieldClass} h-9 w-16 text-center`;
  const rowClass = 'flex min-h-14 items-center gap-3 px-3 py-2';
  return (
    <form
      className="mt-2 rounded-xl border border-border bg-bg2 p-3.5"
      onSubmit={save}
      aria-label={`Edit ${item.name}`}
    >
      <div className="flex min-h-18 items-center gap-3 rounded-xl border border-border bg-surface p-3">
        {shownMatch ? (
          <>
            <div className="relative size-12 flex-none rounded-control border border-border bg-art-matte">
              {(artSrc ?? shownMatch.img) && (
                <img
                  className="size-full rounded-control object-contain filter-(--art-dim)"
                  src={(artSrc ?? shownMatch.img) as string}
                  alt=""
                />
              )}
              <button
                type="button"
                className="absolute inset-0 cursor-pointer rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                aria-label={`Change box art for ${shownMatch.name}`}
                onClick={() => setArtOpen(true)}
              >
                <span
                  className="absolute right-0.5 bottom-0.5 flex size-4.5 items-center justify-center rounded-full bg-blue-fill text-on-fill"
                  aria-hidden="true"
                >
                  <PencilIcon />
                </span>
              </button>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] leading-[1.3] font-semibold text-dark">{shownMatch.name}</p>
              <p className={adminMutedClass}>{facts}</p>
            </div>
          </>
        ) : (
          <p className={`min-w-0 flex-1 ${adminMutedClass}`}>Not matched to a BoardGameGeek game yet.</p>
        )}
        {/* aria-disabled, not disabled: a disabled button drops focus to the page, so the sheet that
            opens when the lookup ends would hand focus back to nothing when it closes. */}
        <button
          type="button"
          className={`${adminGhostClass} h-8 flex-none rounded-full px-3 text-[14px] font-normal text-text aria-disabled:cursor-wait aria-disabled:opacity-60`}
          aria-disabled={searching || undefined}
          aria-label="Change match"
          onClick={() => void findMatches()}
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="mr-1 inline size-3.5">
            <path
              d="M5 2.5 2.5 5 5 7.5M2.5 5h8.5M11 8.5 13.5 11 11 13.5M13.5 11H5"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {searching ? 'Looking up…' : 'Change'}
        </button>
      </div>
      <button
        type="button"
        className="mt-1.5 cursor-pointer text-[12px] text-text2 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
        aria-expanded={linkOpen}
        onClick={() => setLinkOpen((o) => !o)}
      >
        Paste a BGG link or id
      </button>
      {linkOpen && (
        <div className={`${adminActionsClass} mt-1.5`}>
          <input
            className={`${fieldClass} h-8.5 min-w-0 flex-1`}
            aria-label="BoardGameGeek link or id"
            placeholder="boardgamegeek.com/boardgame/… or 453740"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void lookUpLink();
              }
            }}
          />
          <button
            type="button"
            className={adminButtonClass}
            disabled={searching || !link.trim()}
            onClick={() => void lookUpLink()}
          >
            Look up
          </button>
        </div>
      )}
      {bggError && (
        <p className={adminErrorClass} role="alert">
          {bggError}
        </p>
      )}
      {matches && (
        <BggMatchSheet
          name={item.name}
          matches={matches}
          current={item.bgg}
          onPick={choose}
          onClose={() => setMatches(null)}
        />
      )}
      <label className={`${fieldLabelClass} mt-4 mb-1 block`} htmlFor={`${uid}-game`}>
        Name
      </label>
      <input
        id={`${uid}-game`}
        className={`${fieldClass} h-11 w-full rounded-xl`}
        value={game}
        onChange={(e) => setGame(e.target.value)}
        required
        minLength={GAME_MIN}
        maxLength={GAME_MAX}
      />
      <label className={`${fieldLabelClass} mt-3 mb-1 block`} htmlFor={`${uid}-desc`}>
        Description
      </label>
      <textarea
        id={`${uid}-desc`}
        className={`${fieldClass} h-auto w-full resize-y rounded-xl py-2.5 leading-[1.4]`}
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
        maxLength={DESC_MAX}
        rows={4}
      />
      <div className="mt-4 divide-y divide-border rounded-xl border border-border bg-surface">
        <div className={rowClass}>
          <label className="flex-1 text-[14px] text-text" htmlFor={`${uid}-type`}>
            Section
          </label>
          <select
            id={`${uid}-type`}
            className="max-w-[60%] cursor-pointer bg-transparent text-right text-[16px] text-text2 focus:outline-none"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">{WISHLIST_TYPES.suggested}</option>
            {WISHLIST_SECTIONS.map((t) => (
              <option key={t} value={t}>
                {WISHLIST_TYPES[t]}
              </option>
            ))}
          </select>
        </div>
        <div className={rowClass}>
          <span className="flex-1 text-[14px] text-text">Players</span>
          <input
            className={numberClass}
            type="number"
            min={1}
            max={PLAYERS_MAX}
            value={min}
            onChange={(e) => setMin(e.target.value)}
            aria-label="Minimum players"
            required
          />
          <span className={adminMutedClass}>to</span>
          <input
            className={numberClass}
            type="number"
            min={1}
            max={PLAYERS_MAX}
            value={max}
            onChange={(e) => setMax(e.target.value)}
            aria-label="Maximum players"
            required
          />
        </div>
        <div className={rowClass}>
          <label className="flex-1 text-[14px] text-text" htmlFor={`${uid}-mins`}>
            Minutes
          </label>
          <input
            id={`${uid}-mins`}
            className={numberClass}
            type="number"
            min={0}
            max={MINS_MAX}
            value={mins}
            onChange={(e) => setMins(e.target.value)}
            required
          />
        </div>
      </div>
      <BoxArtPicker
        bggId={picked?.bggId ?? item.bgg}
        name={game.trim() || item.name}
        onChange={setArt}
        open={artOpen}
        onClose={() => setArtOpen(false)}
        onCover={setArtSrc}
      />
      <div className="mt-4 rounded-xl border border-border bg-surface">
        <KeywordsPicker value={kw} onToggle={toggleKw} />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <button type="button" className={sheetQuietClass} disabled={busy} onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className={sheetMainClass} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error && (
        <p className={adminErrorClass} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
