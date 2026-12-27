import { fromGame } from '../utils/editTarget';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import CardEditButton from '../components/CardEditButton';
import { AuthContext } from '../context/authContextValue';
import { CollectionFixture } from './helpers/GamesFixture';
import { ANSWERED } from './helpers/collection';
import { stubGraphql } from './helpers/graphqlFetch';
import { collectionGame } from '../data/collection';
import { loaded } from './helpers/loaded';

// The owner's pencil on a game card's art opens the edit sheet; nobody else sees it.

const game = collectionGame({ ...ANSWERED[0], id: 'root', name: 'Root', detail: [], rulebooks: [], subgames: [] });

function renderButton(admin: boolean, onRowClick = vi.fn(), large?: boolean, part?: { slug: string; name: string }) {
  render(
    <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture reload={vi.fn()}>
        <div role="presentation" onClick={onRowClick}>
          <CardEditButton name={game.name} target={() => ({ ...fromGame(game), part })} large={large} />
        </div>
      </CollectionFixture>
    </AuthContext.Provider>,
  );
}

afterEach(cleanup);
// The sheets load lazily: loading their code is setup, not the test's time.
beforeAll(() => Promise.all([import('../components/EditGameSheet'), import('../components/PartCardsSheet')]));

describe('CardEditButton', () => {
  it('opens a game inside a game’s own cards, not the main game’s edit sheet', async () => {
    stubGraphql({ GameCards: () => ({ gameCards: [] }) });
    renderButton(true, vi.fn(), false, { slug: 'euchre', name: 'Euchre' });
    fireEvent.click(screen.getByLabelText('Edit Root', { selector: 'button' }));
    // The name is checked after: a query by name asks every element in turn, the slow part.
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAccessibleName('Edit Euchre');
    expect(screen.getByRole('heading', { name: 'Edit cards', hidden: true })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Edit game', hidden: true })).toBeNull();
    expect(await screen.findByText('Not drafted')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('dialog', { hidden: true }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });

  it('shows nothing to a visitor', () => {
    renderButton(false);
    expect(screen.queryByRole('button', { name: 'Edit Root' })).toBeNull();
  });

  it('opens the edit sheet for the owner', async () => {
    renderButton(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('closes the sheet, and neither it nor the pencil reaches the row behind', async () => {
    const onRowClick = vi.fn();
    renderButton(true, onRowClick);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    await loaded(import('../components/EditGameSheet'));
    fireEvent.click(screen.getByRole('dialog'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('is a light pencil on a dark circle, so it shows on any art', () => {
    renderButton(true);
    const pencil = screen.getByRole('button', { name: 'Edit Root' });
    expect(pencil).toHaveClass('bg-black/80', 'text-on-fill', 'size-6');
    expect(pencil).not.toHaveClass('size-7');
  });

  it('is the card’s size unless it is asked to be large', () => {
    renderButton(true);
    const pencil = screen.getByRole('button', { name: 'Edit Root' });
    expect(pencil).toHaveClass('size-6', '-top-2', '-right-1.5');
    expect(pencil).not.toHaveClass('size-7', '-top-2.5', '-right-2.5');
  });

  it('is bigger on the pop-up, over the corner of its bigger art', () => {
    renderButton(true, vi.fn(), true);
    const pencil = screen.getByRole('button', { name: 'Edit Root' });
    expect(pencil).toHaveClass('size-7', '-top-2.5', '-right-2.5', 'bg-black/80', 'text-on-fill');
    expect(pencil).not.toHaveClass('size-6');
  });
});
