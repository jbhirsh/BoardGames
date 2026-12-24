import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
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

/** A body's text as the card shows it: paragraphs and "- " lists, **bold** and *italic*, the draft's flagged words marked. */
function Rendered({ body, flags }: { body: string; flags: readonly string[] }) {
  const inline = (text: string, key: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/);
    return parts.map((part, i) => {
      let node: ReactNode = part;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) node = <b key={i}>{part.slice(2, -2)}</b>;
      else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) node = <i key={i}>{part.slice(1, -1)}</i>;
      return <Marked key={`${key}${i}`} node={node} flags={flags} />;
    });
  };
  const blocks = body.split(/\n{2,}/).map((block) => block.split('\n'));
  return (
    <>
      {blocks.map((lines, b) =>
        lines.every((l) => /^[-*] /.test(l)) ? (
          <ul key={b} className="list-disc space-y-1.5 pl-6 text-[16px] leading-normal text-dark">
            {lines.map((l, i) => (
              <li key={i}>{inline(l.slice(2), `${b}-${i}`)}</li>
            ))}
          </ul>
        ) : (
          <p key={b} className="text-[16px] leading-normal text-dark">
            {inline(lines.join(' '), String(b))}
          </p>
        ),
      )}
    </>
  );
}

/** `node`, a string with any flagged word in it wrapped in a mark. */
function Marked({ node, flags }: { node: ReactNode; flags: readonly string[] }) {
  if (typeof node !== 'string' || flags.length === 0) return <>{node}</>;
  const escaped = flags.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = node.split(new RegExp(`(${escaped.join('|')})`));
  return (
    <>
      {parts.map((part, i) =>
        flags.includes(part) ? (
          <mark key={i} className="inline-block rounded-sm bg-warn-bg px-1 text-warn-fg">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** What the sheet is waiting on, if anything. */
type Busy = 'publishing' | 'drafting' | 'discarding' | null;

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
  // Every exit waits for in-flight calls, or a reopened sheet could send a second Publish or
  // Discard.
  const close = () => {
    if (busy === null) onClose();
  };
  const uid = useId();
  const [sections, setSections] = useState<EditSection[]>(draft);
  const [error, setError] = useState<string | null>(null);
  // The section heading to focus after changes: the added one, or the one before a removed one.
  const focusNext = useRef<number | undefined>(undefined);
  const addRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const next = focusNext.current;
    if (next === undefined) return;
    focusNext.current = undefined;
    document.getElementById(`${uid}-h${next}`)!.focus();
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
            {img && !artFailed && <img src={img} alt="" className={sheetArtClass} onError={() => setArtFailed(true)} />}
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
              Drafted from the rulebook and the description. Only you see it: check every line, then publish it to show
              it on the card.
            </p>
            {sections.map((section, i) => (
              <fieldset key={i} className={sectionBoxClass} disabled={busy !== null}>
                {/* The legend names the group for screen readers; the row below shows it with
                    Remove, disabled by the fieldset mid-call. */}
                <legend className="sr-only">Section {i + 1}</legend>
                <span className={writeUpSectionHeadClass}>
                  <span className={writeUpSectionNameClass} aria-hidden="true">
                    <span className={sectionNumberClass}>{i + 1}</span>
                    Section {i + 1}
                  </span>
                  <SheetClose label={`Remove section ${i + 1}`} onClick={() => remove(i)} />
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
                  className={`${fieldClass} field-sizing-content min-h-28 py-2 leading-normal ${sectionFieldClass}`}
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
          {/* Just above the footer, so results show however far sections scrolled. */}
          {(error || busy === 'drafting') && (
            <div className={sheetNoticeClass}>
              {error ? <Notice tone="error">{error}</Notice> : <Notice tone="info">Writing a new draft…</Notice>}
            </div>
          )}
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
                  <Rendered body={section.body} flags={flagsStillThere(section)} />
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
  );
}
