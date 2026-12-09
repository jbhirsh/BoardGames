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

  it('closes the edit sheet on Close and Cancel, and opens it again from the pencil', () => {
    renderControls(moved());
    for (const closer of ['Close', 'Cancel']) {
      fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
      const sheet = screen.getByRole('dialog', { name: 'Edit Root' });
      fireEvent.click(within(sheet).getByRole('button', { name: closer }));
      expect(screen.queryByRole('dialog')).toBeNull();
    }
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
  /** A promise the test settles by hand. */
  const gate = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };

  it('holds both buttons and the answer buttons while a removal is out, then frees them when it is refused', async () => {
    const held = gate<unknown>();
    stubGraphql({ RemoveGame: () => held.promise });
    renderControls(moved());
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit Root' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Remove Root' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Yes, remove' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeDisabled();
    held.resolve(gqlError('Root was moved just now: look again', 'CONFLICT', 409));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Root' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remove Root' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Yes, remove' })).toBeEnabled();
  });

  it('clears the last refusal when it tries again, and when the bin is pressed', async () => {
    const second = gate<unknown>();
    let calls = 0;
    stubGraphql({
      RemoveGame: () => {
        calls += 1;
        return calls === 1 ? gqlError('Root was moved just now: look again', 'CONFLICT', 409) : second.promise;
      },
    });
    renderControls(moved());
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    // Trying again clears it while the request is out.
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    second.resolve(gqlError('Still no', 'CONFLICT', 409));
    expect(await screen.findByRole('alert')).toHaveTextContent('Still no');
    // Pressing the bin clears it too.
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('saving without moving it reloads but leaves focus where it is', async () => {
    stubGraphql({ EditGame: () => ({ editGame: { id: 'root' } }) });
    renderHeading('Our Collection');
    const { reload } = renderControls(moved());
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('heading', { name: 'Our Collection' })).not.toHaveFocus();
  });
});
