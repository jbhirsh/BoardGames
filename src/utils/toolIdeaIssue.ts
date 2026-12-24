/**
 * A tool idea as a prefilled GitHub new-issue link the owner reviews and creates (#391); the site
 * never writes. Body follows .github/ISSUE_TEMPLATE/feature.md: Goal, why bullets, acceptance
 * checkboxes, no approach (`how` stays in the sheet). Fields are plain text, encoded.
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

/** New-issue link for a game no generic calculator fits (#517): why, and the scoring page. */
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
