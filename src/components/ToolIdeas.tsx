import { useEffect, useRef, useState } from 'react';
import { startRun } from '../client/fillInApi';
import { dismissIdea, loadIdeas, type ToolIdea } from '../client/toolIdeasApi';
import { ideaIssueUrl } from '../utils/toolIdeaIssue';
import Notice from './Notice';
import OpenIssueLink from './OpenIssueLink';
import { SheetClose } from './SheetFrame';
import {
  ideaBodyClass,
  ideaCardClass,
  ideaDismissClass,
  ideaFactClass,
  ideaFactLabelClass,
  ideaListClass,
  ideaMoreClass,
  ideaNameClass,
  ideaOpenClass,
  ideaRowClass,
  ideaTextClass,
  ideasClass,
  ideasHeadClass,
  ideasIntroClass,
} from './writeUpClasses';
import { present } from '../../shared/must.ts';

interface Props {
  /** The game's id, which every call names. */
  gameId: string;
  /** Its name, which the issue a link opens is titled with. */
  name: string;
  /** What the run's tools job said, "No tools worth suggesting" or why it couldn't; none when there was no run to say. */
  note: string | null;
  /** Told how many ideas are left, once they are read and after each Dismiss. */
  onCount?: (count: number) => void;
}

/** What shows where there are no ideas: what the job said, or that none were asked for yet. */
function nothing(note: string | null): string {
  // "Suggested: 2 tools" with none left means the owner dismissed them all.
  if (note === null) return 'None yet.';
  return note.startsWith('Suggested') ? 'You have dismissed every idea.' : note;
}

/**
 * The owner's tool ideas (#391), in their own sheet. Open in GitHub prefills an issue; the site
 * never writes to GitHub. Dismiss hides for good, refocusing the heading. Suggest more runs the
 * tools job (`toolsOnly`), shown on reopen.
 */
export default function ToolIdeas({ gameId, name, note, onCount }: Props) {
  // None until read; a failed read leaves the list empty and says why.
  const [ideas, setIdeas] = useState<ToolIdea[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<number | null>(null);
  // Suggest more: none until asked, then the line saying a run is looking.
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);

  // Ideas are read when the sheet opens, not as the page loads.
  useEffect(() => {
    const abort = new AbortController();
    void loadIdeas(gameId, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) {
        setIdeas(result.data);
        onCount?.(result.data.length);
      } else {
        setIdeas([]);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [gameId, onCount]);

  const dismiss = async (idea: ToolIdea) => {
    setDismissing(idea.id);
    setError(null);
    const result = await dismissIdea(gameId, idea.id);
    setDismissing(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const left = present(ideas).filter((i) => i.id !== idea.id);
    setIdeas(left);
    onCount?.(left.length);
    headRef.current?.focus();
  };

  // Starts the tools job alone (a running one is answered as is); ideas show on reopening, nothing
  // polls.
  const suggestMore = async () => {
    setAsking(true);
    setError(null);
    const result = await startRun(gameId, true);
    setAsking(false);
    if (result.ok) setAsked(true);
    else setError(result.error);
  };

  return (
    <section className={ideasClass} aria-label="Ideas for tools">
      <h3 ref={headRef} className={ideasHeadClass} tabIndex={-1}>
        Ideas for tools
      </h3>
      {ideas === null && <p className={ideasIntroClass}>Loading…</p>}
      {ideas !== null && ideas.length === 0 && !error && <p className={ideasIntroClass}>{nothing(note)}</p>}
      {error && <Notice tone="error">{error}</Notice>}
      {ideas !== null && ideas.length > 0 && (
        <ul className={ideaListClass}>
          {ideas.map((idea, i) => (
            <li key={idea.id} className={ideaCardClass}>
              <details open={i === 0}>
                <summary className={ideaRowClass}>
                  <h4 className={ideaNameClass}>{idea.name}</h4>
                  <span className={ideaTextClass}>{idea.does}</span>
                </summary>
                <div className={ideaBodyClass}>
                  <p className={ideaFactClass}>
                    <span className={ideaFactLabelClass}>How it might be built: </span>
                    {idea.how}
                  </p>
                  <p className={ideaFactClass}>
                    <span className={ideaFactLabelClass}>Why: </span>
                    {idea.why}
                  </p>
                  <OpenIssueLink
                    className={ideaOpenClass}
                    href={ideaIssueUrl(name, idea)}
                    label={null}
                    aria-label={`Open in GitHub: ${idea.name}`}
                  />
                </div>
              </details>
              <span className={ideaDismissClass}>
                <SheetClose
                  label={`Dismiss: ${idea.name}`}
                  disabled={dismissing !== null}
                  onClick={() => void dismiss(idea)}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      {ideas !== null &&
        (asked ? (
          <p className={ideasIntroClass} role="status">
            Asking Claude for more ideas. Open this game again in a minute to see them.
          </p>
        ) : (
          <button type="button" className={ideaMoreClass} disabled={asking} onClick={() => void suggestMore()}>
            {asking ? 'Asking…' : 'Suggest more'}
          </button>
        ))}
    </section>
  );
}
