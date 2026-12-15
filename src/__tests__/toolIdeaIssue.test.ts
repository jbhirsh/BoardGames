// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { customCalculatorIssueUrl, ideaBody, ideaIssueUrl, ideaTitle, ISSUES_NEW } from '../utils/toolIdeaIssue';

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

  it('ends each line with one full stop, after the spaces round it are gone', () => {
    const body = ideaBody('Lost Cities', { name: 'Tracker', does: '  Shows totals ', why: ' Easy to forget!  ' });
    expect(body).toContain('- Shows totals.\n- Easy to forget!\n');
    expect(body).toContain('- [ ] Shows totals.\n');
    expect(ideaBody('Lost Cities', { name: 'Tracker', does: 'Shows totals?', why: 'Why' })).toContain(
      '- Shows totals?\n',
    );
  });

  it('adds the full stop when a stop or mark sits inside the text but not at its end', () => {
    const body = ideaBody('Lost Cities', {
      name: 'Tracker',
      does: 'Scores 3.5 points a card',
      why: 'Why? Hard to recall',
    });
    expect(body).toContain('- Scores 3.5 points a card.\n- Why? Hard to recall.\n');
  });

  it('stops at 1500 characters, far under the limit on a link', () => {
    const body = ideaBody('Lost Cities', { ...IDEA, does: 'Shows totals '.repeat(200) });
    expect(body).toHaveLength(1500);
    expect(body.startsWith('## Goal\n')).toBe(true);
    expect(ideaBody('Lost Cities', IDEA).length).toBeLessThan(1500);
  });

  it('is a link to the new-issue page with the title and body encoded in it', () => {
    const link = new URL(ideaIssueUrl('Lost Cities', IDEA));
    expect(`${link.origin}${link.pathname}`).toBe(ISSUES_NEW);
    expect(link.searchParams.get('title')).toBe('Lost Cities: Expedition tracker');
    expect(link.searchParams.get('body')).toBe(ideaBody('Lost Cities', IDEA));
  });
});

describe('the issue for a game no generic calculator fits (#517)', () => {
  const read = (url: string) => {
    const link = new URL(url);
    return { title: link.searchParams.get('title'), body: link.searchParams.get('body') ?? '' };
  };

  it('names the game, the reason and the rulebook page that says how it is scored', () => {
    const { title, body } = read(customCalculatorIssueUrl('Lost Cities', 'It scores each expedition twice', 12));
    expect(title).toBe('Lost Cities: Custom Score Calculator');
    expect(body).toContain('- Score Lost Cities at the table. It scores each expedition twice.\n');
    expect(body).toContain('- Its rulebook scores it on page 12, which no generic calculator fits.\n');
  });

  it('says only that none fits when the rulebook page is not known', () => {
    const { body } = read(customCalculatorIssueUrl('Lost Cities', 'It scores each expedition twice.'));
    expect(body).toContain('- No generic calculator fits how its rulebook scores.\n');
    expect(body).not.toContain('page');
  });
});
