import { useId, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { editGame, moveGame, type BoxArtPick } from '../client/adminApi';
import { focusSection } from '../client/focus';
import { GAME_MAX, GAME_MIN, MINS_MAX, PLAYERS_MAX, SHORT_MAX } from '../data/suggestionLimits';
import type { KeywordId } from '../data/types';
import { useGames } from '../context/useGames';
import { useModalSheet } from '../hooks/useModalSheet';
import { isIsoDate, minutesChip, PLACES, playersChip, type EditTarget, type Place } from '../utils/editTarget';
import type { PreviewDetails } from '../utils/lookupNotice';
import Backdrop from './Backdrop';
import BggLinkSheet from './BggLinkSheet';
import BoxArtPicker from './BoxArtPicker';
import { LongDescriptionRow, RulebookRow } from './EditSheetRows';
import KeywordsPicker from './KeywordsPicker';
import Notice from './Notice';
import StepperSheet from './StepperSheet';
import { PencilIcon } from './Icons';
import { fieldClass } from './formClasses';
import { tapTargetClass } from './sharedClasses';

interface Props {
  target: EditTarget;
  onClose: () => void;
}

/** The order places come in: a game only moves on. */
const ORDER: Place[] = ['wanted', 'arriving', 'owned'];

const footButtonClass =
  'h-11 w-full cursor-pointer rounded-xl border px-4 text-[16px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-wait disabled:opacity-60';
const chipClass = `h-8 cursor-pointer rounded-full border border-border2 bg-bg px-3 pt-[0.5px] text-[14px] leading-none text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg3 ${tapTargetClass}`;

const LinkIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4.5">
    <path
      d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.7.7M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.7-.7"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * The one edit sheet for any game (#456), on the wishlist, Coming Soon or in
 * the collection: the cover with its pencil, the name as the title with a
 * link icon after it for the BoardGameGeek match (green when matched, yellow
 * when not), a chip each for players and minutes (small stepper sheets), a
 * Where switch (Wishlist, Coming soon, Collection: a game only moves on),
 * Arrives under it for Coming soon, the card's one line, keywords, and two
 * rows with a button each: Long description (Draft) and Rulebook (Find).
 *
 * Nothing here saves until Save, which sends the edit and then, if Where
 * changed, the move; a refused move leaves the edit saved and says why. The
 * sheets the rows open only change what this sheet holds. Claude runs only on
 * a tap of Draft or Find.
 */
/** An ISO date as the row shows it ("Dec 3"), in the viewer's locale. */
function arrivesLabel(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function EditGameSheet({ target, onClose }: Props) {
  const { reload } = useGames();
  const ref = useModalSheet(onClose);
  const uid = useId();
  const [name, setName] = useState(target.name);
  const [min, setMin] = useState(target.min);
  const [max, setMax] = useState(target.max);
  const [from, setFrom] = useState(target.from);
  const [mins, setMins] = useState(target.mins);
  const [short, setShort] = useState(target.short);
  const [kw, setKw] = useState<Set<KeywordId>>(() => new Set(target.kw));
  const [place, setPlace] = useState<Place>(target.place);
  const [arriving, setArriving] = useState(isIsoDate(target.arriving) ? target.arriving : '');
  // The BoardGameGeek game the owner picked, saved with the sheet.
  const [picked, setPicked] = useState<PreviewDetails | null>(null);
  const [art, setArt] = useState<BoxArtPick | null>(null);
  const [artSrc, setArtSrc] = useState<string | null>(null);
  const [open, setOpen] = useState<'art' | 'link' | 'players' | 'minutes' | null>(null);
  const [desc, setDesc] = useState(target.desc);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bgg = picked?.bggId ?? target.bgg;
  const img = artSrc ?? picked?.img ?? target.img;

  // The picked game's players, time and description fill the sheet, as saving will store them.
  const choose = (d: PreviewDetails) => {
    // A cover picked for the old game isn't one of the new game's editions: the picker is keyed by
    // the game, so it unmounts without clearing what it handed up.
    if (d.bggId !== bgg) {
      setArt(null);
      setArtSrc(null);
    }
    setPicked(d);
    setMin(d.min);
    setMax(d.max);
    setFrom(d.mins);
    setMins(d.mins);
    setDesc(d.desc);
    setOpen(null);
  };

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
    const dateChanged = arriving !== (isIsoDate(target.arriving) ? target.arriving : '');
    const edited = await editGame({
      id: target.id,
      game: name.trim(),
      details: {
        // Only what the owner changed: sending the times as they were would rewrite an hours label ("1–8 hrs") as minutes.
        ...(min !== target.min || max !== target.max ? { min, max } : {}),
        ...(mins !== target.mins || from !== target.from ? { mins, from } : {}),
        desc: desc.trim(),
        ...(short.trim() !== target.short ? { short: short.trim() } : {}),
        kw: [...kw],
        ...(picked && picked.bggId !== target.bgg ? { bgg: String(picked.bggId) } : {}),
        ...(art ? { art } : {}),
      },
      // A game already on its way keeps its date unless it was changed; one moving there takes it with the move.
      ...(target.place === 'arriving' && dateChanged ? { arriving } : {}),
    });
    if (!edited.ok) {
      setBusy(false);
      setError(edited.error);
      return;
    }
    if (place !== target.place) {
      const moved = await moveGame(target.id, place === 'owned' ? 'owned' : 'arriving', {
        ...(place === 'arriving' && arriving ? { arriving } : {}),
      });
      if (!moved.ok) {
        // The edit is saved; the move is what was refused.
        setBusy(false);
        setError(`Saved, but it didn't move: ${moved.error}`);
        reload();
        return;
      }
      reload();
      // The game is leaving where it was, taking focus with it: the list's heading gets it.
      focusSection();
    } else reload();
    setBusy(false);
    onClose();
  };

  const rank = ORDER.indexOf(target.place);
  // What a game still needs before it can move on: the move's own checks, said before Save.
  const lacks = [max > 0 ? '' : 'players', mins > 0 ? '' : 'minutes', img || art ? '' : 'box art'].filter(Boolean);
  const matched = bgg !== undefined;
  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${target.name}`}
        tabIndex={-1}
        className="relative flex max-h-[92dvh] w-full flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-panel border border-border bg-surface px-4 pb-8.5 shadow-(--shadow-dialog) sm:max-w-120 sm:rounded-panel"
      >
        <span className="absolute top-6 right-4 z-10 flex">
          <button
            type="button"
            className={`flex size-6 cursor-pointer items-center justify-center rounded-full bg-bg2 text-text2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
            aria-label="Close"
            onClick={onClose}
          >
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </span>

        <form className="contents" aria-label="Game details" onSubmit={(e) => void save(e)}>
          <div className="mb-1 flex items-center gap-6 pt-19">
            <div className="relative size-22 flex-none rounded-xl border border-border bg-art-matte">
              {img && <img className="size-full rounded-xl object-contain filter-(--art-dim)" src={img} alt="" />}
              <button
                type="button"
                className="absolute inset-0 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                aria-label={`Change box art for ${target.name}`}
                onClick={() => setOpen('art')}
              >
                <span
                  className="absolute -right-2 -bottom-2 flex size-6 items-center justify-center rounded-full bg-blue-fill text-on-fill [&_svg]:translate-y-[-0.375px]"
                  aria-hidden="true"
                >
                  <PencilIcon />
                </span>
              </button>
            </div>
            <div className="flex w-fit max-w-full min-w-0 flex-col gap-3.5">
              <div className="flex items-center gap-2">
                <label className="sr-only" htmlFor={`${uid}-name`}>
                  Name
                </label>
                <textarea
                  id={`${uid}-name`}
                  rows={1}
                  className="field-sizing-content min-w-0 flex-initial resize-none bg-transparent py-2 text-[22px] leading-7 font-bold text-dark focus:outline-none"
                  value={name}
                  onChange={(e) => setName(e.target.value.replace(/\n/g, ' '))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault();
                  }}
                  required
                  minLength={GAME_MIN}
                  maxLength={GAME_MAX}
                />
                <button
                  type="button"
                  className={`flex size-7 flex-none cursor-pointer items-center justify-center rounded-full border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} ${
                    matched ? 'border-border2 text-ok-fg' : 'border-warn-fg/40 bg-warn-bg text-warn-fg'
                  }`}
                  aria-label={matched ? `BoardGameGeek: matched (${bgg})` : 'BoardGameGeek: not matched yet'}
                  aria-haspopup="dialog"
                  onClick={() => setOpen('link')}
                >
                  <LinkIcon />
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`${chipClass} flex-none`}
                  aria-haspopup="dialog"
                  onClick={() => setOpen('players')}
                >
                  {playersChip(min, max)}
                </button>
                <button
                  type="button"
                  className={`${chipClass} flex-none`}
                  aria-haspopup="dialog"
                  onClick={() => setOpen('minutes')}
                >
                  {minutesChip(from, mins)}
                </button>
              </div>
            </div>
          </div>

          <div
            role="radiogroup"
            aria-label="Where"
            className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-border bg-bg2 p-0.75"
          >
            {PLACES.map(({ place: p, label }) => {
              const on = place === p;
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={ORDER.indexOf(p) < rank}
                  className={`relative h-9 cursor-pointer rounded-lg text-[14px] font-medium after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40 ${
                    on ? 'bg-bg3 text-dark shadow-(--shadow-sm)' : 'text-text2'
                  }`}
                  onClick={() => setPlace(p)}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {place !== target.place && lacks.length > 0 && (
            <Notice tone="warning" className="mb-3">{`Needs ${lacks.join(', ')} first`}</Notice>
          )}

          {place === 'arriving' && (
            <label className="relative flex min-h-12 items-center gap-3 rounded-xl border border-border bg-bg2 px-3 text-[14px] text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5 flex-none text-text3">
                <path
                  d="M4 7h16v13H4zM4 11h16M8 3v4M16 3v4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="flex-1">Arrives</span>
              {arriving && <span className="text-text2">{arrivesLabel(arriving)}</span>}
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4 flex-none text-text3">
                <path
                  d="M6 3.5 10.5 8 6 12.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <input
                type="date"
                aria-label="Arrives"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                value={arriving}
                onChange={(e) => setArriving(e.target.value)}
              />
            </label>
          )}

          <div>
            <label className="mb-1.5 block text-[12px] text-text2" htmlFor={`${uid}-short`}>
              Short description
            </label>
            <textarea
              id={`${uid}-short`}
              rows={1}
              className={`${fieldClass} block field-sizing-content min-h-11 w-full resize-none rounded-xl py-2.5 text-[14px]! leading-5`}
              value={short}
              maxLength={SHORT_MAX}
              onChange={(e) => setShort(e.target.value.replace(/\n/g, ' '))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          </div>

          <div className="rounded-xl border border-border bg-surface">
            <KeywordsPicker value={kw} onToggle={toggleKw} />
          </div>
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            <LongDescriptionRow target={target} onPublished={reload} />
            <RulebookRow target={target} />
          </div>

          <div className="mt-2 grid grid-cols-2 gap-3">
            <button
              type="button"
              className={`${footButtonClass} border-border bg-bg text-dark`}
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`${footButtonClass} border-blue-fill bg-blue-fill text-on-fill`}
              disabled={busy}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
        </form>
      </div>

      <BoxArtPicker
        bggId={bgg}
        name={name.trim() || target.name}
        onChange={setArt}
        open={open === 'art'}
        onClose={() => setOpen(null)}
        onCover={setArtSrc}
      />
      {open === 'link' && (
        <BggLinkSheet name={target.name} current={bgg} onPick={choose} onClose={() => setOpen(null)} />
      )}
      {open === 'players' && (
        <StepperSheet
          title="Players"
          low={{
            label: 'Fewest',
            value: min,
            step: 1,
            min: 1,
            max: PLAYERS_MAX,
            onChange: (v) => {
              setMin(v);
              if (v > max) setMax(v);
            },
          }}
          high={{
            label: 'Most',
            value: max,
            step: 1,
            min: 1,
            max: PLAYERS_MAX,
            onChange: (v) => {
              setMax(v);
              if (v < min) setMin(v);
            },
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'minutes' && (
        <StepperSheet
          title="Minutes"
          low={{
            label: 'Shortest',
            value: from,
            step: 5,
            min: 0,
            max: MINS_MAX,
            onChange: (v) => {
              setFrom(v);
              if (v > mins) setMins(v);
            },
          }}
          high={{
            label: 'Longest',
            value: mins,
            step: 5,
            min: 0,
            max: MINS_MAX,
            onChange: (v) => {
              setMins(v);
              if (v < from) setFrom(v);
            },
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>,
    document.body,
  );
}
