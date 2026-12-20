import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { editGame, moveGame, removeGame, type BoxArtPick } from '../client/adminApi';
import { focusSection } from '../client/focus';
import { GAME_MAX, GAME_MIN, MINS_MAX, PLAYERS_MAX, SHORT_MAX } from '../data/suggestionLimits';
import type { KeywordId } from '../data/types';
import { useGames } from '../context/useGames';
import { sameAwards, type OwnAward } from '../utils/awards';
import { isIsoDate, minutesChip, PLACES, playersChip, type EditTarget, type Place } from '../utils/editTarget';
import type { PreviewDetails } from '../utils/lookupNotice';
import SheetFrame from './SheetFrame';
import Segmented from './Segmented';
import BggLinkSheet from './BggLinkSheet';
import BoxArtPicker from './BoxArtPicker';
import ConfirmDeleteDialog from './ConfirmDeleteDialog';
import { AwardsRow, DescriptionsRow, RulebookRow, ToolIdeasRow } from './EditSheetRows';
import CardsRow from './CardsRow';
import KeywordsPicker from './KeywordsPicker';
import Notice from './Notice';
import StepperSheet from './StepperSheet';
import { PencilIcon } from './Icons';
import { fieldClass, sheetButtonBase, sheetMainClass } from './formClasses';
import { tapTargetClass } from './sharedClasses';

interface Props {
  target: EditTarget;
  onClose: () => void;
}

/** The order places come in: a game only moves on. */
const ORDER: Place[] = ['wanted', 'arriving', 'owned'];

const chipClass = `h-8 cursor-pointer rounded-control border border-border2 bg-bg px-3 pt-[0.5px] text-[14px] leading-none text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg3 ${tapTargetClass}`;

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

/** An ISO date as the row shows it ("Dec 3"), in the viewer's locale. */
function arrivesLabel(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Sizes a textarea to its text, line by line, as it is typed in, where the
 * browser has no `field-sizing` to do it (an older Safari left the short
 * description as one line that scrolled sideways).
 */
function useAutosize(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    // where the browser sizes it to its text itself, it follows the text's size and the screen's width too
    if (!el || (typeof CSS !== 'undefined' && CSS.supports('field-sizing: content'))) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [value]);
  return ref;
}

/**
 * The one edit sheet for any game (#456), on the wishlist, Coming Soon or in
 * the collection: the cover with its pencil, the name as the title with a
 * link icon right after it, on its line, for the BoardGameGeek match (green when matched, yellow
 * when not), a chip each for players and minutes (small stepper sheets), a
 * Where switch (Wishlist, Coming soon, Collection: a game only moves on),
 * Arrives under it for Coming soon (a row that opens the phone's own date picker), the card's one line, keywords, and two
 * rows with a button each: Descriptions (Generate) and Rulebook (Find),
 * a row with a light Delete on the left (it asks first) and Save on the right (the ✕ is the way out) (ConfirmDeleteDialog).
 *
 * Nothing here saves until Save, which sends the edit and then, if Where
 * changed, the move; a refused move leaves the edit saved and says why. The
 * sheets the rows open only change what this sheet holds. Claude runs only on
 * a tap of Generate or Find.
 */
export default function EditGameSheet({ target, onClose }: Props) {
  const { reload } = useGames();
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
  const savedAwards: OwnAward[] = target.awards
    .filter((a) => a.own && a.year !== undefined)
    .map((a) => ({ name: a.name, year: a.year ?? 0, result: a.result }));
  const [awards, setAwards] = useState<OwnAward[]>(savedAwards);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shortRef = useAutosize(short);
  const bgg = picked ? (picked.rpg ? undefined : picked.bggId) : target.bgg;
  const img = artSrc ?? picked?.img ?? target.img;

  // The picked game's players, time and description fill the sheet, as saving will store them.
  const choose = (d: PreviewDetails) => {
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
        ...(picked && (picked.rpg || picked.bggId !== target.bgg)
          ? { bgg: picked.rpg ? `https://boardgamegeek.com/rpgitem/${picked.bggId}` : String(picked.bggId) }
          : {}),
        ...(art ? { art } : {}),
      },
      // A game already on its way keeps its date unless it was changed; one moving there takes it with the move.
      ...(target.place === 'arriving' && dateChanged ? { arriving } : {}),
      ...(sameAwards(awards, savedAwards) ? {} : { awards }),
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

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const removed = await removeGame(target.id);
    setBusy(false);
    if (!removed.ok) {
      setDeleting(false);
      setError(removed.error);
      return;
    }
    reload();
    // The game is gone from where it was, taking focus with it: the list's heading gets it.
    focusSection();
    onClose();
  };

  const rank = ORDER.indexOf(target.place);
  // What a game still needs before it can move on: the move's own checks, said before Save.
  const lacks = [max > 0 ? '' : 'players', mins > 0 ? '' : 'minutes', img || art ? '' : 'box art'].filter(Boolean);
  // A role-playing item keeps no board-game id, but it is a match all the same, picked now or saved.
  const rpgNow = picked ? (picked.rpg ? picked.bggId : undefined) : target.rpg;
  const match = bgg ?? (rpgNow === undefined ? undefined : `rpg item ${rpgNow}`);
  const linked = match !== undefined;
  // Awards and Generate need a board-game id, which a role-playing item doesn't have.
  const matched = bgg !== undefined;
  return (
    <>
      <SheetFrame
        title="Edit game"
        label={`Edit ${target.name}`}
        onClose={() => {
          // A save or a delete in flight finishes first, so a refusal still has the sheet to show its reason in.
          if (!busy) onClose();
        }}
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              className={`${sheetButtonBase} border-danger-border bg-danger-bg text-danger-fg`}
              disabled={busy}
              aria-haspopup="dialog"
              onClick={() => setDeleting(true)}
            >
              Delete game
            </button>
            <button type="submit" form={`${uid}-form`} className={sheetMainClass} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        }
      >
        <form id={`${uid}-form`} className="contents" aria-label="Game details" onSubmit={(e) => void save(e)}>
          <div className="mt-2 flex items-stretch gap-4">
            <div className="relative size-28 flex-none rounded-xl border border-border bg-art-matte">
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
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
              <div className="-mt-1.5 flex items-start gap-2">
                <label className="sr-only" htmlFor={`${uid}-name`}>
                  Name
                </label>
                <textarea
                  id={`${uid}-name`}
                  rows={1}
                  className="-my-2 field-sizing-content min-w-0 flex-initial resize-none bg-transparent py-2 text-[22px] leading-7 font-bold text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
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
                  className={`-mt-px flex size-8 flex-none cursor-pointer items-center justify-center rounded-full border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} ${
                    linked ? 'border-border2 text-ok-fg' : 'border-warn-fg/40 bg-warn-bg text-warn-fg'
                  }`}
                  aria-label={linked ? `BoardGameGeek: matched (${match})` : 'BoardGameGeek: not matched yet'}
                  aria-haspopup="dialog"
                  onClick={() => setOpen('link')}
                >
                  <LinkIcon />
                </button>
              </div>
              <div className="flex items-center gap-2">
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

          <Segmented
            radio
            fill
            label="Where"
            value={place}
            onChange={setPlace}
            items={PLACES.map(({ place: p, label }) => ({ key: p, label, disabled: ORDER.indexOf(p) < rank }))}
          />

          {place !== target.place && lacks.length > 0 && (
            <Notice tone="warning">{`Needs ${lacks.join(', ')} first`}</Notice>
          )}

          {place === 'arriving' && (
            <label className="relative flex min-h-12 items-center gap-3 rounded-xl border border-field bg-bg2 px-3 text-[14px] text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue">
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
              <input
                type="date"
                aria-label="Arrives"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                value={arriving}
                // Safari doesn't always open its picker for a tap on an invisible date input: ask for it.
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) => setArriving(e.target.value)}
              />
            </label>
          )}

          <div>
            <label className="sr-only" htmlFor={`${uid}-short`}>
              Short description
            </label>
            <textarea
              id={`${uid}-short`}
              rows={1}
              ref={shortRef}
              className={`${fieldClass} block min-h-11 w-full resize-none rounded-xl py-2.5 text-[14px]! leading-5 supports-[field-sizing:content]:field-sizing-content`}
              value={short}
              placeholder="Short description"
              maxLength={SHORT_MAX}
              onChange={(e) => setShort(e.target.value.replace(/\n/g, ' '))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            <KeywordsPicker value={kw} onToggle={toggleKw} />
            <AwardsRow
              target={target}
              own={awards}
              onChange={setAwards}
              thisYear={new Date().getFullYear()}
              matched={matched}
              canGenerate={matched && bgg === target.bgg}
            />
            <DescriptionsRow
              target={target}
              onPublished={reload}
              onShort={(line) => setShort((cur) => (cur.trim() === target.short ? line : cur))}
            />
            <RulebookRow target={target} />
            {target.place !== 'wanted' && <ToolIdeasRow target={target} />}
            <CardsRow target={target} />
          </div>

          {error && <Notice tone="error">{error}</Notice>}
        </form>
      </SheetFrame>

      {deleting && (
        <ConfirmDeleteDialog
          name={target.name}
          busy={busy}
          onDelete={() => void remove()}
          onKeep={() => setDeleting(false)}
        />
      )}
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
              setMax(Math.max(max, v));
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
              setMin(Math.min(min, v));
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
              setMins(Math.max(mins, v));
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
              setFrom(Math.min(from, v));
            },
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
