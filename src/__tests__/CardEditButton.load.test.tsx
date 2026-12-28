import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CardEditButton from '../components/CardEditButton';
import { AuthContext } from '../context/authContextValue';
import { collectionGame } from '../data/collection';
import { fromGame } from '../utils/editTarget';
import { ANSWERED } from './helpers/collection';
import { loaded } from './helpers/loaded';

const game = collectionGame({ ...ANSWERED[0], id: 'root', name: 'Root', detail: [], rulebooks: [], subgames: [] });

// The sheet's code that fails to load, as it does offline or after a deploy.
vi.mock('../components/EditGameSheet', () => ({
  default: () => {
    throw new TypeError('Failed to fetch dynamically imported module');
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CardEditButton, when the sheet’s code will not load', () => {
  it('says so, closes, and can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
        <CardEditButton name="Root" target={() => fromGame(game)} />
      </AuthContext.Provider>,
    );
    const pencil = screen.getByRole('button', { name: 'Edit Root' });
    fireEvent.click(pencil);
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load');
    fireEvent.click(screen.getByRole('button', { name: 'Close Edit' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(pencil);
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
