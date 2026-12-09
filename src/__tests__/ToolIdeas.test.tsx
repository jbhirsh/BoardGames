import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import ToolIdeas from '../components/ToolIdeas';
import { ideaIssueUrl } from '../utils/toolIdeaIssue';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The owner's tool ideas under a draft (#391): each idea's name, what it does,
// how it might be built, whether it is possible and why; Open in GitHub, a
// link, and Dismiss, which hides it; and what shows when there are none.

expect.extend(matchers);

const TRACKER = {
  id: 1,
  name: 'Expedition tracker',
  does: 'Shows each expedition’s running total.',
  how: 'Five columns of counters kept on the device.',
  possible: 'yes',
  why: 'Totals are hard to keep in your head.',
};
const TIMER = { ...TRACKER, id: 2, name: 'Turn timer', possible: 'partly' };

function renderIdeas(handlers: Handlers = {}, note: string | null = null) {
  const spy = stubGraphql({ ToolIdeas: () => ({ toolIdeas: [TRACKER, TIMER] }), ...handlers });
  const view = render(<ToolIdeas gameId="lost-cities" name="Lost Cities" note={note} />);
  return { spy, ...view };
}
const section = () => screen.getByRole('region', { name: 'Ideas for tools' });

describe('ToolIdeas', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the game’s ideas and shows each with its facts', async () => {
    const { spy } = renderIdeas();
    expect(within(section()).getByText('Looking for ideas…')).toBeInTheDocument();
    const cards = await within(section()).findAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(screen.queryByText('Looking for ideas…')).not.toBeInTheDocument();
    expect(operations(spy).map((op) => [op.operationName, op.variables])).toEqual([
      ['ToolIdeas', { id: 'lost-cities' }],
    ]);
    const [first, second] = cards;
    expect(within(first).getByRole('heading', { name: 'Expedition tracker' })).toBeInTheDocument();
    expect(within(first).getByText('Possible')).toBeInTheDocument();
    expect(within(first).getByText('Shows each expedition’s running total.')).toBeInTheDocument();
    expect(first).toHaveTextContent('How it might be built: Five columns of counters kept on the device.');
    expect(first).toHaveTextContent('Why: Totals are hard to keep in your head.');
    expect(within(second).getByText('Partly possible')).toBeInTheDocument();
  });

  it('opens each idea as a new issue in GitHub, in a new tab, with the title and body filled in', async () => {
    renderIdeas();
    const link = await screen.findByRole('link', { name: 'Open in GitHub: Expedition tracker' });
    expect(link).toHaveAccessibleName('Open in GitHub: Expedition tracker');
    expect(link).toHaveAttribute('href', ideaIssueUrl('Lost Cities', TRACKER));
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.getAttribute('href')).toMatch(
      /^https:\/\/github\.com\/jbhirsh\/BoardGames\/issues\/new\?title=Lost\+Cities%3A\+Expedition\+tracker&body=/,
    );
  });

  it('dismisses an idea, which goes, and gives focus to the heading, its button being gone', async () => {
    const { spy } = renderIdeas({ DismissToolIdea: () => ({ dismissToolIdea: true }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Expedition tracker' }));
    await waitFor(() => expect(screen.queryByText('Expedition tracker')).toBeNull());
    expect(screen.getByText('Turn timer')).toBeInTheDocument();
    expect(operations(spy).at(-1)).toMatchObject({
      operationName: 'DismissToolIdea',
      variables: { id: 'lost-cities', ideaId: 1 },
    });
    expect(within(section()).getByRole('heading', { name: 'Ideas for tools' })).toHaveFocus();
  });

  it('keeps an idea whose dismissal failed, and says why', async () => {
    renderIdeas({ DismissToolIdea: () => gqlError('Not yours', 'FORBIDDEN', 403) });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Expedition tracker' }));
    expect(await within(section()).findByRole('alert')).toHaveTextContent('Not yours');
    expect(screen.getByText('Expedition tracker')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dismiss: Expedition tracker' })).toBeEnabled();
  });

  it('disables every Dismiss while one is going', async () => {
    let answer: (() => void) | undefined;
    renderIdeas({
      DismissToolIdea: () =>
        new Promise((resolve) => {
          answer = () => resolve({ dismissToolIdea: true });
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Expedition tracker' }));
    expect(screen.getByRole('button', { name: 'Dismiss: Expedition tracker' })).toHaveTextContent('Dismissing…');
    expect(screen.getByRole('button', { name: 'Dismiss: Turn timer' })).toBeDisabled();
    await waitFor(() => expect(answer).toBeDefined());
    answer!();
    await waitFor(() => expect(screen.queryByText('Expedition tracker')).toBeNull());
  });

  it.each([
    ['none was asked for', null, 'None yet.'],
    ['the job found nothing', 'No tools worth suggesting', 'No tools worth suggesting'],
    ['the job could not', 'No ideas: Claude took too long.', 'No ideas: Claude took too long.'],
    ['every idea was dismissed', 'Suggested: 2 tools', 'You have dismissed every idea.'],
  ])('says why there are none when %s', async (_, note, text) => {
    renderIdeas({ ToolIdeas: () => ({ toolIdeas: [] }) }, note);
    expect(await within(section()).findByText(text)).toBeInTheDocument();
    expect(within(section()).queryByRole('list')).toBeNull();
  });

  it('says so when the ideas could not be read, and shows no list', async () => {
    renderIdeas({ ToolIdeas: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    expect(await within(section()).findByRole('alert')).toHaveTextContent('Server error');
    expect(within(section()).queryByRole('list')).toBeNull();
  });

  it('asks for more ideas with the tools job alone, then says they will be there when the game is opened again', async () => {
    const { spy } = renderIdeas({
      StartFillIn: () => ({ startFillIn: { available: true, state: 'RUNNING', url: null, jobs: [] } }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest more' }));
    expect(await within(section()).findByRole('status')).toHaveTextContent('Open this game again in a minute');
    expect(operations(spy).at(-1)).toMatchObject({
      operationName: 'StartFillIn',
      variables: { id: 'lost-cities', toolsOnly: true },
    });
    expect(within(section()).queryByRole('button', { name: 'Suggest more' })).toBeNull();
  });

  it('says why more could not be asked for, and offers it again', async () => {
    renderIdeas({
      StartFillIn: () => gqlError('Searching and checking run only on the live site', 'NOT_AVAILABLE', 503),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest more' }));
    expect(await within(section()).findByRole('alert')).toHaveTextContent('only on the live site');
    expect(screen.getByRole('button', { name: 'Suggest more' })).toBeEnabled();
  });

  it('opens only the first idea, and shows no Suggest more or empty note until the ideas are in', async () => {
    let answer: (() => void) | undefined;
    renderIdeas({
      ToolIdeas: () =>
        new Promise((resolve) => {
          answer = () => resolve({ toolIdeas: [TRACKER, TIMER] });
        }),
    });
    expect(within(section()).queryByRole('button', { name: 'Suggest more' })).toBeNull();
    expect(within(section()).queryByText(/None yet/)).toBeNull();
    await waitFor(() => expect(answer).toBeDefined());
    answer!();
    const cards = await within(section()).findAllByRole('listitem');
    expect(cards[0].querySelector('details')).toHaveAttribute('open');
    expect(cards[1].querySelector('details')).not.toHaveAttribute('open');
    expect(within(section()).queryByText(/None yet/)).toBeNull();
    expect(within(section()).getByRole('button', { name: 'Suggest more' })).toBeEnabled();
  });

  it('reads the ideas of the game it is given when that changes, and drops the old answer', async () => {
    let answerFirst: (() => void) | undefined;
    const spy = stubGraphql({
      ToolIdeas: (variables) =>
        variables.id === 'first'
          ? new Promise((resolve) => {
              answerFirst = () => resolve({ toolIdeas: [TRACKER] });
            })
          : { toolIdeas: [TIMER] },
    });
    const { rerender } = render(<ToolIdeas gameId="first" name="First" note={null} />);
    await waitFor(() => expect(answerFirst).toBeDefined());
    rerender(<ToolIdeas gameId="second" name="Second" note={null} />);
    expect(await screen.findByText('Turn timer')).toBeInTheDocument();
    answerFirst!();
    await waitFor(() => expect(operations(spy)).toHaveLength(2));
    expect(operations(spy).map((op) => op.variables.id)).toEqual(['first', 'second']);
    // The first game's late answer must not replace the second's.
    await Promise.resolve();
    expect(screen.queryByText('Expedition tracker')).toBeNull();
    expect(screen.getByText('Turn timer')).toBeInTheDocument();
  });

  it('clears an earlier problem as a new dismissal or request starts', async () => {
    let answer: (() => void) | undefined;
    let calls = 0;
    renderIdeas({
      DismissToolIdea: () => {
        calls += 1;
        if (calls === 1) return gqlError('Not yours', 'FORBIDDEN', 403);
        return new Promise((resolve) => {
          answer = () => resolve({ dismissToolIdea: true });
        });
      },
      StartFillIn: () => new Promise(() => {}),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Expedition tracker' }));
    expect(await within(section()).findByRole('alert')).toHaveTextContent('Not yours');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss: Expedition tracker' }));
    expect(within(section()).queryByRole('alert')).toBeNull();
    await waitFor(() => expect(answer).toBeDefined());
    answer!();
    await waitFor(() => expect(screen.queryByText('Expedition tracker')).toBeNull());
  });

  it('holds Suggest more while it asks, and clears an earlier problem as it starts', async () => {
    let calls = 0;
    renderIdeas({
      DismissToolIdea: () => gqlError('Not yours', 'FORBIDDEN', 403),
      StartFillIn: () => {
        calls += 1;
        return new Promise(() => {});
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Expedition tracker' }));
    expect(await within(section()).findByRole('alert')).toHaveTextContent('Not yours');
    fireEvent.click(screen.getByRole('button', { name: 'Suggest more' }));
    expect(within(section()).queryByRole('alert')).toBeNull();
    const asking = screen.getByRole('button', { name: 'Asking…' });
    expect(asking).toBeDisabled();
    fireEvent.click(asking);
    await waitFor(() => expect(calls).toBe(1));
  });

  it('has no accessibility violations, with ideas or without', async () => {
    const { container, unmount } = renderIdeas();
    await screen.findAllByRole('listitem');
    expect(await axe(container)).toHaveNoViolations();
    unmount();
    const empty = renderIdeas({ ToolIdeas: () => ({ toolIdeas: [] }) }, 'No tools worth suggesting');
    await screen.findByText('No tools worth suggesting');
    expect(await axe(empty.container)).toHaveNoViolations();
  });
});
