import { useEffect, useId, useRef, useState } from 'react';
import { useLeaveGuard } from '../hooks/useLeaveGuard';
import { discardWriteUp, draftWriteUp, publishWriteUp, type DraftSection } from '../client/writeUpApi';
import { BODY_MAX, HEADING_MAX, SECTIONS_MAX } from '../data/writeUpLimits';
import {
  checkMessage,
  flagsStillThere,
  publishProblem,
  withNewSection,
  withSection,
  withoutSection,
  type EditSection,
} from '../utils/writeUpEdit';
import SheetFrame, { SheetClose } from './SheetFrame';
import LineText from './LineText';
import LongNotes from './LongNotes';
import Notice from './Notice';
import { PencilIcon, PlusIcon, WarningIcon } from './Icons';
import { tapTargetClass } from './sharedClasses';
import { fieldClass, fieldLabelClass } from './formClasses';
import {
  addSectionClass,
  countClass,
  footPrimaryClass,
  footSecondaryClass,
  labelRowClass,
  sectionBoxClass,
  sectionFieldClass,
  writeUpSectionHeadClass,
  writeUpSectionNameClass,
  sectionNumberClass,
  sheetArtClass,
  sheetBodyClass,
  sheetCloseClass,
  sheetEyebrowClass,
  sheetFootClass,
  sheetHeadClass,
  sheetIntroClass,
  sheetNameClass,
  sheetNoticeClass,
  sheetTitleClass,
} from './writeUpClasses';
import { present } from '../../shared/must.ts';
import Clearable from './Clearable';

interface Props {
  /** The game's id, which every call names. */
  gameId: string;
  /** Its name, as the title says it. */
  name: string;
  /** Its box art, beside the title; none, or art that fails to load, and the title stands alone. */
  img?: string;
  /** The draft to start from. */
  draft: DraftSection[];
  /** Whether `draft` is the game's published write-up (opened from its row), not a draft: nothing to discard. */
  published?: boolean;
  /** Published `sections`: the draft is gone, and the game has this write-up. */
  onPublished: (sections: DraftSection[]) => void;
  /** Drafted again: this is the draft now. */
  onRedrafted: (draft: DraftSection[]) => void;
  /** Discarded: the draft is gone, and the game still has no write-up. */
  onDiscarded: () => void;
  /** Closed with the draft kept (Close, Escape, the backdrop). */
  onClose: () => void;
}

/** The words of a write-up, to tell whether they changed. */
const wordsOf = (sections: readonly EditSection[]) => JSON.stringify(sections.map((s) => [s.heading, s.body]));

/** What the sheet is waiting on, if anything. */
type Busy = 'publishing' | 'drafting' | 'discarding' | null;

/** One section of the draft: its heading and text, each with its count, and what still wants a look. */
function SectionFields({
  section,
  number,
  headingId,
  bodyId,
  busy,
  onRemove,
  onEdit,
}: {
  section: EditSection;
  number: number;
  headingId: string;
  bodyId: string;
  busy: boolean;
  onRemove: () => void;
  onEdit: (change: Partial<EditSection>) => void;
}) {
  return (
    <fieldset className={sectionBoxClass} disabled={busy}>
      {/* The legend names the group for screen readers; the row below shows it with
                    Remove, disabled by the fieldset mid-call. */}
      <legend className="sr-only">Section {number}</legend>
      <span className={writeUpSectionHeadClass}>
        <span className={writeUpSectionNameClass} aria-hidden="true">
          <span className={sectionNumberClass}>{number}</span>
          Section {number}
        </span>
        <SheetClose label={`Remove section ${number}`} onClick={onRemove} />
      </span>
      <span className={labelRowClass}>
        <label className={fieldLabelClass} htmlFor={headingId}>
          Heading
        </label>
        <span className={countClass}>
          {section.heading.length}/{HEADING_MAX}
        </span>
      </span>
      <Clearable value={section.heading} onClear={() => onEdit({ heading: '' })}>
        <input
          id={headingId}
          className={`${fieldClass} h-11 ${sectionFieldClass}`}
          maxLength={HEADING_MAX}
          value={section.heading}
          onChange={(e) => onEdit({ heading: e.target.value })}
        />
      </Clearable>
      <span className={labelRowClass}>
        <label className={fieldLabelClass} htmlFor={bodyId}>
          Text
        </label>
        <span className={countClass}>
          {section.body.length}/{BODY_MAX}
        </span>
      </span>
      <textarea
        id={bodyId}
        className={`${fieldClass} field-sizing-content min-h-28 py-2 leading-normal ${sectionFieldClass}`}
        maxLength={BODY_MAX}
        value={section.body}
        onChange={(e) => onEdit({ body: e.target.value })}
      />
      <LongNotes notes={section.tooLong} />
      {flagsStillThere(section).length > 0 && (
        <Notice tone="warning" live={false}>
          {checkMessage(flagsStillThere(section))}
        </Notice>
      )}
    </fieldset>
  );
}

/** Just above the footer, so results show however far sections scrolled. */
function RunNotice({ error, drafting }: { error: string | null; drafting: boolean }) {
  if (!error && !drafting) return null;
  return (
    <div className={sheetNoticeClass}>
      {error ? <Notice tone="error">{error}</Notice> : <Notice tone="info">Writing a new draft…</Notice>}
    </div>
  );
}

/**
 * The owner's review of a drafted write-up (#391), up to 5 sections (data/writeUpLimits.ts).
 * Publishing none discards the draft or clears the published one. Close keeps the draft. Nothing
 * closes mid-call. Modal via useModalSheet.
 */
export default function WriteUpSheet({
  gameId,
  name,
  img,
  draft,
  onPublished,
  published = false,
  onRedrafted,
  onDiscarded,
  onClose,
}: Props) {
  const [busy, setBusy] = useState<Busy>(null);
  // The draft opens as the card will show it; Edit switches to its fields.
  const [editing, setEditing] = useState(false);
  const [artFailed, setArtFailed] = useState(false);
  const uid = useId();
  const [sections, setSections] = useState<EditSection[]>(draft);
  // The draft as the server holds it (the one opened, or the last redraft): closing keeps that, not her edits.
  const [kept, setKept] = useState<EditSection[]>(draft);
  const guard = useLeaveGuard(wordsOf(sections) !== wordsOf(kept));
  // Every exit waits for in-flight calls, or a reopened sheet could send a second Publish or
  // Discard.
  const close = () => {
    if (busy === null) guard.leave(onClose);
  };
  const [error, setError] = useState<string | null>(null);
  // The section heading to focus after changes: the added one, or the one before a removed one.
  const focusNext = useRef<number | undefined>(undefined);
  const addRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const next = focusNext.current;
    if (next === undefined) return;
    focusNext.current = undefined;
    present(document.getElementById(`${uid}-h${next}`)).focus();
  }, [sections, uid]);

  const add = () => {
    focusNext.current = sections.length;
    setSections(withNewSection);
  };

  const remove = (index: number) => {
    // The last one's gone leaves no heading to focus: Add a section takes it.
    if (sections.length === 1) addRef.current?.focus();
    else focusNext.current = Math.max(0, index - 1);
    setSections((s) => withoutSection(s, index));
  };

  /** Runs one call, showing its refusal; `done` with its data when it went through. */
  const run = async <T,>(
    what: NonNullable<Busy>,
    call: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
    done: (data: T) => void,
  ) => {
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
    // No sections left clears the text: a published write-up goes, and a draft is thrown away.
    if (sections.length === 0 && !published) {
      void run('discarding', () => discardWriteUp(gameId), onDiscarded);
      return;
    }
    void run(
      'publishing',
      () => publishWriteUp(gameId, sections),
      () => onPublished(sections),
    );
  };

  const flagged = [...new Set(sections.flatMap(flagsStillThere))];

  return (
    <>
      <SheetFrame
        bare
        busy={busy !== null}
        size="lg"
        label={`Write-up: ${name}`}
        onClose={close}
        className="overflow-hidden! p-0"
      >
        {editing ? (
          <>
            <div className={sheetHeadClass}>
              {img && !artFailed && (
                <img src={img} alt="" className={sheetArtClass} onError={() => setArtFailed(true)} />
              )}
              {/* Named in one line, "Write-up: <name>", however its two parts are laid out. */}
              <h2 className={sheetTitleClass} aria-label={`Write-up: ${name}`}>
                <span className={sheetEyebrowClass}>Write-up</span> <span className={sheetNameClass}>{name}</span>
              </h2>
              <button
                type="button"
                className={sheetCloseClass}
                disabled={busy !== null}
                onClick={() => setEditing(false)}
              >
                Preview
              </button>
              <SheetClose label="Close" disabled={busy !== null} onClick={close} />
            </div>
            <div className={sheetBodyClass} role="region" aria-label="Sections">
              <p className={sheetIntroClass}>
                Drafted from the rulebook and description. Check every line, then publish it.
              </p>
              {sections.map((section, i) => (
                <SectionFields
                  key={i}
                  section={section}
                  number={i + 1}
                  headingId={`${uid}-h${i}`}
                  bodyId={`${uid}-b${i}`}
                  busy={busy !== null}
                  onRemove={() => remove(i)}
                  onEdit={(change) => setSections((s) => withSection(s, i, change))}
                />
              ))}
              {sections.length === 0 && (
                <Notice tone="info">
                  {published
                    ? 'No sections. Publish to remove the write-up.'
                    : 'No sections. Publish to discard this draft.'}
                </Notice>
              )}
              <button
                type="button"
                ref={addRef}
                className={addSectionClass}
                disabled={busy !== null || sections.length >= SECTIONS_MAX}
                onClick={add}
              >
                <PlusIcon />
                Add a section
              </button>
            </div>
            <RunNotice error={error} drafting={busy === 'drafting'} />
            <div className={sheetFootClass}>
              <button
                type="button"
                className={`${footSecondaryClass} flex-1`}
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'drafting',
                    async () => {
                      const result = await draftWriteUp(gameId);
                      return result.ok ? { ok: true, data: result.data.sections } : result;
                    },
                    (next) => {
                      setSections(next);
                      setKept(next);
                      onRedrafted(next);
                    },
                  )
                }
              >
                {busy === 'drafting' ? 'Drafting…' : 'Draft again'}
              </button>
              <button type="button" className={`${footPrimaryClass} flex-1`} disabled={busy !== null} onClick={publish}>
                {busy === 'publishing' ? 'Publishing…' : 'Publish'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 pt-2 pb-5">
              <span className="mx-auto mb-4 h-1 w-9 flex-none rounded-full bg-border2" aria-hidden="true" />
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[22px] font-bold text-dark" aria-label={`Write-up: ${name}`}>
                  Long description
                </h2>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className={`flex h-7 cursor-pointer items-center gap-1 text-[16px] text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
                    onClick={() => setEditing(true)}
                  >
                    <PencilIcon />
                    Edit
                  </button>
                  <SheetClose label="Close Long description" onClick={close} />
                </div>
              </div>
              {flagged.length > 0 && (
                <p
                  className="mb-4 flex items-center gap-2 rounded-xl bg-warn-bg p-3 text-[14px] text-warn-fg"
                  role="status"
                >
                  <WarningIcon />
                  <span>
                    {flagged.length} {flagged.every((w) => /^\d+$/.test(w)) ? 'number' : 'word'}
                    {flagged.length > 1 ? 's aren’t' : ' isn’t'} in the sources:{' '}
                    {flagged.map((w) => (
                      <mark key={w} className="mr-1 inline-block rounded-sm bg-surface px-1 text-warn-fg">
                        {w}
                      </mark>
                    ))}
                  </span>
                </p>
              )}
              <div className="flex flex-col gap-3">
                {sections.map((section, i) => (
                  <section key={i} className="flex flex-col gap-2">
                    <h3 className="mt-2 text-[22px] font-bold text-dark">{section.heading}</h3>
                    {/* The right padding holds a line to 80 characters in the 640px sheet. */}
                    <div className="text-[16px] leading-normal text-dark sm:pr-4">
                      <LineText text={section.body} flags={flagsStillThere(section)} />
                    </div>
                    <LongNotes notes={section.tooLong} />
                  </section>
                ))}
              </div>
              {error && (
                <div className="mt-4">
                  <Notice tone="error">{error}</Notice>
                </div>
              )}
              <div className="mt-auto flex flex-col items-center gap-2 pt-6">
                <button
                  type="button"
                  className={`${footPrimaryClass} h-12 w-full text-[16px]`}
                  disabled={busy !== null}
                  onClick={publish}
                >
                  {busy === 'publishing' ? 'Publishing…' : 'Publish'}
                </button>
              </div>
            </div>
          </>
        )}
      </SheetFrame>
      {guard.dialog}
    </>
  );
}
