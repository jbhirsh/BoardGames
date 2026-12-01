import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { discardWriteUp, draftWriteUp, publishWriteUp, type DraftSection } from '../client/writeUpApi';
import { BODY_MAX, HEADING_MAX, SECTIONS_MAX, SECTIONS_MIN } from '../data/writeUpLimits';
import { useModalSheet } from '../hooks/useModalSheet';
import {
  checkMessage,
  flagsStillThere,
  publishProblem,
  withNewSection,
  withSection,
  withoutSection,
  type EditSection,
} from '../utils/writeUpEdit';
import Backdrop from './Backdrop';
import Notice from './Notice';
import { PlusIcon } from './Icons';
import ToolIdeas from './ToolIdeas';
import { fieldClass, fieldLabelClass } from './formClasses';
import {
  addSectionClass,
  countClass,
  footDiscardClass,
  footPrimaryClass,
  footSecondaryClass,
  labelRowClass,
  removeSectionClass,
  sectionBoxClass,
  sectionFieldClass,
  writeUpSectionHeadClass,
  writeUpSectionNameClass,
  sectionNumberClass,
  sheetArtClass,
  sheetBodyClass,
  sheetClass,
  sheetCloseClass,
  sheetEyebrowClass,
  sheetFootClass,
  sheetHeadClass,
  sheetIntroClass,
  sheetNameClass,
  sheetNoticeClass,
  sheetTitleClass,
} from './writeUpClasses';

interface Props {
  /** The game's id, which every call names. */
  gameId: string;
  /** Its name, as the title says it. */
  name: string;
  /** Its box art, beside the title; none, or art that fails to load, and the title stands alone. */
  img?: string;
  /** The draft to start from. */
  draft: DraftSection[];
  /** What the run's tools job said, for the ideas under the sections to say when there are none. */
  toolsNote: string | null;
  /** Published: the draft is gone, and the game has a write-up. */
  onPublished: () => void;
  /** Drafted again: this is the draft now. */
  onRedrafted: (draft: DraftSection[]) => void;
  /** Discarded: the draft is gone, and the game still has no write-up. */
  onDiscarded: () => void;
  /** Closed with the draft kept (Close, Escape, the backdrop). */
  onClose: () => void;
}

/** What the sheet is waiting on, if anything. */
type Busy = 'publishing' | 'drafting' | 'discarding' | null;

/**
 * The owner's check of a drafted write-up (#391): each section's heading and
 * text to edit, within the API's limits (data/writeUpLimits.ts, counted as
 * typed), and under a section the words the draft's check found in none of
 * the sources, as a Notice. Sections can be added and removed, 1 to 5,
 * each section's Remove first in it, beside its name. The header shows the
 * game's box art when it has some that loads, beside the title, which is
 * named in one line ("Write-up: <game>") though it shows in two; a section's
 * name is read from its legend, the copy it shows hidden from screen readers.
 *   - Publish writes them as the game's write-up, after the same checks the
 *     API makes on their count, lengths and headings.
 *   - Draft again replaces them with a new draft, Discard deletes the draft.
 *   - Close keeps the draft, to come back to.
 * Under the sections are the tools Claude suggested for the game (ToolIdeas),
 * each opened as a GitHub issue by the owner's hand or dismissed.
 * A refusal shows in a Notice just above the footer, in sight however far
 * the sections have scrolled, and keeps the sheet open; while a call is in
 * flight nothing closes it. Adding or removing a section moves focus to a
 * section's heading, as the button pressed may be gone. A sheet rising from
 * the bottom on a phone and a centred dialog from `sm` up, as MoveSheet is,
 * with its keyboard handling and focus given back when it closes
 * (useModalSheet); its header and footer stay put while the sections scroll
 * between them, the footer's buttons along the bottom edge.
 */
export default function WriteUpSheet({
  gameId,
  name,
  img,
  draft,
  toolsNote,
  onPublished,
  onRedrafted,
  onDiscarded,
  onClose,
}: Props) {
  const [busy, setBusy] = useState<Busy>(null);
  const [artFailed, setArtFailed] = useState(false);
  // Every way out (Close, Escape, the backdrop) waits while a call is in
  // flight: closed, the sheet could be opened again on a draft the call is
  // about to change, and a second Publish or Discard sent beside the first.
  const close = () => {
    if (busy === null) onClose();
  };
  const ref = useModalSheet(close);
  const uid = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const [sections, setSections] = useState<EditSection[]>(draft);
  const [error, setError] = useState<string | null>(null);
  // The section whose heading takes focus once the sections have changed:
  // the new one after Add, the one before (or now first) after Remove,
  // whose button is gone with it; none, and Add takes it.
  const focusNext = useRef<number | null | undefined>(undefined);

  useEffect(() => {
    const next = focusNext.current;
    if (next === undefined) return;
    focusNext.current = undefined;
    if (next === null) addRef.current?.focus();
    else document.getElementById(`${uid}-h${next}`)?.focus();
  }, [sections, uid]);

  const add = () => {
    focusNext.current = sections.length;
    setSections(withNewSection);
  };

  const remove = (index: number) => {
    focusNext.current = sections.length > 1 ? Math.max(0, index - 1) : null;
    setSections((s) => withoutSection(s, index));
  };

  /** Runs one call, showing its refusal; `done` with its data when it went through. */
  const run = async <T,>(
    what: NonNullable<Busy>,
    call: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
    done: (data: T) => void,
  ) => {
    if (busy) return;
    setBusy(what);
    setError(null);
    const result = await call();
    setBusy(null);
    if (result.ok) done(result.data);
    else setError(result.error);
  };

  const publish = () => {
    const problem = publishProblem(sections);
    if (problem) {
      setError(problem);
      return;
    }
    void run('publishing', () => publishWriteUp(gameId, sections), onPublished);
  };

  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6">
      <Backdrop onClick={close} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`Write-up: ${name}`}
        aria-busy={busy !== null}
        tabIndex={-1}
        className={sheetClass}
      >
        <div className={sheetHeadClass}>
          {img && !artFailed && <img src={img} alt="" className={sheetArtClass} onError={() => setArtFailed(true)} />}
          {/* Named in one line, "Write-up: <name>", however its two parts are laid out. */}
          <h3 className={sheetTitleClass} aria-label={`Write-up: ${name}`}>
            <span className={sheetEyebrowClass}>Write-up</span> <span className={sheetNameClass}>{name}</span>
          </h3>
          <button type="button" className={sheetCloseClass} disabled={busy !== null} onClick={close}>
            Close
          </button>
        </div>
        <div className={sheetBodyClass} role="region" aria-label="Sections">
          <p className={sheetIntroClass}>
            Drafted from the rulebook and the description. Only you see it: check every line, then publish it to show it
            on the card.
          </p>
          {sections.map((section, i) => (
            <fieldset key={i} className={sectionBoxClass} disabled={busy !== null}>
              {/* The legend names the group for a screen reader; the row under
                  it shows the name, and holds Remove, which the fieldset
                  disables with the rest while a call is in flight. */}
              <legend className="sr-only">Section {i + 1}</legend>
              <span className={writeUpSectionHeadClass}>
                <span className={writeUpSectionNameClass} aria-hidden="true">
                  <span className={sectionNumberClass}>{i + 1}</span>
                  Section {i + 1}
                </span>
                <button
                  type="button"
                  className={removeSectionClass}
                  aria-label={`Remove section ${i + 1}`}
                  disabled={sections.length <= SECTIONS_MIN}
                  onClick={() => remove(i)}
                >
                  Remove section
                </button>
              </span>
              <span className={labelRowClass}>
                <label className={fieldLabelClass} htmlFor={`${uid}-h${i}`}>
                  Heading
                </label>
                <span className={countClass}>
                  {section.heading.length}/{HEADING_MAX}
                </span>
              </span>
              <input
                id={`${uid}-h${i}`}
                className={`${fieldClass} h-11 ${sectionFieldClass}`}
                maxLength={HEADING_MAX}
                value={section.heading}
                onChange={(e) => setSections((s) => withSection(s, i, { heading: e.target.value }))}
              />
              <span className={labelRowClass}>
                <label className={fieldLabelClass} htmlFor={`${uid}-b${i}`}>
                  Text
                </label>
                <span className={countClass}>
                  {section.body.length}/{BODY_MAX}
                </span>
              </span>
              <textarea
                id={`${uid}-b${i}`}
                className={`${fieldClass} min-h-28 py-2 leading-normal ${sectionFieldClass}`}
                maxLength={BODY_MAX}
                value={section.body}
                onChange={(e) => setSections((s) => withSection(s, i, { body: e.target.value }))}
              />
              {flagsStillThere(section).length > 0 && (
                <Notice tone="warning" live={false}>
                  {checkMessage(flagsStillThere(section))}
                </Notice>
              )}
            </fieldset>
          ))}
          <button
            ref={addRef}
            type="button"
            className={addSectionClass}
            disabled={busy !== null || sections.length >= SECTIONS_MAX}
            onClick={add}
          >
            <PlusIcon />
            Add a section
          </button>
          <ToolIdeas gameId={gameId} name={name} note={toolsNote} />
        </div>
        {/* Out of the scrolling sections, just above the footer, so what a
            footer button started is in sight however far they scrolled. */}
        {(error || busy === 'drafting') && (
          <div className={sheetNoticeClass}>
            {error ? <Notice tone="error">{error}</Notice> : <Notice tone="info">Writing a new draft…</Notice>}
          </div>
        )}
        <div className={sheetFootClass}>
          <button
            type="button"
            className={footDiscardClass}
            disabled={busy !== null}
            onClick={() => void run('discarding', () => discardWriteUp(gameId), onDiscarded)}
          >
            {busy === 'discarding' ? 'Discarding…' : 'Discard'}
          </button>
          <button
            type="button"
            className={footSecondaryClass}
            disabled={busy !== null}
            onClick={() =>
              void run(
                'drafting',
                () => draftWriteUp(gameId),
                (next) => {
                  setSections(next);
                  onRedrafted(next);
                },
              )
            }
          >
            {busy === 'drafting' ? 'Drafting…' : 'Draft again'}
          </button>
          <button type="button" className={footPrimaryClass} disabled={busy !== null} onClick={publish}>
            {busy === 'publishing' ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
