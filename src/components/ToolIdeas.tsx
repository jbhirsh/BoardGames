import { useEffect, useRef, useState } from 'react';
import { startRun } from '../client/fillInApi';
import { dismissIdea, loadIdeas, type ToolIdea } from '../client/toolIdeasApi';
import { ideaIssueUrl } from '../utils/toolIdeaIssue';
import ExternalLink from './ExternalLink';
import { GitHubIcon, OutArrowIcon } from './Icons';
import Notice from './Notice';
import {
  ideaActionsClass,
  ideaBodyClass,
  ideaCardClass,
  ideaDismissClass,
  ideaFactClass,
  ideaFactLabelClass,
  ideaListClass,
  ideaMoreClass,
  ideaNameClass,
  ideaOpenClass,
  ideaPossibleClass,
  ideaRowClass,
  ideaRowHeadClass,
  ideaTextClass,
  ideasClass,
  ideasHeadClass,
  ideasIntroClass,
} from './writeUpClasses';

interface Props {
  /** The game's id, which every call names. */
  gameId: string;
  /** Its name, which the issue a link opens is titled with. */
  name: string;
  /** What the run's tools job said, "No tools worth suggesting" or why it couldn't; none when there was no run to say. */
  note: string | null;
}

/** What shows where there are no ideas: what the job said, or that none were asked for yet. */
function nothing(note: string | null): string {
  // "Suggested: 2 tools" with none left means the owner dismissed them all.
  if (note === null) return 'None yet: Fill in suggests them.';
  return note.startsWith('Suggested') ? 'You have dismissed every idea.' : note;
}

/**
 * The owner's tool ideas for a game (#391), under the write-up's sections in
 * its sheet: each tool Claude suggested at the table's service (a score pad, a
 * setup checklist, a round tracker) with what it does, how it might be built,
 * whether the site could build it and why it would help this game, as a row
 * (name, a pill, one line) that a tap opens to the rest. Each has
 * Open in GitHub, a link to GitHub's new-issue page with the title and body
 * filled in (utils/toolIdeaIssue.ts), for the owner to read, change and
 * create; the site never writes to GitHub. Each also has Dismiss, which hides
 * the idea for good. The ideas are read when the sheet opens, not as the page
 * loads. Suggest more starts a run of the tools job alone (the workflow's
 * `tools_only`), whose ideas show when the game is opened again. Dismissing
 * one gives focus to the heading, its button being gone.
 */
export default function ToolIdeas({ gameId, name, note }: Props) {
  // None until read; a failed read leaves the list empty and says why.
  const [ideas, setIdeas] = useState<ToolIdea[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<number | null>(null);
  // Suggest more: none until asked, then the line saying a run is looking.
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    void loadIdeas(gameId, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setIdeas(result.data);
      else {
        setIdeas([]);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [gameId]);

  const dismiss = async (idea: ToolIdea) => {
    setDismissing(idea.id);
    setError(null);
    const result = await dismissIdea(gameId, idea.id);
    setDismissing(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setIdeas((now) => (now ?? []).filter((i) => i.id !== idea.id));
    headRef.current?.focus();
  };

  // Starts a run of the tools job alone; one already going is answered as it is, and the new ideas
  // come when the owner opens the game again (nothing polls).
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
      <h4 ref={headRef} className={ideasHeadClass} tabIndex={-1}>
        Ideas for tools
      </h4>
      <p className={ideasIntroClass}>
        Things that might help at the table. Open one in GitHub to read it, change it and create the ticket, or dismiss
        it.
      </p>
      {ideas === null && <p className={ideasIntroClass}>Looking for ideas…</p>}
      {ideas !== null && ideas.length === 0 && !error && <p className={ideasIntroClass}>{nothing(note)}</p>}
      {error && <Notice tone="error">{error}</Notice>}
      {ideas !== null && ideas.length > 0 && (
        <ul className={ideaListClass}>
          {ideas.map((idea, i) => (
            <li key={idea.id} className={ideaCardClass}>
              <details open={i === 0}>
                <summary className={ideaRowClass}>
                  <span className={ideaRowHeadClass}>
                    <h5 className={ideaNameClass}>{idea.name}</h5>
                    <span className={ideaPossibleClass}>
                      {idea.possible === 'yes' ? 'Possible' : 'Partly possible'}
                    </span>
                  </span>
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
                  <div className={ideaActionsClass}>
                    <ExternalLink
                      className={ideaOpenClass}
                      href={ideaIssueUrl(name, idea)}
                      aria-label={`Open in GitHub: ${idea.name}`}
                    >
                      <GitHubIcon />
                      <OutArrowIcon />
                    </ExternalLink>
                    <button
                      type="button"
                      className={ideaDismissClass}
                      disabled={dismissing !== null}
                      aria-label={`Dismiss: ${idea.name}`}
                      onClick={() => void dismiss(idea)}
                    >
                      {dismissing === idea.id ? 'Dismissing…' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              </details>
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
