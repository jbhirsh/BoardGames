import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PollPill from '../components/PollPill';
import { AuthContext } from '../context/authContextValue';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';

// The Poll pill's own conditions; what the sheet it opens does is in StartPoll.test.tsx.

function renderPill(over: Partial<React.ComponentProps<typeof CollectionFixture>> = {}) {
  return render(
    <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture {...over}>
        <MemoryRouter>
          <FilterProvider>
            <PollPill />
          </FilterProvider>
        </MemoryRouter>
      </CollectionFixture>
    </AuthContext.Provider>,
  );
}

describe('PollPill', () => {
  it('stays away while the collection is still coming in, even with games to show', () => {
    renderPill({ collectionStatus: 'loading' });
    expect(screen.queryByRole('button', { name: 'Poll' })).not.toBeInTheDocument();
  });

  it('opens Start a poll only when pressed, and closes it again', async () => {
    renderPill();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    expect(await screen.findByRole('dialog', { name: 'Start a poll' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
