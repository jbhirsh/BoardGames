import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import CollectionAdminControls from '../components/CollectionAdminControls';
import { AuthContext } from '../context/authContextValue';
import { CollectionFixture } from './helpers/GamesFixture';
import { ANSWERED, COMING_SOON, SHELF } from './helpers/collection';
import { gqlError, stubGraphql } from './helpers/graphqlFetch';
import { collectionGame } from '../data/collection';
import type { Game } from '../data/types';

// What the owner can do with any collection game, imported or moved from the
// wishlist on the site (#375): the one edit sheet, with Where to move it
// on, and Remove.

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

  it('opens the one edit sheet, on Coming Soon and on the shelf alike, with its Where switch at the game’s place', () => {
    renderControls(moved());
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const sheet = screen.getByRole('dialog', { name: 'Edit Root' });
    expect(within(sheet).getByRole('radio', { name: 'Coming soon' })).toBeChecked();
    // Forward only: the wishlist is behind it.
    expect(within(sheet).getByRole('radio', { name: 'Wishlist' })).toBeDisabled();
    cleanup();
    renderControls(moved({ status: 'OWNED', arriving: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    expect(
      within(screen.getByRole('dialog', { name: 'Edit Root' })).getByRole('radio', { name: 'Collection' }),
    ).toBeChecked();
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
