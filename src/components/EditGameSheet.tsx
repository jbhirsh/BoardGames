import { useId, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { editGame, moveGame, removeGame, type BoxArtPick } from '../client/adminApi';
import { focusSection } from '../client/focus';
import { GAME_MAX, GAME_MIN, MINS_MAX, PLAYERS_MAX, SHORT_MAX } from '../data/suggestionLimits';
import type { KeywordId } from '../data/types';
import { useGames } from '../context/useGames';
import { sameAwards, type OwnAward } from '../utils/awards';
import { isIsoDate, minutesChip, PLACES, playersChip, type EditTarget, type Place } from '../utils/editTarget';
import type { PreviewDetails } from '../utils/lookupNotice';
import SheetFrame from './SheetFrame';
import { useLeaveGuard } from '../hooks/useLeaveGuard';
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

const chipClass = `h-8 cursor-pointer rounded-control border border-border2 bg-bg px-3 text-[14px] leading-none text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg3 ${tapTargetClass}`;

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
 * Autosizes a textarea where `field-sizing` is missing (older Safari
 * scrolled sideways).
 */
function useAutosize(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    // where the browser sizes it to its text itself, it follows the text's size and the screen's width too
    if (!el || CSS.supports('field-sizing: content')) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [value]);
  return ref;
}

/** What the sheet holds, as edited. */
interface Fields {
  name: string;
  min: number;
  max: number;
  from: number;
  mins: number;
  short: string;
  desc: string;
  kw: ReadonlySet<KeywordId>;
  arriving: string;
  picked: PreviewDetails | null;
  art: BoxArtPick | null;
  awards: OwnAward[];
}

/** What the fields are compared with: the game as opened or last saved. */
interface Before {
  opened: EditTarget;
  openedArriving: string;
  savedPick: PreviewDetails | null;
  savedAwards: OwnAward[];
}

/** The BoardGameGeek game picked since the last save, as the edit sends it; nothing when it's the same one. */
function pickedChange({ picked }: Fields, { opened, savedPick }: Before) {
  if (!picked || picked === savedPick || (!picked.rpg && picked.bggId === opened.bgg)) return {};
  return { bgg: picked.rpg ? `https://boardgamegeek.com/rpgitem/${picked.bggId}` : String(picked.bggId) };
}

// Only what the owner changed is sent. The rest, as it was, would undo an edit made meanwhile. Sent
// times would also rewrite an hours label ("1–8 hrs") as minutes.
function detailsOf(fields: Fields, before: Before) {
  const { min, max, from, mins, short, desc, kw, art } = fields;
  const { opened } = before;
  const sameKw = kw.size === opened.kw.length && opened.kw.every((k) => kw.has(k));
  return {
    ...(min !== opened.min || max !== opened.max ? { min, max } : {}),
    ...(mins !== opened.mins || from !== opened.from ? { mins, from } : {}),
    ...(desc.trim() !== opened.desc.trim() ? { desc: desc.trim() } : {}),
    ...(short.trim() !== opened.short ? { short: short.trim() } : {}),
    ...(sameKw ? {} : { kw: [...kw] }),
    ...pickedChange(fields, before),
    ...(art ? { art } : {}),
  };
}

/** The edit to send: each thing that differs from the game as opened. */
function editsOf(fields: Fields, before: Before) {
  const { name, arriving, awards } = fields;
  const { opened, openedArriving, savedAwards } = before;
  const details = detailsOf(fields, before);
  return {
    ...(name.trim() !== opened.name ? { game: name.trim() } : {}),
    ...(Object.keys(details).length > 0 ? { details } : {}),
    // An arriving game keeps its date unless changed; moves carry theirs.
    ...(opened.place === 'arriving' && arriving !== openedArriving ? { arriving } : {}),
    ...(sameAwards(awards, savedAwards) ? {} : { awards }),
  };
}

type Sent =
  | { ok: true }
  /** `saved`: the edit went in though the move didn't. `moving`: the move was what was refused. */
  | { ok: false; error: string; saved: boolean; moving: boolean };

/** Saves the edit, if there is one, then moves the game, if it moved. */
async function sendSave(
  target: EditTarget,
  { edits, place, arriving }: { edits: ReturnType<typeof editsOf> | undefined; place: Place; arriving: string },
): Promise<Sent> {
  if (edits) {
    const edited = await editGame({ id: target.id, ...edits });
    if (!edited.ok) return { ok: false, error: edited.error, saved: false, moving: false };
  }
  if (place === target.place) return { ok: true };
  const moved = await moveGame(target.id, place === 'owned' ? 'owned' : 'arriving', {
    ...(place === 'arriving' && arriving ? { arriving } : {}),
  });
  if (moved.ok) return { ok: true };
  const lead = edits ? "Saved, but it didn't move" : "It didn't move";
  return { ok: false, error: `${lead}: ${moved.error}`, saved: edits !== undefined, moving: true };
}

type Sheet = 'art' | 'link' | 'players' | 'minutes';

/** The art, name, BoardGameGeek match, players and minutes. */
function SheetTop({
  uid,
  target,
  img,
  name,
  onName,
  match,
  players,
  minutes,
  onOpen,
}: {
  uid: string;
  target: EditTarget;
  img: string | undefined;
  name: string;
  onName: (name: string) => void;
  match: number | string | undefined;
  players: string;
  minutes: string;
  onOpen: (sheet: Sheet) => void;
}) {
  return (
    <div className="mt-2 flex items-stretch gap-4">
      <div className="relative size-28 flex-none rounded-xl border border-border bg-art-matte">
        {img && <img className="size-full rounded-xl object-contain filter-(--art-dim)" src={img} alt="" />}
        <button
          type="button"
          className="absolute inset-0 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          aria-label={`Change box art for ${target.name}`}
          onClick={() => onOpen('art')}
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
            onChange={(e) => onName(e.target.value.replace(/\n/g, ' '))}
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
              match === undefined ? 'border-warn-fg/40 bg-warn-bg text-warn-fg' : 'border-border2 text-ok-fg'
            }`}
            aria-label={match === undefined ? 'BoardGameGeek: not matched yet' : `BoardGameGeek: matched (${match})`}
            aria-haspopup="dialog"
            onClick={() => onOpen('link')}
          >
            <LinkIcon />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={`${chipClass} flex-none`}
            aria-haspopup="dialog"
            onClick={() => onOpen('players')}
          >
            {players}
          </button>
          <button
            type="button"
            className={`${chipClass} flex-none`}
            aria-haspopup="dialog"
            onClick={() => onOpen('minutes')}
          >
            {minutes}
          </button>
        </div>
      </div>
    </div>
  );
}

function ArrivesField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="relative flex min-h-12 items-center gap-3 rounded-xl border border-field bg-bg2 px-3 text-[14px] text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5 flex-none text-text3">
        <path
          d="M4 7.5h16v13H4zM4 11.5h16M8 3.5v4M16 3.5v4"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="flex-1">Arrives</span>
      {value && <span className="translate-y-[-0.5px] text-text2">{arrivesLabel(value)}</span>}
      <input
        type="date"
        aria-label="Arrives"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        value={value}
        // Safari doesn't always open its picker for a tap on an invisible date input: ask for it.
        onClick={(e) => (e.currentTarget as Partial<HTMLInputElement>).showPicker?.()}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function PlayersSheet({
  min,
  max,
  onMin,
  onMax,
  onClose,
}: {
  min: number;
  max: number;
  onMin: (min: number) => void;
  onMax: (max: number) => void;
  onClose: () => void;
}) {
  return (
    <StepperSheet
      title="Players"
      low={{
        label: 'Fewest',
        value: min,
        step: 1,
        min: 1,
        max: PLAYERS_MAX,
        onChange: (v) => {
          onMin(v);
          onMax(Math.max(max, v));
        },
      }}
      high={{
        label: 'Most',
        value: max,
        step: 1,
        min: 1,
        max: PLAYERS_MAX,
        onChange: (v) => {
          onMax(v);
          onMin(Math.min(min, v));
        },
      }}
      onClose={onClose}
    />
  );
}

function MinutesSheet({
  from,
  mins,
  onFrom,
  onMins,
  onClose,
}: {
  from: number;
  mins: number;
  onFrom: (from: number) => void;
  onMins: (mins: number) => void;
  onClose: () => void;
}) {
  return (
    <StepperSheet
      title="Minutes"
      low={{
        label: 'Shortest',
        value: from,
        step: 5,
        min: 0,
        max: MINS_MAX,
        onChange: (v) => {
          onFrom(v);
          onMins(Math.max(mins, v));
        },
      }}
      high={{
        label: 'Longest',
        value: mins,
        step: 5,
        min: 0,
        max: MINS_MAX,
        onChange: (v) => {
          onMins(v);
          onFrom(Math.min(from, v));
        },
      }}
      onClose={onClose}
    />
  );
}

/**
 * The one edit sheet (#456) for any game, Where moving one way only. Only Save saves: the edit, then any move (a
 * refused move keeps the edit). Claude runs only on Generate or Find.
 */
export default function EditGameSheet({ target, onClose }: Props) {
  const { reload } = useGames();
  const uid = useId();
  // The game as the sheet opened on it, or as this sheet last saved it. Only what differs from this
  // is saved, so an edit made meanwhile (in the database) to another field is kept.
  const [opened, setOpened] = useState(target);
  const openedArriving = isIsoDate(opened.arriving) ? opened.arriving : '';
  const [name, setName] = useState(target.name);
  const [min, setMin] = useState(target.min);
  const [max, setMax] = useState(target.max);
  const [from, setFrom] = useState(target.from);
  const [mins, setMins] = useState(target.mins);
  const [short, setShort] = useState(target.short);
  const [kw, setKw] = useState<Set<KeywordId>>(() => new Set(target.kw));
  const [place, setPlace] = useState<Place>(target.place);
  const [arriving, setArriving] = useState(openedArriving);
  // The BoardGameGeek game the owner picked, saved with the sheet.
  const [picked, setPicked] = useState<PreviewDetails | null>(null);
  const [savedPick, setSavedPick] = useState<PreviewDetails | null>(null);
  const [art, setArt] = useState<BoxArtPick | null>(null);
  const [artSrc, setArtSrc] = useState<string | null>(null);
  const [open, setOpen] = useState<Sheet | null>(null);
  const [desc, setDesc] = useState(target.desc);
  const savedAwards: OwnAward[] = opened.awards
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

  const fields = { name, min, max, from, mins, short, desc, kw, arriving, picked, art, awards };
  const edits = editsOf(fields, { opened, openedArriving, savedPick, savedAwards });
  const editing = Object.keys(edits).length > 0;
  // A move refused after its edit was saved: closing on that choice loses nothing typed.
  const move = `${place} ${arriving}`;
  const [refused, setRefused] = useState<string | null>(null);
  const moving = place !== opened.place && move !== refused;
  const { leave, dialog: leaveDialog } = useLeaveGuard(editing || moving);

  /** The sheet stays open on a refused move, so what was just saved is what later changes differ from. */
  const rebase = () => {
    setOpened({
      ...opened,
      name: name.trim(),
      min,
      max,
      from,
      mins,
      desc,
      short: short.trim(),
      kw: [...kw],
      // A picked role-playing item leaves no board-game id behind.
      ...(picked && { bgg: picked.rpg ? undefined : picked.bggId }),
      arriving,
      awards: awards.map((a) => ({ ...a, own: true })),
    });
    setSavedPick(picked);
    setArt(null);
  };

  const save = async (e: SubmitEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!editing && place === target.place) return onClose();
    setBusy(true);
    setError(null);
    const result = await sendSave(target, { edits: editing ? edits : undefined, place, arriving });
    if (!result.ok) {
      // A move refused after its edit was saved keeps the sheet open on what was saved.
      if (result.saved) {
        rebase();
        setRefused(move);
      }
      setBusy(false);
      setError(result.error);
      if (result.moving) reload();
      return;
    }
    reload();
    // A game moved leaves where it was, taking focus with it: the list's heading gets it.
    if (place !== target.place) focusSection();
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
  // Awards and Generate need a board-game id, which a role-playing item doesn't have.
  const matched = bgg !== undefined;
  return (
    <>
      <SheetFrame
        title="Edit game"
        label={`Edit ${target.name}`}
        onClose={() => {
          // Wait out in-flight saves or deletes, so refusals can show.
          if (busy) return false;
          return leave(onClose);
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
          <SheetTop
            uid={uid}
            target={target}
            img={img}
            name={name}
            onName={setName}
            match={match}
            players={playersChip(min, max)}
            minutes={minutesChip(from, mins)}
            onOpen={setOpen}
          />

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

          {place === 'arriving' && <ArrivesField value={arriving} onChange={setArriving} />}

          <div>
            <label className="sr-only" htmlFor={`${uid}-short`}>
              Short description
            </label>
            <textarea
              id={`${uid}-short`}
              rows={1}
              ref={shortRef}
              className={`${fieldClass} block min-h-11 w-full resize-none rounded-xl py-2.5 leading-5 supports-[field-sizing:content]:field-sizing-content`}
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
              onShort={(line) => setShort((cur) => (cur.trim() === opened.short ? line : cur))}
            />
            <RulebookRow target={target} onPublished={reload} />
            {target.place !== 'wanted' && <ToolIdeasRow target={target} />}
            <CardsRow target={target} />
          </div>

          {error && <Notice tone="error">{error}</Notice>}
        </form>
      </SheetFrame>

      {leaveDialog}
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
        <PlayersSheet min={min} max={max} onMin={setMin} onMax={setMax} onClose={() => setOpen(null)} />
      )}
      {open === 'minutes' && (
        <MinutesSheet from={from} mins={mins} onFrom={setFrom} onMins={setMins} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
