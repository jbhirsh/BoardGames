import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PollPill from '../components/PollPill';
// Already in, so pressing the pill waits on no module.
import '../components/StartPollSheet';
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
    // act shows the lazy sheet at once, without React's 300 ms hold on a fallback.
    await act(() => Promise.resolve(fireEvent.click(screen.getByRole('button', { name: 'Poll' }))));
    expect(screen.getByRole('dialog', { name: 'Start a poll' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
