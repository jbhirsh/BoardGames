/**
 * A tool idea as a new GitHub issue, opened by the owner's own hand (#391):
 * the link to GitHub's new-issue page with the title and body already
 * filled in, which the owner reads, changes if they like and creates. The
 * site never writes to GitHub. The body is the repository's ticket layout
 * (.github/ISSUE_TEMPLATE/feature.md): a Goal of one "make X so that Y"
 * sentence, then what it does and why as bullets, and Acceptance criteria as
 * checkboxes; never the approach, which the plan holds (the idea's `how` stays in the
 * sheet). Pure: the idea's fields are already plain text (the API drops
 * links, mentions and markup from them), and are encoded for the link.
 */

/** The repository the issue is for. */
export const ISSUES_NEW = 'https://github.com/jbhirsh/BoardGames/issues/new';

/** What the link needs of an idea. */
export interface IdeaFields {
  name: string;
  does: string;
  why: string;
}

/** The most characters of the body, far under GitHub's limit on a link's length. */
const BODY_MAX = 1500;

/** A sentence ended with a full stop, unless it already has an end. */
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** The issue's title for a game's idea: "Lost Cities: Expedition tracker". */
export const ideaTitle = (game: string, idea: IdeaFields) => `${game}: ${idea.name}`;

/** The issue's body, in the repository's ticket layout, for a game's idea. */
export function ideaBody(game: string, idea: IdeaFields): string {
  const body = [
    '## Goal',
    '',
    `Add the ${idea.name} tool for ${game} so that it helps at the table while the game is played.`,
    '',
    `- ${sentence(idea.does)}`,
    `- ${sentence(idea.why)}`,
    '',
    '## Acceptance criteria',
    '',
    `- [ ] ${sentence(idea.does)}`,
    `- [ ] It works at 402 px, in both themes, with tests.`,
    '',
    '## Out of scope',
    '',
    `- Changes to ${game}'s write-up, rulebook or box art.`,
  ].join('\n');
  return body.slice(0, BODY_MAX);
}

/** The link to GitHub's new-issue page for a game's idea, title and body filled in. */
export function ideaIssueUrl(game: string, idea: IdeaFields): string {
  const query = new URLSearchParams({ title: ideaTitle(game, idea), body: ideaBody(game, idea) });
  return `${ISSUES_NEW}?${query.toString()}`;
}

/**
 * The link to GitHub's new-issue page for a game whose rulebook no generic
 * Score Calculator fits (#517), through the tool idea's own ticket layout:
 * why it doesn't fit, and the rulebook page that says how it is scored.
 */
export function customCalculatorIssueUrl(game: string, reason: string, page?: number): string {
  return ideaIssueUrl(game, {
    name: 'Custom Score Calculator',
    does: `Score ${game} at the table. ${sentence(reason)}`,
    why:
      page === undefined
        ? 'No generic calculator fits how its rulebook scores.'
        : `Its rulebook scores it on page ${page}, which no generic calculator fits.`,
  });
}
