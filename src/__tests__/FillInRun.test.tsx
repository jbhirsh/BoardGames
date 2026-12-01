import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import FillInBox from '../components/FillInBox';
import { AuthContext } from '../context/authContextValue';
import { collectionGame } from '../data/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { ANSWERED } from './helpers/collection';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The owner's Fill in box (#391), its run: the button that starts the run on
// GitHub, a run going, what an ended one came to, and a deployment that
// can't reach GitHub. The write-up row's own states are FillInBox.test.tsx's.

const game = () =>
  collectionGame({
    ...ANSWERED[0],
    id: 'suspicion',
    name: 'Suspicion',
    status: 'OWNED',
    arriving: null,
    detail: [],
    rulebooks: [],
    subgames: [],
  });

const RUN_URL = 'https://github.com/jbhirsh/BoardGames/actions/runs/101';
const run = (state: string, summary: string | null = null, available = true) => ({
  fillInRun: {
    available,
    state,
    url: state === 'NONE' ? null : RUN_URL,
    jobs: state === 'NONE' || state === 'RUNNING' ? [] : [{ name: 'write-up', state, summary }],
  },
});
const DRAFT = { sections: [{ heading: 'The Idea', body: 'A jewel thief.', unsourced: [] }] };

function renderBox(handlers: Handlers) {
  const spy = stubGraphql({
    WriteUpDraft: () => ({ writeUpDraft: null }),
    ToolIdeas: () => ({ toolIdeas: [] }),
    ...handlers,
  });
  render(
    <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture>
        <FillInBox game={game()} open />
      </CollectionFixture>
    </AuthContext.Provider>,
  );
  return spy;
}

const box = () => screen.getByRole('region', { name: 'Fill in this game' });
const fillInButton = () => within(box()).getByRole('button', { name: 'Fill in' });

describe('the Fill in box, its run', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the run and the draft again each time the game is opened, so a run that ended shows as it ended', async () => {
    const answers = [run('RUNNING'), run('SUCCEEDED', 'Drafted: 1 section')];
    const drafts = [{ writeUpDraft: null }, { writeUpDraft: DRAFT }];
    const spy = stubGraphql({ FillInRun: () => answers.shift(), WriteUpDraft: () => drafts.shift() });
    const tree = (open: boolean) => (
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
        <CollectionFixture>
          <FillInBox game={game()} open={open} />
        </CollectionFixture>
      </AuthContext.Provider>
    );
    const view = render(tree(true));
    expect(await within(box()).findByText('Filling in…')).toBeInTheDocument();
    view.rerender(tree(false));
    expect(screen.queryByRole('region', { name: 'Fill in this game' })).toBeNull();
    view.rerender(tree(true));
    expect(await within(box()).findByText('Drafted: 1 section')).toBeInTheDocument();
    expect(within(box()).getByText('A draft is waiting for you')).toBeInTheDocument();
    expect(within(box()).queryByText('Filling in…')).toBeNull();
    expect(operations(spy).map((op) => op.operationName)).toEqual([
      'WriteUpDraft',
      'FillInRun',
      'WriteUpDraft',
      'FillInRun',
    ]);
  });

  it('offers Fill in as the main button, with Draft now beside it', async () => {
    renderBox({ FillInRun: () => run('NONE') });
    const button = await within(box()).findByRole('button', { name: 'Fill in' });
    const draftNow = within(box()).getByRole('button', { name: 'Draft now' });
    expect(within(box()).getByText('None yet')).toBeInTheDocument();
    expect(button.className).toContain('bg-blue-fill');
    expect(draftNow.className).not.toContain('bg-blue-fill');
    // Fill in first, Draft now after.
    expect(button.compareDocumentPosition(draftNow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('starts the run, then says it is filling in, with no Fill in and focus on the box', async () => {
    let answer: (() => void) | undefined;
    const spy = renderBox({
      FillInRun: () => run('NONE'),
      StartFillIn: () =>
        new Promise((resolve) => {
          answer = () => resolve({ startFillIn: run('RUNNING').fillInRun });
        }),
    });
    const button = await within(box()).findByRole('button', { name: 'Fill in' });
    button.focus();
    fireEvent.click(button);
    expect(within(box()).getByRole('status')).toHaveTextContent('Filling in…');
    expect(fillInButton()).toBeDisabled();
    expect(within(box()).getByRole('button', { name: 'Draft now' })).toBeDisabled();
    await waitFor(() => expect(answer).toBeDefined());
    answer!();
    await waitFor(() => expect(within(box()).queryByRole('button', { name: 'Fill in' })).toBeNull());
    expect(within(box()).getByRole('status')).toHaveTextContent('Filling in…');
    await waitFor(() => expect(within(box()).getByRole('heading', { name: 'Write-up' })).toHaveFocus());
    expect(operations(spy).find((op) => op.operationName === 'StartFillIn')?.variables).toEqual({ id: 'suspicion' });
  });

  it('shows a run going when the game is opened, without Fill in, and Draft now still drafts', async () => {
    renderBox({ FillInRun: () => run('RUNNING'), DraftWriteUp: () => ({ draftWriteUp: DRAFT }) });
    expect(await within(box()).findByText('Filling in…')).toBeInTheDocument();
    expect(within(box()).queryByRole('button', { name: 'Fill in' })).toBeNull();
    fireEvent.click(within(box()).getByRole('button', { name: 'Draft now' }));
    expect(await screen.findByRole('dialog', { name: 'Write-up: Suspicion' })).toBeInTheDocument();
  });

  it('shows what a finished run came to above the draft it left, and offers it for review', async () => {
    renderBox({
      FillInRun: () => run('SUCCEEDED', 'Drafted: 1 section, 2 to check'),
      WriteUpDraft: () => ({ writeUpDraft: DRAFT }),
    });
    expect(await within(box()).findByText('Drafted: 1 section, 2 to check')).toBeInTheDocument();
    expect(within(box()).getByText('A draft is waiting for you')).toBeInTheDocument();
    expect(within(box()).getByRole('button', { name: 'Review the draft' })).toBeInTheDocument();
    expect(within(box()).queryByRole('button', { name: 'Fill in' })).toBeNull();
  });

  it('shows both jobs’ lines together, and passes the tools job’s to the sheet for its ideas to say why there are none', async () => {
    renderBox({
      FillInRun: () => ({
        fillInRun: {
          ...run('SUCCEEDED').fillInRun,
          jobs: [
            { name: 'write-up', state: 'SUCCEEDED', summary: 'Drafted: 1 section' },
            { name: 'tools', state: 'SUCCEEDED', summary: 'No tools worth suggesting' },
          ],
        },
      }),
      WriteUpDraft: () => ({ writeUpDraft: DRAFT }),
    });
    expect(await within(box()).findByText('Drafted: 1 section · No tools worth suggesting')).toBeInTheDocument();
    fireEvent.click(within(box()).getByRole('button', { name: 'Review the draft' }));
    const sheet = await screen.findByRole('dialog', { name: 'Write-up: Suspicion' });
    expect(await within(sheet).findByText('No tools worth suggesting')).toBeInTheDocument();
  });

  it('opens the tool ideas from the tools line when no draft is waiting, and closes them', async () => {
    renderBox({
      FillInRun: () => ({
        fillInRun: {
          ...run('SUCCEEDED').fillInRun,
          jobs: [{ name: 'tools', state: 'SUCCEEDED', summary: 'Suggested: 1 tool' }],
        },
      }),
      ToolIdeas: () => ({
        toolIdeas: [
          {
            id: 1,
            name: 'Clue tracker',
            does: 'Tracks clues.',
            how: 'Counters.',
            possible: 'yes',
            why: 'Hard to remember.',
          },
        ],
      }),
    });
    fireEvent.click(await within(box()).findByRole('button', { name: 'Suggested: 1 tool' }));
    const sheet = await screen.findByRole('dialog', { name: 'Tool ideas: Suspicion' });
    expect(await within(sheet).findByText('Clue tracker')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the tools line plain text when a draft is waiting, its ideas being in the draft’s sheet', async () => {
    renderBox({
      FillInRun: () => ({
        fillInRun: {
          ...run('SUCCEEDED').fillInRun,
          jobs: [{ name: 'tools', state: 'SUCCEEDED', summary: 'Suggested: 1 tool' }],
        },
      }),
      WriteUpDraft: () => ({ writeUpDraft: DRAFT }),
    });
    expect(await within(box()).findByText('Suggested: 1 tool')).toBeInTheDocument();
    expect(within(box()).queryByRole('button', { name: 'Suggested: 1 tool' })).toBeNull();
  });

  it('says why a failed run failed in the words of the first job that failed, the tools job’s included', async () => {
    renderBox({
      FillInRun: () => ({
        fillInRun: {
          ...run('FAILED').fillInRun,
          jobs: [
            { name: 'write-up', state: 'SUCCEEDED', summary: 'Drafted: 1 section' },
            { name: 'tools', state: 'FAILED', summary: "No ideas: Claude's spend cap is reached." },
          ],
        },
      }),
    });
    expect(await within(box()).findByRole('alert')).toHaveTextContent("No ideas: Claude's spend cap is reached.");
    expect(within(box()).getByRole('link', { name: 'See the run on GitHub' })).toHaveAttribute('href', RUN_URL);
  });

  it('says nothing of a finished run whose draft is gone, and offers Fill in again', async () => {
    renderBox({ FillInRun: () => run('SUCCEEDED', 'Drafted: 1 section') });
    expect(await within(box()).findByRole('button', { name: 'Fill in' })).toBeInTheDocument();
    expect(within(box()).queryByText('Drafted: 1 section')).toBeNull();
    expect(within(box()).queryByRole('alert')).toBeNull();
  });

  it('gives a failed run’s reason in words, with a link to it, and Fill in to try again', async () => {
    renderBox({ FillInRun: () => run('FAILED', 'No draft: Claude’s spend cap is reached.') });
    const alert = await within(box()).findByRole('alert');
    expect(alert).toHaveTextContent('No draft: Claude’s spend cap is reached.');
    const link = within(alert).getByRole('link', { name: 'See the run on GitHub' });
    expect(link).toHaveAttribute('href', RUN_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(within(box()).getByRole('button', { name: 'Fill in' })).toBeEnabled();
  });

  it('says a failed run gave no reason when its job never wrote one', async () => {
    renderBox({ FillInRun: () => run('FAILED') });
    expect(await within(box()).findByRole('alert')).toHaveTextContent('The last run failed before it said why.');
  });

  it('says the run is only on the live site where GitHub is out of reach, offering Draft now alone', async () => {
    renderBox({ FillInRun: () => run('NONE', null, false) });
    expect(await within(box()).findByText('Searching and checking run only on the live site')).toBeInTheDocument();
    expect(within(box()).queryByRole('button', { name: 'Fill in' })).toBeNull();
    const draftNow = within(box()).getByRole('button', { name: 'Draft now' });
    expect(draftNow.className).toContain('bg-blue-fill');
  });

  it('says so, and keeps Draft now alone, when starting finds GitHub out of reach', async () => {
    renderBox({
      FillInRun: () => run('NONE'),
      StartFillIn: () => gqlError('Searching and checking run only on the live site', 'NOT_AVAILABLE', 503),
    });
    fireEvent.click(await within(box()).findByRole('button', { name: 'Fill in' }));
    expect(await within(box()).findByText('Searching and checking run only on the live site')).toBeInTheDocument();
    expect(within(box()).queryByRole('button', { name: 'Fill in' })).toBeNull();
  });

  it('shows a refused start in the API’s words and keeps Fill in to try again', async () => {
    const message = "Couldn't start the run for Suspicion. GitHub didn't answer properly.";
    renderBox({ FillInRun: () => run('NONE'), StartFillIn: () => gqlError(message, 'DISPATCH_FAILED', 502) });
    fireEvent.click(await within(box()).findByRole('button', { name: 'Fill in' }));
    expect(await within(box()).findByRole('alert')).toHaveTextContent(message);
    expect(within(box()).getByRole('button', { name: 'Fill in' })).toBeEnabled();
    expect(within(box()).getByText('None yet')).toBeInTheDocument();
  });

  it('says it could not read the run, and still offers Fill in and Draft now', async () => {
    renderBox({ FillInRun: () => gqlError("Couldn't check the run.", 'GITHUB_UNAVAILABLE', 502) });
    expect(await within(box()).findByRole('alert')).toHaveTextContent("Couldn't check the run.");
    expect(within(box()).getByRole('button', { name: 'Fill in' })).toBeEnabled();
    expect(within(box()).getByRole('button', { name: 'Draft now' })).toBeEnabled();
  });
});
