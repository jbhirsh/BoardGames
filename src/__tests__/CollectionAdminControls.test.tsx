import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import CollectionAdminControls from '../components/CollectionAdminControls';
import { AuthContext } from '../context/authContextValue';
import { CollectionFixture } from './helpers/GamesFixture';
import { ANSWERED, COMING_SOON, SHELF } from './helpers/collection';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { collectionGame } from '../data/collection';
import type { Game } from '../data/types';

// What the owner can do with any collection game, imported or moved from the
// wishlist on the site (#375): Edit (Change details, and It's arrived on
// Coming Soon) and Remove.

const base = ANSWERED[0];
const moved = (over: Partial<typeof base> = {}): Game =>
  collectionGame({
    ...base,
    id: 'root',
    name: 'Root',
    status: 'ARRIVING',
    arriving: 'December 2',
    group: 'strat',
    detail: [],
    rulebooks: [],
    subgames: [],
    ...over,
  });

function renderControls(game: Game, admin = true) {
  const reload = vi.fn();
  const { container } = render(
    <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture reload={reload}>
        <CollectionAdminControls game={game} />
      </CollectionFixture>
    </AuthContext.Provider>,
  );
  return { reload, container };
}

/** The list's heading, where focus goes when a card leaves it. */
function renderHeading(name: string) {
  render(
    <section id="collection">
      <h2 tabIndex={-1} data-focus-target="title">
        {name}
      </h2>
    </section>,
  );
}

const lastSent = (spy: ReturnType<typeof stubGraphql>) => {
  const op = operations(spy).at(-1);
  return { op: op?.operationName, variables: op?.variables };
};

describe('CollectionAdminControls', () => {
  afterEach(() => vi.restoreAllMocks());

  const labels = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));

  it('is for the signed-in owner alone', () => {
    expect(renderControls(moved(), false).container).toBeEmptyDOMElement();
  });

  it('offers Edit and Remove on every collection game, imported or moved, on Coming Soon or the shelf', () => {
    for (const game of [moved(), moved({ status: 'OWNED', arriving: null }), ...COMING_SOON, ...SHELF]) {
      renderControls(game);
      expect(labels()).toEqual([`Edit ${game.name}`, `Remove ${game.name}`]);
      for (const b of screen.getAllByRole('button')) expect(b).toHaveAttribute('title', b.getAttribute('aria-label'));
      cleanup();
    }
  });

  it('draws them as the wishlist’s icon buttons, 12px apart on a phone so each 32px icon keeps its 44px to tap', () => {
    renderControls(moved());
    const row = screen.getByRole('button', { name: 'Edit Root' }).parentElement!;
    expect(row).toHaveClass('gap-3');
    expect(screen.getByRole('button', { name: 'Edit Root' })).toHaveClass('size-8');
  });

  it('changes the group and due label from the dialog, starting from what it has', async () => {
    const spy = stubGraphql({ SetCollectionDetails: () => ({ setCollectionDetails: { id: 'root' } }) });
    const { reload } = renderControls(moved());
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const sheet = screen.getByRole('dialog', { name: 'Change details: Root' });
    expect(within(sheet).getByRole('radio', { name: 'Strategy' })).toBeChecked();
    expect(within(sheet).getByLabelText('When is it due? (optional)')).toHaveValue('December 2');
    expect(within(sheet).getByRole('checkbox', { name: 'It’s arrived: move it to the shelf' })).not.toBeChecked();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Cooperative' }));
    fireEvent.change(within(sheet).getByLabelText('When is it due? (optional)'), { target: { value: '' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(operations(spy).map((o) => o.operationName)).toEqual(['SetCollectionDetails']);
    expect(lastSent(spy)).toEqual({
      op: 'SetCollectionDetails',
      variables: { id: 'root', group: 'coop', arriving: null },
    });
  });

  it('on the shelf, asks for the group alone, with no due label or It’s arrived', () => {
    renderControls(moved({ status: 'OWNED', arriving: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const sheet = screen.getByRole('dialog', { name: 'Change details: Root' });
    expect(within(sheet).queryByLabelText('When is it due? (optional)')).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  /** Opens Edit, ticks It's arrived and saves: the sheet it saved from. */
  const saveArrived = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const sheet = screen.getByRole('dialog', { name: 'Change details: Root' });
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Cooperative' }));
    fireEvent.click(within(sheet).getByRole('checkbox', { name: 'It’s arrived: move it to the shelf' }));
    // A game on the shelf has no due label: the field goes while it's ticked.
    expect(within(sheet).queryByLabelText('When is it due? (optional)')).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    return sheet;
  };

  it('It’s arrived moves the game to the shelf with its group in one request, and hands focus to the list', async () => {
    const spy = stubGraphql({ MoveGame: () => ({ moveGame: { id: 'root', status: 'OWNED' } }) });
    renderHeading('Our Collection');
    const { reload } = renderControls(moved());
    saveArrived();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    // The game is about to leave Coming Soon: focus moves to the list's heading, not to the page.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Our Collection' })).toHaveFocus());
    expect(operations(spy).map((o) => [o.operationName, o.variables])).toEqual([
      ['MoveGame', { id: 'root', to: 'OWNED', group: 'coop', arriving: null }],
    ]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a refused move in the dialog, keeping it open, having changed nothing else', async () => {
    const spy = stubGraphql({ MoveGame: () => gqlError('Root is in our collection now', 'CONFLICT', 409) });
    const { reload } = renderControls(moved());
    const sheet = saveArrived();
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Root is in our collection now');
    // No SetCollectionDetails went first, so the due label and group are as they were.
    expect(operations(spy).map((o) => o.operationName)).toEqual(['MoveGame']);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Change details: Root' })).toBe(sheet);
  });

  it('shows a refused change in the dialog and does not reload', async () => {
    const spy = stubGraphql({
      SetCollectionDetails: () => gqlError('Root is taken off the list now', 'CONFLICT', 409),
    });
    const { reload } = renderControls(moved());
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const sheet = screen.getByRole('dialog', { name: 'Change details: Root' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Root is taken off the list now');
    expect(reload).not.toHaveBeenCalled();
    expect(operations(spy).map((o) => o.operationName)).toEqual(['SetCollectionDetails']);
  });

  it.each([
    [moved(), 'Remove Root from Coming Soon?'],
    [moved({ status: 'OWNED', arriving: null }), 'Remove Root from the collection?'],
  ])('asks before removing, then removes', async (game, question) => {
    const spy = stubGraphql({ RemoveGame: () => ({ removeGame: true }) });
    renderHeading('Our Collection');
    const { reload } = renderControls(game);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    const ask = screen.getByRole('group', { name: 'Remove Root?' });
    expect(ask).toHaveTextContent(question);
    const bin = screen.getByRole('button', { name: 'Remove Root' });
    expect(bin).toHaveAttribute('aria-expanded', 'true');
    expect(bin).toHaveAttribute('aria-controls', ask.id);
    expect(ask.id).not.toBe('');
    expect(operations(spy)).toHaveLength(0);
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('group', { name: 'Remove Root?' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Our Collection' })).toHaveFocus());
    expect(lastSent(spy)).toEqual({ op: 'RemoveGame', variables: { id: 'root' } });
  });

  it('shows a refused removal in a Notice and does not reload', async () => {
    stubGraphql({ RemoveGame: () => gqlError('Root was moved just now: look again', 'CONFLICT', 409) });
    const { reload } = renderControls(moved());
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Root was moved just now: look again');
    expect(reload).not.toHaveBeenCalled();
  });
});
