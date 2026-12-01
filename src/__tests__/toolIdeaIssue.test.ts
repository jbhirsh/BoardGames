import { describe, expect, it } from 'vitest';
import { ideaBody, ideaIssueUrl, ideaTitle, ISSUES_NEW } from '../utils/toolIdeaIssue';

// A tool idea as a new GitHub issue (utils/toolIdeaIssue.ts, #391): the
// repository's ticket layout, never the approach, as a link the owner opens.

const IDEA = {
  name: 'Expedition tracker',
  does: 'Shows each expedition’s running total as cards are played',
  why: 'Totals are the hard part to keep in your head.',
};

describe('the issue for an idea', () => {
  it('is titled with the game and the tool', () => {
    expect(ideaTitle('Lost Cities', IDEA)).toBe('Lost Cities: Expedition tracker');
  });

  it('is a Goal, Acceptance criteria and Out of scope, and says nothing of how it is built', () => {
    expect(ideaBody('Lost Cities', IDEA)).toBe(
      [
        '## Goal',
        '',
        'Add the Expedition tracker tool for Lost Cities so that it helps at the table while the game is played.',
        '',
        '- Shows each expedition’s running total as cards are played.',
        '- Totals are the hard part to keep in your head.',
        '',
        '## Acceptance criteria',
        '',
        '- [ ] Shows each expedition’s running total as cards are played.',
        '- [ ] It works at 402 px, in both themes, with tests.',
        '',
        '## Out of scope',
        '',
        "- Changes to Lost Cities's write-up, rulebook or box art.",
      ].join('\n'),
    );
  });

  it('is a link to the new-issue page with the title and body encoded in it', () => {
    const link = new URL(ideaIssueUrl('Lost Cities', IDEA));
    expect(`${link.origin}${link.pathname}`).toBe(ISSUES_NEW);
    expect(link.searchParams.get('title')).toBe('Lost Cities: Expedition tracker');
    expect(link.searchParams.get('body')).toBe(ideaBody('Lost Cities', IDEA));
  });
});
