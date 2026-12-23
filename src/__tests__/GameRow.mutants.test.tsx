import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GameRow from '../components/GameRow';
import { FilterProvider } from '../context/FilterContext';
import { AuthContext } from '../context/authContextValue';
import { quickGame } from './testData';
import { stubGraphql } from './helpers/graphqlFetch';

afterEach(() => vi.restoreAllMocks());

describe('GameRow, for the owner', () => {
  it("opens the edit sheet for this game from the row's pencil, not the row's pop-up", async () => {
    stubGraphql({
      DraftWriteUpDraft: () => ({ writeUpDraft: null }),
      FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
      WriteUpDraft: () => ({ writeUpDraft: null }),
    });
    const onToggle = vi.fn();
    render(
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: async () => {} }}>
        <MemoryRouter>
          <FilterProvider>
            <table>
              <tbody>
                <GameRow game={quickGame} isOpen={false} onToggle={onToggle} />
              </tbody>
            </table>
          </FilterProvider>
        </MemoryRouter>
      </AuthContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: `Edit ${quickGame.name}` }));
    const sheet = await screen.findByRole('dialog', { name: `Edit ${quickGame.name}` });
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue(quickGame.name);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
