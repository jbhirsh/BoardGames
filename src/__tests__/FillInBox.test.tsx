import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import FillInBox from '../components/FillInBox';
import { AuthContext } from '../context/authContextValue';
import { collectionGame } from '../data/collection';
import type { Game } from '../data/types';
import { CollectionFixture } from './helpers/GamesFixture';
import { ANSWERED, SHELF } from './helpers/collection';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The owner's Fill in box (#391), its write-up row: what a game with no
// write-up shows, drafting, a draft waiting, each refusal in the API's
// words, and the fold once the owner has published.

/** A game the owner moved from the wishlist: no write-up yet. */
const moved = (): Game =>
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

const DRAFT = { sections: [{ heading: 'The Idea', body: 'A jewel thief.', unsourced: [] }] };

/** A game with no run, which each test's handlers may replace. */
const NO_RUN = { fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } };

function renderBox(handlers: Handlers, { game = moved(), admin = true, open = true } = {}) {
  const spy = stubGraphql({ FillInRun: () => NO_RUN, ToolIdeas: () => ({ toolIdeas: [] }), ...handlers });
  const reload = vi.fn();
  const view = render(
    <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture reload={reload}>
        <FillInBox game={game} open={open} />
      </CollectionFixture>
    </AuthContext.Provider>,
  );
  return { spy, reload, ...view };
}

const box = () => screen.getByRole('region', { name: 'Fill in this game' });
const names = (spy: ReturnType<typeof stubGraphql>) => operations(spy).map((op) => op.operationName);

describe('FillInBox', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is for the owner alone, and only on a game with no write-up', () => {
    const { container, spy } = renderBox({}, { admin: false });
    expect(container).toBeEmptyDOMElement();
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows nothing, and asks nothing, on a game with a write-up', () => {
    const { container, spy } = renderBox({}, { game: SHELF[0] });
    expect(container).toBeEmptyDOMElement();
    expect(spy).not.toHaveBeenCalled();
  });

  it('offers Draft now on a game with no write-up and no draft', async () => {
    const { spy } = renderBox({ WriteUpDraft: () => ({ writeUpDraft: null }) });
    expect(within(box()).getByRole('status')).toHaveTextContent('Checking for a draft…');
    expect(await within(box()).findByText('None yet')).toBeInTheDocument();
    expect(within(box()).getByRole('button', { name: 'Draft now' })).toBeEnabled();
    expect(operations(spy)).toEqual([
      expect.objectContaining({ operationName: 'WriteUpDraft', variables: { id: 'suspicion' } }),
      expect.objectContaining({ operationName: 'FillInRun', variables: { id: 'suspicion' } }),
    ]);
  });

  it('drafts, saying what it is doing, then opens the draft in the sheet', async () => {
    let finish: (() => void) | undefined;
    renderBox({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () =>
        new Promise((resolve) => {
          finish = () => resolve({ draftWriteUp: DRAFT });
        }),
    });
    fireEvent.click(await within(box()).findByRole('button', { name: 'Draft now' }));
    expect(within(box()).getByRole('status')).toHaveTextContent(
      'Writing a draft from the rulebook and the description…',
    );
    expect(within(box()).getByRole('button', { name: 'Draft now' })).toBeDisabled();
    // Once the request is in, answered.
    await waitFor(() => expect(finish).toBeDefined());
    finish!();
    const sheet = await screen.findByRole('dialog', { name: 'Write-up: Suspicion' });
    expect(within(sheet).getByLabelText('Heading')).toHaveValue('The Idea');
    expect(within(box()).getByText('A draft is waiting for you')).toBeInTheDocument();
  });

  it('shows nothing and asks for nothing until the owner opens the game, then asks for the draft once and the run again at each opening', async () => {
    const handlers = { WriteUpDraft: () => ({ writeUpDraft: DRAFT }) };
    const { spy, rerender } = renderBox(handlers, { open: false });
    expect(screen.queryByRole('region', { name: 'Fill in this game' })).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    const reopen = (open: boolean) =>
      rerender(
        <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
          <CollectionFixture>
            <FillInBox game={moved()} open={open} />
          </CollectionFixture>
        </AuthContext.Provider>,
      );
    reopen(true);
    expect(await within(box()).findByRole('button', { name: 'Review the draft' })).toBeInTheDocument();
    // Closed it shows nothing again; opened again, it knows already.
    reopen(false);
    expect(screen.queryByRole('region', { name: 'Fill in this game' })).toBeNull();
    reopen(true);
    expect(within(box()).getByRole('button', { name: 'Review the draft' })).toBeInTheDocument();
    // The waiting draft stays; the run is read again, as it may have changed.
    await waitFor(() => expect(names(spy)).toEqual(['WriteUpDraft', 'FillInRun', 'FillInRun']));
  });

  it('offers a waiting draft to review', async () => {
    renderBox({ WriteUpDraft: () => ({ writeUpDraft: DRAFT }) });
    fireEvent.click(await within(box()).findByRole('button', { name: 'Review the draft' }));
    expect(screen.getByRole('dialog', { name: 'Write-up: Suspicion' })).toBeInTheDocument();
  });

  it.each([
    ['NO_SOURCES', 409, 'Suspicion has neither a rulebook nor a description to draft from.'],
    ['SPEND_LIMIT', 429, "Claude's spend cap is reached, so there are no drafts until it resets."],
    ['MODEL_REFUSED', 502, 'Claude declined to draft a write-up for Suspicion.'],
    ['MODEL_TIMEOUT', 504, 'Claude took too long to draft the write-up. Try again.'],
  ])('shows a %s refusal in its own words, with Draft now to try again', async (code, status, message) => {
    renderBox({ WriteUpDraft: () => ({ writeUpDraft: null }), DraftWriteUp: () => gqlError(message, code, status) });
    fireEvent.click(await within(box()).findByRole('button', { name: 'Draft now' }));
    expect(await within(box()).findByRole('alert')).toHaveTextContent(message);
    expect(within(box()).getByRole('button', { name: 'Draft now' })).toBeEnabled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("says when it couldn't check for a draft, and still offers Draft now", async () => {
    renderBox({ WriteUpDraft: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    expect(await within(box()).findByRole('alert')).toHaveTextContent('Server error');
    expect(within(box()).getByRole('button', { name: 'Draft now' })).toBeEnabled();
  });

  it('folds to one line once the owner publishes, reloads the games, and gives it focus', async () => {
    const { spy, reload } = renderBox({
      WriteUpDraft: () => ({ writeUpDraft: DRAFT }),
      PublishWriteUp: () => ({ publishWriteUp: DRAFT.sections }),
    });
    const review = await within(box()).findByRole('button', { name: 'Review the draft' });
    review.focus();
    fireEvent.click(review);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(box()).toHaveTextContent('Filled in: write-up published.');
    expect(within(box()).queryByRole('button')).toBeNull();
    expect(reload).toHaveBeenCalled();
    await waitFor(() => expect(within(box()).getByText('Filled in: write-up published.')).toHaveFocus());
    expect(names(spy)).toEqual(['WriteUpDraft', 'FillInRun', 'ToolIdeas', 'PublishWriteUp']);
  });

  it('goes back to Draft now once the draft is discarded, giving its name focus', async () => {
    renderBox({
      WriteUpDraft: () => ({ writeUpDraft: DRAFT }),
      DiscardWriteUp: () => ({ discardWriteUp: true }),
    });
    fireEvent.click(await within(box()).findByRole('button', { name: 'Review the draft' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(box()).getByRole('button', { name: 'Draft now' })).toBeEnabled();
    await waitFor(() => expect(within(box()).getByRole('heading', { name: 'Write-up' })).toHaveFocus());
  });

  it('hands focus back to Review the draft when the sheet is closed, keeping a new draft', async () => {
    renderBox({
      WriteUpDraft: () => ({ writeUpDraft: DRAFT }),
      DraftWriteUp: () => ({ draftWriteUp: { sections: [{ heading: 'Again', body: 'Second.', unsourced: [] }] } }),
    });
    const review = await within(box()).findByRole('button', { name: 'Review the draft' });
    review.focus();
    fireEvent.click(review);
    const sheet = screen.getByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Draft again' }));
    await waitFor(() => expect(within(sheet).getByLabelText('Heading')).toHaveValue('Again'));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(review).toHaveFocus();
    fireEvent.click(review);
    expect(within(screen.getByRole('dialog')).getByLabelText('Heading')).toHaveValue('Again');
  });

  it('gives focus to its name when Draft now, which opened the sheet, is gone as it closes', async () => {
    renderBox({ WriteUpDraft: () => ({ writeUpDraft: null }), DraftWriteUp: () => ({ draftWriteUp: DRAFT }) });
    const draftNow = await within(box()).findByRole('button', { name: 'Draft now' });
    draftNow.focus();
    fireEvent.click(draftNow);
    const sheet = await screen.findByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(within(box()).getByRole('heading', { name: 'Write-up' })).toHaveFocus());
  });
});
