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
import { adminButtonClass, adminGhostClass, adminMutedClass, fieldClass, fieldLabelClass } from './formClasses';
import {
  countClass,
  labelRowClass,
  sectionBoxClass,
  sheetBodyClass,
  sheetClass,
  sheetFootClass,
  sheetHeadClass,
  sheetNoticeClass,
  sheetTitleClass,
} from './writeUpClasses';

interface Props {
  /** The game's id, which every call names. */
  gameId: string;
  /** Its name, as the title says it. */
  name: string;
  /** The draft to start from. */
  draft: DraftSection[];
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
 * the sources, as a Notice. Sections can be added and removed, 1 to 5.
 *   - Publish writes them as the game's write-up, after the same checks the
 *     API makes on their count, lengths and headings.
 *   - Draft again replaces them with a new draft, Discard deletes the draft.
 *   - Close keeps the draft, to come back to.
 * A refusal shows in a Notice just above the footer, in sight however far
 * the sections have scrolled, and keeps the sheet open; while a call is in
 * flight nothing closes it. Adding or removing a section moves focus to a
 * section's heading, as the button pressed may be gone. A sheet rising from
 * the bottom on a phone and a centred dialog from `sm` up, as MoveSheet is,
 * with its keyboard handling and focus given back when it closes
 * (useModalSheet); its header and footer stay put while the sections scroll
 * between them, the footer's buttons along the bottom edge.
 */
export default function WriteUpSheet({ gameId, name, draft, onPublished, onRedrafted, onDiscarded, onClose }: Props) {
  const [busy, setBusy] = useState<Busy>(null);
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
          <h3 className={sheetTitleClass}>Write-up: {name}</h3>
          <button type="button" className={adminGhostClass} disabled={busy !== null} onClick={close}>
            Close
          </button>
        </div>
        <div className={sheetBodyClass} role="region" aria-label="Sections">
          <p className={adminMutedClass}>
            Drafted from the rulebook and the description. Only you see it: check every line, then publish it to show it
            on the card.
          </p>
          {sections.map((section, i) => (
            <fieldset key={i} className={sectionBoxClass} disabled={busy !== null}>
              <legend className={`${fieldLabelClass} px-1`}>Section {i + 1}</legend>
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
                className={`${fieldClass} h-11`}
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
                className={`${fieldClass} min-h-28 py-2 leading-normal`}
                maxLength={BODY_MAX}
                value={section.body}
                onChange={(e) => setSections((s) => withSection(s, i, { body: e.target.value }))}
              />
              {flagsStillThere(section).length > 0 && (
                <Notice tone="warning" live={false}>
                  {checkMessage(flagsStillThere(section))}
                </Notice>
              )}
              <span className="flex justify-end">
                <button
                  type="button"
                  className={adminGhostClass}
                  aria-label={`Remove section ${i + 1}`}
                  disabled={sections.length <= SECTIONS_MIN}
                  onClick={() => remove(i)}
                >
                  Remove section
                </button>
              </span>
            </fieldset>
          ))}
          <span>
            <button
              ref={addRef}
              type="button"
              className={adminGhostClass}
              disabled={busy !== null || sections.length >= SECTIONS_MAX}
              onClick={add}
            >
              Add a section
            </button>
          </span>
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
            className={`${adminGhostClass} mr-auto`}
            disabled={busy !== null}
            onClick={() => void run('discarding', () => discardWriteUp(gameId), onDiscarded)}
          >
            {busy === 'discarding' ? 'Discarding…' : 'Discard'}
          </button>
          <button
            type="button"
            className={adminGhostClass}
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
          <button type="button" className={adminButtonClass} disabled={busy !== null} onClick={publish}>
            {busy === 'publishing' ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
