import { fromGame } from '../utils/editTarget';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import CardEditButton from '../components/CardEditButton';
import { AuthContext } from '../context/authContextValue';
import { CollectionFixture } from './helpers/GamesFixture';
import { ANSWERED } from './helpers/collection';
import { collectionGame } from '../data/collection';

// The owner's pencil on a game card's art opens the edit sheet; nobody else sees it.

const game = collectionGame({ ...ANSWERED[0], id: 'root', name: 'Root', detail: [], rulebooks: [], subgames: [] });

function renderButton(admin: boolean, onRowClick = vi.fn()) {
  render(
    <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture reload={vi.fn()}>
        <div role="presentation" onClick={onRowClick}>
          <CardEditButton name={game.name} target={() => fromGame(game)} />
        </div>
      </CollectionFixture>
    </AuthContext.Provider>,
  );
}

afterEach(cleanup);

describe('CardEditButton', () => {
  it('shows nothing to a visitor', () => {
    renderButton(false);
    expect(screen.queryByRole('button', { name: 'Edit Root' })).toBeNull();
  });

  it('opens the edit sheet for the owner', () => {
    renderButton(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('closes the sheet, and neither it nor the pencil reaches the row behind', () => {
    const onRowClick = vi.fn();
    renderButton(true, onRowClick);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    fireEvent.click(screen.getByRole('dialog'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onRowClick).not.toHaveBeenCalled();
  });
});
